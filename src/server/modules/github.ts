import { eq } from "drizzle-orm";
import { z } from "zod";
import type { GithubSummary } from "@/lib/application";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { applications, githubCache } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

const userSchema = z.object({
  name: z.string().nullable(),
  public_repos: z.number(),
  followers: z.number(),
  created_at: z.string(),
});
const repoSchema = z.array(
  z.object({
    name: z.string(),
    language: z.string().nullable(),
    stargazers_count: z.number(),
    html_url: z.url({ protocol: /^https$/ }),
    fork: z.boolean(),
  }),
);
export const githubLogin = (url: string | null) =>
  url?.match(/^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/?$/)?.[1]?.toLowerCase() ?? null;

export async function cachedGithub(url: string | null) {
  const login = githubLogin(url);
  const [row] = login ? await db().select().from(githubCache).where(eq(githubCache.login, login)) : [];
  return row ?? null;
}

/** GitHub yalnızca düğmeye basılınca çağrılır; sayfalar ona bağlı değildir. */
export async function refreshGithub(actor: Actor | null, applicationId: string, fetcher: typeof fetch = fetch) {
  const [app] = z.uuid().safeParse(applicationId).success
    ? await db()
        .select({ eventId: applications.eventId, url: applications.githubUrl })
        .from(applications)
        .where(eq(applications.id, applicationId))
    : [];
  if (!app) throw new AppError("NOT_FOUND", "Başvuru bulunamadı.");
  authorize(actor, "application.review", app.eventId);
  const login = githubLogin(app.url);
  if (!login) throw new AppError("INVALID", "Aday GitHub adresi vermemiş.");
  const token = env().GITHUB_TOKEN;
  // Sunucu adresi sabittir; adaydan yalnızca doğrulanmış kullanıcı adı alınır (SSRF'e karşı).
  const get = async (path: string) => {
    const response = await fetcher(`https://api.github.com/users/${login}${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "baun-game-jam",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (response.status === 404) throw new AppError("NOT_FOUND", "Bu GitHub hesabı bulunamadı.");
    if (!response.ok) throw new Error(`GitHub ${response.status}`);
    return response.json();
  };
  let data: GithubSummary;
  try {
    const [user, repos] = await Promise.all([
      get("").then((j) => userSchema.parse(j)),
      get("/repos?sort=pushed&per_page=30").then((j) => repoSchema.parse(j)),
    ]);
    data = {
      name: user.name,
      publicRepos: user.public_repos,
      followers: user.followers,
      createdAt: user.created_at,
      repos: repos
        .filter((r) => !r.fork)
        .sort((a, b) => b.stargazers_count - a.stargazers_count)
        .slice(0, 5)
        .map((r) => ({ name: r.name, language: r.language, stars: r.stargazers_count, url: r.html_url })),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      "CONFLICT",
      "GitHub'a şu anda ulaşılamıyor. Değerlendirmeye devam edebilir, özeti sonra alabilirsiniz.",
    );
  }
  await db()
    .insert(githubCache)
    .values({ login, data })
    .onConflictDoUpdate({ target: githubCache.login, set: { data, fetchedAt: new Date() } });
}

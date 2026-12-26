import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { resolveSession } from "@/server/modules/auth";

const production = () => env().NODE_ENV === "production";
const cookieName = () => (production() ? "__Host-oturum" : "oturum");

/** Aynı istek içinde veritabanına bir kez gider. */
export const getActor = cache(async () => resolveSession((await cookies()).get(cookieName())?.value));

export async function requireActor() {
  const actor = await getActor();
  if (!actor) redirect("/giris");
  if (actor.mustChangePassword) redirect("/panel/parola");
  return actor;
}

export async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(cookieName(), token, {
    httpOnly: true,
    secure: production(),
    sameSite: "lax",
    path: "/",
    expires,
  });
}
export async function clearSessionCookie() {
  (await cookies()).set(cookieName(), "", {
    httpOnly: true,
    secure: production(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

const signupCookie = () => (production() ? "__Host-kayit" : "kayit");

export const signupToken = async () => (await cookies()).get(signupCookie())?.value;
/** Yarım kalan kaydı, onu başlatan tarayıcıya bağlar. */
export async function setSignupCookie(token: string | null) {
  (await cookies()).set(signupCookie(), token ?? "", {
    httpOnly: true,
    secure: production(),
    sameSite: "lax",
    path: "/",
    maxAge: token ? 3600 : 0,
  });
}

export async function clientInfo() {
  const h = await headers();
  // X-Forwarded-For istemci tarafından uydurulabilir; yalnızca güvenilir vekilin eklediği son değere bakılır.
  const ip = env().TRUST_PROXY ? h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || null : null;
  return { ip, userAgent: h.get("user-agent") };
}

/** Sayfalarda "yok" ile "yetkin yok" aynı görünür. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
}

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./yardimci";

const AXE = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
type Found = { id: string; nodes: { html: string }[] };
async function problems(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(AXE);
  const found = await page.evaluate(() =>
    (window as unknown as { axe: { run: (o: object) => Promise<{ violations: Found[] }> } }).axe
      .run({ runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })
      .then((r) => r.violations),
  );
  return found.map((v) => `${path} ${v.id}: ${v.nodes[0]!.html.slice(0, 160)}`);
}
test.use({ bypassCSP: true, contextOptions: { reducedMotion: "reduce" } });
for (const theme of ["dark", "light"])
  test(`WCAG 2.1 AA: ${theme === "dark" ? "koyu" : "açık"} temada kontrast ve yapı`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await context.addCookies([{ name: "tema", value: theme, url: baseURL! }]);
    const found: string[] = [];
    for (const p of [
      "/",
      "/oyunlar",
      "/arsiv",
      "/medya",
      "/etkinlik/baun-game-jam-2025",
      "/etkinlik/baun-game-jam/basvuru",
      "/oyun/son-fener",
      "/giris",
    ])
      found.push(...(await problems(page, p)));
    await signIn(page, "organizator2");
    await page.goto("/panel/etkinlikler");
    await page
      .getByRole("main")
      .getByRole("link", { name: /Kış Jam/ })
      .first()
      .click();
    await page.waitForURL(/[0-9a-f-]{36}$/);
    const base = new URL(page.url()).pathname;
    for (const p of [
      "/panel",
      base,
      `${base}/basvurular`,
      `${base}/organizasyon`,
      `${base}/raporlar`,
      `${base}/duyurular`,
      `${base}/juri`,
    ])
      found.push(...(await problems(page, p)));
    expect(found).toEqual([]);
  });

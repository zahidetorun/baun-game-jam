import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, who: string, password = "e2e-icin-uzun-parola") {
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(who.includes("@") ? who : `${who}@jam.test`);
  await page.getByLabel("Parola", { exact: true }).fill(password);
  await page.getByRole("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page.getByRole("heading", { name: /^Merhaba/ })).toBeVisible();
}

const AXE = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
type Found = { id: string; nodes: { html: string }[] };

/** Açık sayfayı axe ile WCAG 2.1 AA kurallarına göre tarar; ihlalleri okunur satırlar olarak döndürür. */
export async function wcagProblems(page: Page) {
  await page.evaluate(AXE);
  const found = await page.evaluate(() =>
    (window as unknown as { axe: { run: (o: object) => Promise<{ violations: Found[] }> } }).axe
      .run({ runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })
      .then((r) => r.violations),
  );
  return found.map((v) => `${new URL(page.url()).pathname} ${v.id}: ${v.nodes[0]!.html.slice(0, 160)}`);
}

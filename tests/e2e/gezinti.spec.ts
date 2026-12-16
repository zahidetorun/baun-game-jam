import { expect, test } from "@playwright/test";
import { signIn } from "./yardimci";

/** Her rol, menüsünde gördüğü her sayfayı hatasız ve taşmadan açabilmelidir. */
for (const who of ["yonetici", "organizator2", "egitmen", "yardimci", "juri", "katilimci"]) {
  test(`${who} menüsündeki bütün sayfalar açılır`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
    await signIn(page, who);
    const links = async () => page.getByRole("navigation", { name: "Panel" }).getByRole("link").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname));
    const queue = await links(), seen = new Set<string>();
    await page.goto("/panel");
    queue.push(...await page.getByRole("main").getByRole("link", { name: /Körfez/ }).evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname)));
    while (queue.length) {
      const path = queue.shift()!;
      if (seen.has(path)) continue;
      seen.add(path);
      const response = await page.goto(path);
      expect(response!.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} taşıyor`).toBeLessThanOrEqual(0);
      queue.push(...await links());
      if (/egitimler$/.test(path)) queue.push(...(await page.getByRole("main").getByRole("link").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname))).filter((p) => /egitimler\//.test(p)).slice(0, 3));
    }
    expect(errors).toEqual([]);
    expect(seen.size).toBeGreaterThan(5);
  });
}

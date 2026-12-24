import { expect, test } from "@playwright/test";
import { signIn, wcagProblems } from "./yardimci";

/** Her rol, menüsünde gördüğü her sayfayı hatasız, taşmadan ve erişilebilirlik ihlali olmadan açabilmelidir. */
for (const who of ["yonetici", "organizator2", "egitmen", "yardimci", "juri", "katilimci", "basvuran"]) {
  test(`${who} menüsündeki bütün sayfalar açılır`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
    await signIn(page, who);
    // Küçük ekranda menü çekmecededir; gizli olsa da bağlantıları okunur.
    const links = async () =>
      page
        .locator("nav[aria-label=Panel]")
        .first()
        .locator("a")
        .evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname));
    const queue = await links(),
      seen = new Set<string>();
    await page.goto("/panel");
    await page.goto("/panel/etkinlikler");
    queue.push(
      ...(await page
        .getByRole("main")
        .getByRole("link", { name: /Oyun Kampı|Kış Jam/ })
        .evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname))),
    );
    while (queue.length) {
      const path = queue.shift()!;
      if (seen.has(path)) continue;
      seen.add(path);
      const response = await page.goto(path);
      expect(response!.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        `${path} taşıyor`,
      ).toBeLessThanOrEqual(0);
      errors.push(...(await wcagProblems(page)));
      queue.push(...(await links()));
      if (/(egitimler|takimlar|oyunlar|juri)$/.test(path))
        queue.push(
          ...(
            await page
              .getByRole("main")
              .getByRole("link")
              .evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).pathname))
          )
            .filter((p) => /(egitimler|takimlar|oyunlar|juri)\//.test(p))
            .slice(0, 3),
        );
    }
    expect(errors).toEqual([]);
    expect(seen.size).toBeGreaterThan(who === "basvuran" ? 3 : 8);
  });
}

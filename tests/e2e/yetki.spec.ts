import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./yardimci";

const hrefs = (page: Page) =>
  page.locator("a[href^='/panel']").evaluateAll((a) => a.map((x) => x.getAttribute("href")!.split("#")[0]!));

/** Yöneticinin ulaşabildiği her adres, yetkisi olmayan kişilerle tek tek denenir. */
test("yetkisiz kişi yönetici ve etkinlik adreslerinin hiçbirini açamaz", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signIn(page, "yonetici");
  await page.goto("/panel/etkinlikler");
  const event = (await page.getByRole("link", { name: "BAÜN Oyun Kampı" }).getAttribute("href"))!;
  const queue = [event],
    paths = new Set<string>();
  while (queue.length && paths.size < 150) {
    const path = queue.shift()!;
    if (paths.has(path) || !path.startsWith(event)) continue;
    paths.add(path);
    // Dosya indiren adresler sayfa olarak açılmaz; yine de listede kalır ve aşağıda denenir.
    if (/disa-aktar|\/rapor\?|transkript$/.test(path)) continue;
    await page.goto(path);
    queue.push(...(await hrefs(page)));
  }
  expect(paths.size).toBeGreaterThan(30);
  const targets = [...paths, "/panel/kullanicilar", "/panel/denetim", "/panel/epostalar"];

  // "organizator" başka bir etkinliğin organizatörüdür; "basvuran" yalnızca aday.
  for (const who of [null, "basvuran", "organizator"]) {
    const other = await browser.newPage();
    if (who) await signIn(other, who);
    const opened: string[] = [];
    for (const path of targets) {
      const status = (await other.request.get(path, { maxRedirects: 0 })).status();
      if (status < 300) opened.push(`${who ?? "ziyaretçi"} ${path}: ${status}`);
    }
    expect(opened).toEqual([]);
    await other.close();
  }

  // Aynı etkinliğin katılımcısı ve eğitmeni de organizatör sayfalarını açamaz.
  for (const who of ["katilimci", "egitmen", "juri"]) {
    const other = await browser.newPage();
    await signIn(other, who);
    const pages = ["basvurular", "basvurular/secim", "basvurular/disa-aktar", "basvuru-ayarlari", "kurallar"];
    for (const path of [...pages, "raporlar", "rapor?tur=hakedis&bicim=csv", "organizasyon", "sablonlar", "icerik"])
      expect((await other.request.get(`${event}/${path}`, { maxRedirects: 0 })).status(), `${who} ${path}`).toBe(404);
    // Kalan sayfaları görebilir ya da göremez; hiçbiri sunucu hatasına düşmez.
    const broken: string[] = [];
    for (const path of targets) {
      const status = (await other.request.get(path, { maxRedirects: 0 })).status();
      if (![200, 303, 307, 404].includes(status)) broken.push(`${who} ${path}: ${status}`);
    }
    expect(broken).toEqual([]);
    await other.close();
  }
});

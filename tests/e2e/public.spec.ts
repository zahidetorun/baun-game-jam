import { expect, test } from "@playwright/test";
import { overflowingWidths } from "./yardimci";

test("ana sayfa açık etkinliği gösterir; konsol hatası ve yatay taşma yoktur", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("BAÜN Game Jam");
  await expect(page.getByText("Şu an buradayız")).toBeVisible();
  expect(await overflowingWidths(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("ziyaretçi sayfaları telefon, tablet ve masaüstünde ekrana sığar", async ({ page }) => {
  for (const path of [
    "/kayit",
    "/giris",
    "/parolami-unuttum",
    "/oyunlar",
    "/medya",
    "/arsiv",
    "/belge",
    "/etkinlik/baun-kis-jam",
  ]) {
    await page.goto(path);
    expect(await overflowingWidths(page)).toEqual([]);
  }
});

test("güvenlik başlıkları eklenir", async ({ request }) => {
  const h = (await request.get("/giris")).headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).not.toContain("style-src 'self' 'unsafe-inline'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["strict-transport-security"]).toBeTruthy();
  expect(h["x-powered-by"]).toBeUndefined();
});

test("ziyaretçi panele giremez", async ({ page }) => {
  await page.goto("/panel/kullanicilar");
  await expect(page).toHaveURL(/\/giris$/);
});

test("boş bayt ve betik içeren adres sunucu hatası üretmez", async ({ request }) => {
  for (const path of ["/arsiv?q=%00", "/oyunlar?q=a%00b", "/medya?etkinlik=%00", "/%00"])
    expect((await request.get(path)).status(), path).toBe(400);
  const response = await request.get(`/arsiv?q=${encodeURIComponent('"><script>alert(1)</script>')}`);
  expect(response.status()).toBe(200);
  expect(await response.text()).not.toContain("<script>alert(1)");
});

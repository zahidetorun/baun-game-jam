import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, who: string, password = "e2e-icin-uzun-parola") {
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(`${who}@jam.test`);
  await page.getByLabel("Parola", { exact: true }).fill(password);
  await page.getByRole("main").getByRole("button", { name: "Giriş yap" }).click();
}

test("hatalı girişte yazılan e-posta kaybolmaz", async ({ page }) => {
  await signIn(page, "yonetici", "yanlis-parola");
  await expect(page.getByText("E-posta veya parola hatalı.")).toBeVisible();
  await expect(page.getByLabel("E-posta")).toHaveValue("yonetici@jam.test");
});

test("yönetici etkinliği kopyalar, düzenler, yayınlar", async ({ page }) => {
  await signIn(page, "yonetici");
  await expect(page.getByRole("heading", { name: "Merhaba, Derya" })).toBeVisible();
  await page.goto("/panel/etkinlikler/yeni");
  await page.getByLabel("Etkinlik adı").fill("Bahar Jam");
  await page.getByLabel("Sayfa adresi").fill("bahar-jam");
  await page.getByLabel("Yıl").fill("2031");
  await page.getByLabel("Ayarları kopyala").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Taslak oluştur" }).click();
  await expect(page.getByRole("heading", { name: "Bahar Jam 2031" })).toBeVisible();
  expect((await page.request.get("/etkinlik/bahar-jam")).status()).toBe(404);

  const dates = [
    "2031-01-01T09:00",
    "2031-01-20T18:00",
    "2031-02-01T09:00",
    "2031-02-10T18:00",
    "2031-02-12T09:00",
    "2031-02-14T09:00",
    "2031-02-15T18:00",
  ];
  const inputs = page.locator("input[type=datetime-local]");
  for (const [i, d] of dates.entries()) await inputs.nth(i).fill(d);
  await page.getByRole("button", { name: "Bilgileri kaydet" }).click();
  await expect(page.getByText("Etkinlik bilgileri kaydedildi.")).toBeVisible();
  await page.getByRole("button", { name: "Yayınla" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yayınla" }).click();
  await expect(page.getByText("Yayında", { exact: true })).toBeVisible();
  expect((await page.request.get("/etkinlik/bahar-jam")).status()).toBe(200);
});

test("organizatör yalnızca kendi etkinliğini yönetir", async ({ page, browser }) => {
  const admin = await browser.newPage();
  await signIn(admin, "yonetici");
  await expect(admin.getByRole("heading", { name: "Merhaba, Derya" })).toBeVisible();
  await admin.goto("/panel/etkinlikler");
  const foreign = await admin.getByRole("link", { name: "BAÜN Oyun Kampı" }).getAttribute("href");
  await signIn(page, "organizator");
  await expect(page.getByRole("heading", { name: "Merhaba, Mert" })).toBeVisible();
  const response = await page.request.get(foreign!);
  expect(response.status()).toBe(404);
  expect(await response.text()).not.toContain("Oyun Kampı");
  expect((await page.request.get("/panel/kullanicilar")).status()).toBe(404);
  expect((await page.request.get("/panel/denetim")).status()).toBe(404);
});

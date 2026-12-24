import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { signIn } from "./yardimci";

test("katılımcı fotoğraf paylaşır, organizatör gizler, dosya adresi de kapanır", async ({ page, browser }) => {
  const photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#5685FF" } })
    .png()
    .toBuffer();
  await signIn(page, "katilimci");
  await page.goto("/panel/etkinlikler");
  await page
    .getByRole("main")
    .getByRole("link", { name: /Oyun Kampı/ })
    .first()
    .click();
  await page.waitForURL(/etkinlikler\/[0-9a-f-]{36}$/);
  await page.goto(`${page.url()}/medya`);
  await page.getByText("Fotoğraf veya video paylaş", { exact: true }).click();
  await page
    .getByLabel("Fotoğraf", { exact: true })
    .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: photo });
  await expect(page.getByText(/foto.png yüklendi/)).toBeVisible();
  await page.getByLabel("Açıklama").fill("Deneme karesi");
  await page.getByLabel("Kimler görebilir").selectOption("public");
  await page.getByRole("button", { name: "Paylaş", exact: true }).click();
  await expect(page).toHaveURL(/medya\/[0-9a-f-]{36}$/);
  const post = page.url(),
    src = (await page.getByRole("img", { name: "Deneme karesi" }).getAttribute("src"))!;

  const guest = await (await browser.newContext()).newPage();
  expect((await guest.request.get(src)).status()).toBe(200);
  await guest.goto("/etkinlik/baun-oyun-kampi/duvar");
  await expect(guest.getByText("Deneme karesi")).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await signIn(staff, "organizator2");
  await staff.goto(post);
  await staff.getByRole("button", { name: "Gizle", exact: true }).click();
  await expect(staff.getByText("Gizli", { exact: true })).toBeVisible();
  expect((await guest.request.get(src, { headers: { "cache-control": "no-cache" } })).status()).toBe(404);
  expect((await guest.goto(post))!.url()).toContain("/giris");
});

test("belge doğrulanır, sahibi PDF'i indirir, başkası indiremez", async ({ page, browser }) => {
  await signIn(page, "egitmen");
  await page.goto("/panel/belgelerim");
  const href = (await page.getByRole("link", { name: "PDF indir" }).first().getAttribute("href"))!;
  const pdf = await page.request.get(href);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const guest = await (await browser.newContext()).newPage();
  expect((await guest.request.get(href)).status()).toBe(401);
  await guest.goto(href.replace("/pdf", ""));
  await expect(guest.getByText("Belge geçerli")).toBeVisible();
  await guest.goto("/belge/BAUN-2025-UYDURMA");
  await expect(guest.getByText("Bu numarayla belge bulunamadı")).toBeVisible();
});

test("rapor üç biçimde iner, yetkisiz rol rapora ulaşamaz", async ({ page, browser }) => {
  await signIn(page, "organizator2");
  await page.goto("/panel/etkinlikler");
  await page
    .getByRole("main")
    .getByRole("link", { name: /Oyun Kampı/ })
    .first()
    .click();
  await page.waitForURL(/etkinlikler\/[0-9a-f-]{36}$/);
  const base = new URL(page.url()).pathname;
  for (const [format, type] of [
    ["xlsx", "spreadsheetml"],
    ["csv", "text/csv"],
    ["pdf", "application/pdf"],
  ]) {
    const r = await page.request.get(`${base}/rapor?tur=devam&bicim=${format}`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain(type);
  }
  const other = await (await browser.newContext()).newPage();
  await signIn(other, "egitmen");
  expect((await other.request.get(`${base}/rapor?tur=devam&bicim=csv`)).status()).toBe(404);
});

test("arşiv sayfası kişisel bilgi sızdırmaz", async ({ page }) => {
  for (const path of ["/arsiv", "/etkinlik/baun-game-jam-2025", "/medya", "/oyunlar", "/"]) {
    await page.goto(path);
    expect(await page.content(), path).not.toMatch(/ogr\.jam\.test|\+90555|2023000000|9040000|₺/);
  }
});

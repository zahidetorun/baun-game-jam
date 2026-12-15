import { expect, test } from "@playwright/test";

test("ana sayfa açık etkinliği gösterir; konsol hatası ve yatay taşma yoktur", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kazdağı Game Jam");
  await expect(page.getByText("Şu an buradayız")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("güvenlik başlıkları eklenir", async ({ request }) => {
  const h = (await request.get("/giris")).headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["strict-transport-security"]).toBeTruthy();
  expect(h["x-powered-by"]).toBeUndefined();
});

test("ziyaretçi panele giremez", async ({ page }) => {
  await page.goto("/panel/kullanicilar");
  await expect(page).toHaveURL(/\/giris$/);
});

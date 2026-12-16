import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, who: string, password = "e2e-icin-uzun-parola") {
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(who.includes("@") ? who : `${who}@jam.test`);
  await page.getByLabel("Parola", { exact: true }).fill(password);
  await page.getByRole("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page.getByRole("heading", { name: /^Merhaba/ })).toBeVisible();
}

import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { signIn, wcagProblems } from "./yardimci";

async function codeFor(email: string) {
  const client = new Client(process.env.TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_test");
  await client.connect();
  try {
    let body: string | undefined;
    await expect
      .poll(async () => {
        const { rows } = await client.query(
          "select body from email_outbox where recipient = $1 order by created_at desc limit 1",
          [email],
        );
        return (body = rows[0]?.body);
      })
      .toMatch(/\b\d{6}\b/);
    return body!.match(/\b\d{6}\b/)![0];
  } finally {
    await client.end();
  }
}

test("ziyaretçi okul e-postasıyla kayıt olur, kodu doğrular ve giriş yapar", async ({ page }, info) => {
  const email = `kayit-${info.project.name}@ogr.balikesir.edu.tr`,
    password = "mavi-deniz-sakin-9";
  await page.goto("/kayit/dogrula");
  await expect(page).toHaveURL(/\/kayit$/); // başlatılmış kayıt yoksa forma döner
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Kayıt ol" }).click();
  await page.getByLabel("Ad soyad").fill("Deneme Öğrenci");
  await page.getByLabel("Okul e-postası").fill("deneme@gmail.com");
  await page.getByLabel("Parola", { exact: true }).fill(password);
  await page.getByLabel("Parola (yeniden)").fill(password);
  await page.getByRole("button", { name: "Kod gönder" }).click();
  await expect(page.getByText(/Okul e-postanızı yazın/)).toBeVisible();
  expect(await wcagProblems(page)).toEqual([]);

  await page.getByLabel("Okul e-postası").fill(email);
  await page.getByRole("button", { name: "Kod gönder" }).click();
  await expect(page.getByRole("heading", { name: "E-postanızı doğrulayın" })).toBeVisible();
  await expect(page).toHaveTitle(/\S/); // sayfa geçişinde başlık, içerikten bir an sonra gelir
  expect(await wcagProblems(page)).toEqual([]);
  const code = await codeFor(email);
  await page.getByLabel("Doğrulama kodu").fill(code === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Doğrula" }).click();
  await expect(page.getByText(/Kod hatalı ya da süresi dolmuş/)).toBeVisible();
  await page.getByLabel("Doğrulama kodu").fill(code);
  await page.getByRole("button", { name: "Doğrula" }).click();
  await expect(page.getByText(/kaydınız tamamlandı/)).toBeVisible();
  await signIn(page, email, password);
});

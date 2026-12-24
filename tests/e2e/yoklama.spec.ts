import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { signIn } from "./yardimci";

const url = process.env.TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_test";

test("eğitmen QR açar, katılımcı telefondan yoklama verir, ikinci okutma reddedilir", async ({
  page,
  browser,
}, info) => {
  // Örnek verideki gelecek eğitimi şimdiye çekeriz.
  const title = info.project.name === "mobil" ? "Oynanış ve fizik" : "Ses ve atmosfer";
  const db = new Client(url);
  await db.connect();
  const { rows } = await db.query(
    "update trainings set starts_at = now() - interval '2 minutes', ends_at = now() + interval '2 hours' where title = $1 returning id, event_id",
    [title],
  );
  await signIn(page, "egitmen");
  await page.goto(`/panel/etkinlikler/${rows[0].event_id}/egitimler/${rows[0].id}/yoklama`);
  await page.getByRole("button", { name: "QR yoklamayı aç" }).click();
  await expect(page.getByRole("img", { name: "Yoklama QR kodu" })).toBeVisible();

  const {
    rows: [code],
  } = await db.query(
    "select id, secret from attendance_codes where training_id = $1 order by created_at desc limit 1",
    [rows[0].id],
  );
  const { createHmac } = await import("node:crypto");
  const key = createHmac("sha256", code.secret)
    .update(String(Math.floor(Date.now() / 20_000)))
    .digest("base64url")
    .slice(0, 22);
  const phone = await browser.newPage();
  await signIn(phone, "katilimci");
  await phone.goto(`/yoklama/${code.id}?k=${key}`);
  await phone.getByRole("button", { name: "Buradayım" }).click();
  await expect(phone.getByText(`${title}: yoklamanız alındı.`)).toBeVisible();
  await phone.getByRole("button", { name: "Buradayım" }).click();
  await expect(phone.getByText("Yoklamanız zaten alınmış.")).toBeVisible();
  await expect(page.getByText(/1\/24 kişi katıldı/)).toBeVisible({ timeout: 10_000 });
  await db.end();
});

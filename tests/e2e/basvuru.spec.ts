import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { samplePdf } from "../../src/lib/sample-pdf";

const sqlOne = async (query: string, values: unknown[]) => {
  const client = new Client(process.env.TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_test");
  await client.connect();
  try {
    return (await client.query(query, values)).rows[0];
  } finally {
    await client.end();
  }
};
async function linkFor(email: string) {
  let body: string | undefined;
  await expect
    .poll(
      async () =>
        (body = (
          await sqlOne(
            "select body from email_outbox where recipient = $1 and subject like '%bağlantınız' order by created_at desc limit 1",
            [email],
          )
        )?.body),
    )
    .toBeTruthy();
  return body!.match(/http\S+/)![0];
}
async function signIn(page: Page, who: string) {
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(`${who}@jam.test`);
  await page.getByLabel("Parola", { exact: true }).fill("e2e-icin-uzun-parola");
  await page.getByRole("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page.getByRole("heading", { name: /^Merhaba/ })).toBeVisible();
}

test("aday bağlantıyla başvurur, hatada yazdıkları kalır, 9,9 MB transkript yüklenir", async ({ page }, info) => {
  const email = `${info.project.name === "mobil" ? "202399000001" : "202399000002"}@ogr.jam.test`;
  await page.goto("/");
  await page.getByRole("link", { name: "Başvur", exact: true }).first().click();
  await page.getByLabel("Öğrenci e-postası").fill("biri@gmail.com");
  await page.getByRole("button", { name: "Bağlantı gönder" }).click();
  await expect(page.getByText(/^Adres @/)).toBeVisible();
  await page.getByLabel("Öğrenci e-postası").fill(email);
  await page.getByRole("button", { name: "Bağlantı gönder" }).click();
  await expect(page.getByText("Bağlantıyı e-postanıza gönderdik.")).toBeVisible();
  await page.goto(await linkFor(email));
  await page.getByRole("button", { name: "Formu aç" }).click();

  const next = page.getByRole("button", { name: "Devam et" });
  await next.click();
  await expect(page.getByText("Ad soyad: doldurun.")).toBeVisible();
  await page.getByLabel("Ad soyad").fill("Deneme Aday");
  await page.getByLabel("Telefon").fill("12345");
  await page.getByRole("radio", { name: /Programcı/ }).check();
  await next.click();
  await page.getByLabel("Fakülte ve bölüm").selectOption({ label: "Bilgisayar Mühendisliği" });
  await page.getByLabel("Sınıf").selectOption("2");
  await page.getByLabel(/Genel not/).fill("3,10");
  await page
    .getByLabel("Transkript", { exact: true })
    .setInputFiles({ name: "t.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
  await next.click();
  await next.click();
  await expect(page.getByRole("definition").filter({ hasText: "Bilgisayar Mühendisliği" })).toBeVisible();
  await page.getByLabel(/kabul ediyorum/).check();
  await page.getByRole("button", { name: "Başvuruyu gönder" }).click();
  // Sunucunun reddettiği alanın adımı kendiliğinden açılır; diğer adımlardaki değerler durur.
  await expect(page.getByText("Telefonu 05xx xxx xx xx biçiminde yazın.")).toBeVisible();
  await expect(page.getByLabel("Ad soyad")).toHaveValue("Deneme Aday");
  await page.getByLabel("Telefon").fill("0555 111 22 33");
  await next.click();
  await next.click();
  await next.click();
  await page.getByRole("button", { name: "Başvuruyu gönder" }).click();
  await expect(page.getByText("Transkript geçerli bir PDF dosyası olmalı.").first()).toBeVisible();

  const body = samplePdf("Transkript"),
    big = Buffer.concat([
      body.subarray(0, 9),
      Buffer.from(`%${" ".repeat(9.9 * 1024 * 1024 - body.length)}\n`),
      body.subarray(9),
    ]);
  await page
    .getByLabel("Transkript", { exact: true })
    .setInputFiles({ name: "transkript.pdf", mimeType: "application/pdf", buffer: big });
  await next.click();
  await next.click();
  await page.getByRole("button", { name: "Başvuruyu gönder" }).click();
  await expect(page.getByRole("heading", { name: "Değerlendiriliyor" })).toBeVisible();
  const row = await sqlOne(
    "select a.student_no, f.size from applications a join files f on f.id = a.transcript_id where a.email = $1",
    [email],
  );
  expect(row).toEqual({ student_no: email.split("@")[0], size: big.length });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});

test("organizatör kontrolü tamamlar, listeleri uygular; transkript yetkisize kapalıdır", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name === "mobil", "Durumu değiştirdiği için bir kez çalışır.");
  await signIn(page, "organizator");
  await page.getByRole("link", { name: /BAÜN Mini Jam/ }).click();
  // Seçilen etkinlik ekrana gelmeden tıklanırsa önceki etkinliğin başvuruları açılır.
  await expect(page.getByRole("main").getByRole("heading", { name: /BAÜN Mini Jam/ })).toBeVisible();
  await page.getByRole("link", { name: "Başvurular" }).click();
  await page.waitForURL(/\/basvurular$/);
  const list = page.url();
  for (let i = 0; i < 2; i++) {
    await page.goto(`${list}?check=pending`);
    await page.locator("tbody a").first().click();
    await page.getByRole("button", { name: "Doğrulandı olarak işaretle" }).click();
    await expect(page.getByRole("heading", { name: "Öğrencilik kontrolü: doğrulandı" })).toBeVisible();
    for (const input of await page.locator("input[name^='scores.']").all()) await input.fill("7");
    await page.getByRole("button", { name: "Puanı kaydet" }).click();
    await expect(page.getByText("Puanınız kaydedildi.")).toBeVisible();
  }
  const transcript = await page.getByRole("link", { name: /Transkripti indir/ }).getAttribute("href");
  const own = await page.request.get(transcript!);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-disposition"]).toContain("attachment");
  const jury = await browser.newPage();
  expect((await jury.request.get(transcript!)).status()).toBe(401);
  await signIn(jury, "juri");
  expect((await jury.request.get(transcript!)).status()).toBe(404);
  expect((await jury.request.get(`${new URL(list).pathname}/disa-aktar`)).status()).toBe(404);

  await page.goto(`${list}/secim?yedek=3`);
  await page.getByRole("button", { name: "Listeleri uygula" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Listeleri uygula" }).click();
  await expect(page.getByText("Programcı: 8/8 dolu")).toBeVisible();
  await expect(page.getByText("Tasarımcı: 4/4 dolu")).toBeVisible();
  const csv = await (await page.request.get(`${list}/disa-aktar`)).text();
  expect(csv.split("\r\n")).toHaveLength(25);
});

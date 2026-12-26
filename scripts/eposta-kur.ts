import { copyFile, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import nodemailer from "nodemailer";

// Gmail üzerinden gerçek e-posta gönderimini ayarlar. Şifre ekrana yazılmaz, yalnızca .env dosyasına kaydedilir.
let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
try {
  const gmail = (await rl.question("Gönderici Gmail adresi: ")).trim();
  if (!/^[^\s@"<>]+@[^\s@"<>]+$/.test(gmail)) throw new Error("Geçerli bir adres yazın.");
  process.stdout.write("Gmail uygulama şifresi (16 harf, yazarken görünmez): ");
  hidden = true;
  const password = (await rl.question("")).replace(/\s/g, "");
  hidden = false;
  console.log();
  if (!/^[a-z]{16}$/i.test(password))
    throw new Error("Uygulama şifresi 16 harftir; normal Gmail parolanız burada çalışmaz.");

  const url = `smtps://${encodeURIComponent(gmail)}:${encodeURIComponent(password)}@smtp.gmail.com:465`;
  console.log("Gmail'e bağlanılıyor...");
  await nodemailer.createTransport(url).verify();

  const values = { SMTP_URL: url, MAIL_FROM: `"BAÜN Game Jam <${gmail}>"` };
  let env = await readFile(".env", "utf8");
  await copyFile(".env", ".env.yedek");
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`,
      pattern = new RegExp(`^${key}=.*$`, "m");
    env = pattern.test(env) ? env.replace(pattern, () => line) : `${env.trimEnd()}\n${line}\n`;
  }
  await writeFile(".env", env);
  console.log("Tamam, e-posta ayarı kaydedildi. Siteyi (npm run dev) ve işçiyi (npm run worker) yeniden başlatın.");
} catch (error) {
  hidden = false;
  const code = (error as { code?: string }).code;
  console.error(
    code === "EAUTH"
      ? "Gmail adresi ya da uygulama şifresi kabul edilmedi. Ayar değişmedi."
      : `Olmadı: ${error instanceof Error ? error.message : "bilinmeyen hata"}`,
  );
  process.exitCode = 1;
} finally {
  rl.close();
}

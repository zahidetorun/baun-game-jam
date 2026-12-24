import { z } from "zod";
import { db } from "@/server/db";
import { bootstrapAdmin } from "@/server/modules/users";

// Kullanım: npm run yonetici -- ad.soyad@ornek.edu.tr "Ad Soyad"
const [email = "", ...name] = process.argv.slice(2);
try {
  const link = await bootstrapAdmin({ email, name: name.join(" ") });
  console.log(`Yönetici hesabı hazır. Parolanızı 72 saat içinde bu adresten belirleyin:\n${link}`);
} catch (error) {
  if (!(error instanceof z.ZodError)) throw error;
  console.error(error.issues.map((i) => i.message).join("\n"));
  console.error('Kullanım: npm run yonetici -- ad.soyad@ornek.edu.tr "Ad Soyad"');
  process.exitCode = 1;
} finally {
  await db().$client.end();
}

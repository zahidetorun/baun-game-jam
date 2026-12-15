import { sql } from "drizzle-orm";
import { DEFAULT_THEME, type EventTheme } from "@/lib/theme";
import type { Role } from "@/lib/roles";
import { hashPassword } from "@/server/auth/crypto";
import { db } from "@/server/db";
import { events, roleAssignments, users } from "@/server/db/schema";

// Bütün kişiler uydurmadır; .test uzantısı gerçek bir adrese e-posta gitmesini engeller.
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) throw new Error("SEED_PASSWORD en az 10 karakter olmalı (.env).");

const DAY = 86_400_000;
const day = (n: number) => new Date(Math.floor(Date.now() / DAY) * DAY + n * DAY + 6 * 3600_000); // 09.00 TSİ
const dates = (a: number) => ({
  applicationStart: day(a), applicationEnd: day(a + 21), trainingStart: day(a + 28), trainingEnd: day(a + 38),
  jamStart: day(a + 40), jamEnd: day(a + 42), resultsAt: day(a + 43),
});
const rules = "Takımlar 2 programcı ve 1 tasarımcıdan oluşur.\nOyun, yarışma süresi içinde geliştirilir.\nKullanılan hazır varlıklar teslim sayfasında belirtilir.";
const year = new Date().getFullYear();
const theme = (t: Partial<EventTheme>): EventTheme => ({ ...DEFAULT_THEME, ...t });

await db().transaction(async (tx) => {
  const [existing] = await tx.select({ n: sql<number>`count(*)::int` }).from(users);
  if (existing!.n > 0) { console.log("Veritabanı boş değil; örnek veri eklenmedi."); return; }

  const passwordHash = await hashPassword(password);
  const people: [string, string][] = [
    ["yonetici", "Derya Aksu"], ["organizator", "Mert Yalın"], ["organizator2", "Selin Koru"], ["egitmen", "Onur Tekin"],
    ["yardimci", "Ece Bulut"], ["juri", "Kaan Ersoy"], ["katilimci", "Nehir Uslu"], ["basvuran", "Arda Çınar"],
  ];
  const rows = await tx.insert(users).values(people.map(([key, name]) => ({ email: `${key}@jam.test`, name, passwordHash }))).returning();
  const id = (key: string) => rows.find((r) => r.email === `${key}@jam.test`)!.id;

  const seeded = await tx.insert(events).values([
    {
      slug: "kazdagi-game-jam", name: "Kazdağı Game Jam", year, status: "published", ...dates(-5), theme: DEFAULT_THEME, rules,
      summary: "On günlük eğitim kampı, ardından 48 saatte bir oyun.",
      description: "Oyun geliştirmeye başlamak isteyen programcı ve tasarımcıları bir araya getiriyoruz. Önce kampta birlikte öğreniyor, sonra takım hâlinde bir oyun tamamlıyoruz.",
      location: "Çağış Yerleşkesi, Mühendislik Fakültesi", contactEmail: "jam@jam.test",
    },
    {
      slug: "korfez-oyun-kampi", name: "Körfez Oyun Kampı", year, status: "published", ...dates(-32), rules,
      theme: theme({ background: "#BFE3F2", ink: "#10284A", accent: "#C2410C", font: "instrument", layout: "poster" }),
      summary: "Unity ve oyun tasarımı üzerine yoğun bir kamp.",
      description: "Katılımcılar eğitimlerini sürdürüyor. Yarışma, kampın bitiminden iki gün sonra başlıyor.",
      location: "Çağış Yerleşkesi, Bilgisayar Laboratuvarı 2", contactEmail: "jam@jam.test",
    },
    {
      slug: "zeytin-jam", name: "Zeytin Jam", year: year - 1, status: "archived", ...dates(-380), rules,
      theme: theme({ background: "#2F3E1F", ink: "#F3F1D8", accent: "#E9C46A", font: "fraunces", layout: "compact", showCountdown: false }),
      summary: "İlk yılın kampı ve yarışması.", description: "Sekiz takım, hasat mevsiminde iki gün boyunca oyun geliştirdi.",
      location: "Çağış Yerleşkesi", contactEmail: "jam@jam.test",
    },
  ]).returning();
  const [open, running, old] = seeded.map((e) => e.id) as [string, string, string];
  const roles: [string, Role, string | null][] = [
    ["yonetici", "admin", null], ["organizator", "organizer", open], ["organizator", "organizer", old], ["organizator2", "organizer", running],
    ["egitmen", "instructor", running], ["yardimci", "assistant", running], ["juri", "jury", running],
    ["organizator2", "jury", open], ["katilimci", "participant", running], ["basvuran", "applicant", open],
  ];
  await tx.insert(roleAssignments).values(roles.map(([key, role, eventId]) => ({ userId: id(key), role, eventId })));
  console.log(`${people.length} kişi ve ${seeded.length} etkinlik eklendi.`);
});
await db().$client.end();

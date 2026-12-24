import { sql } from "drizzle-orm";
import { DEFAULT_CONFIG, DEFAULT_CRITERIA } from "@/lib/application";
import { samplePdf } from "@/lib/sample-pdf";
import { DEFAULT_THEME, type EventTheme } from "@/lib/theme";
import type { Role } from "@/lib/roles";
import { hashPassword } from "@/server/auth/crypto";
import { db } from "@/server/db";
import {
  applications,
  applicationSettings,
  departments,
  evaluationCriteria,
  events,
  faculties,
  files,
  reviews,
  reviewScores,
  roleAssignments,
  users,
} from "@/server/db/schema";
import { seedCamp } from "./seed/camp";
import { seedCommunity } from "./seed/community";
import { memberFactory, NEW_GAMES, OLD_GAMES, seedJam } from "./seed/jam";
import { issueIn } from "@/server/modules/certificates";
import { storePdf } from "@/server/modules/files";

// Bütün kişiler uydurmadır; .test uzantısı gerçek bir adrese e-posta gitmesini engeller.
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) throw new Error("SEED_PASSWORD en az 10 karakter olmalı (.env).");

const DAY = 86_400_000;
const day = (n: number) => new Date(Math.floor(Date.now() / DAY) * DAY + n * DAY + 6 * 3600_000); // 09.00 TSİ
const dates = (a: number) => ({
  applicationStart: day(a),
  applicationEnd: day(a + 21),
  trainingStart: day(a + 28),
  trainingEnd: day(a + 38),
  jamStart: day(a + 40),
  jamEnd: day(a + 42),
  resultsAt: day(a + 43),
});
const rules =
  "Takımlar 2 programcı ve 1 tasarımcıdan oluşur.\nOyun, yarışma süresi içinde geliştirilir.\nKullanılan hazır varlıklar teslim sayfasında belirtilir.";
const year = new Date().getFullYear();
const theme = (t: Partial<EventTheme>): EventTheme => ({ ...DEFAULT_THEME, ...t });

await db().transaction(async (tx) => {
  const [existing] = await tx.select({ n: sql<number>`count(*)::int` }).from(users);
  if (existing!.n > 0) {
    console.log("Veritabanı boş değil; örnek veri eklenmedi.");
    return;
  }

  const passwordHash = await hashPassword(password);
  const people: [string, string][] = [
    ["yonetici", "Derya Aksu"],
    ["organizator", "Mert Yalın"],
    ["organizator2", "Selin Koru"],
    ["egitmen", "Onur Tekin"],
    ["yardimci", "Ece Bulut"],
    ["juri", "Kaan Ersoy"],
    ["juri2", "Defne Arslan"],
    ["katilimci", "Nehir Uslu"],
    ["basvuran", "Arda Çınar"],
  ];
  const rows = await tx
    .insert(users)
    .values(people.map(([key, name]) => ({ email: `${key}@jam.test`, name, passwordHash })))
    .returning();
  const id = (key: string) => rows.find((r) => r.email === `${key}@jam.test`)!.id;

  const seeded = await tx
    .insert(events)
    .values([
      {
        slug: "baun-game-jam",
        name: "BAÜN Game Jam",
        year,
        status: "published",
        ...dates(-5),
        theme: DEFAULT_THEME,
        rules,
        summary: "On günlük eğitim kampı, ardından 48 saatte bir oyun.",
        description:
          "Oyun geliştirmeye başlamak isteyen programcı ve tasarımcıları bir araya getiriyoruz. Önce kampta birlikte öğreniyor, sonra takım hâlinde bir oyun tamamlıyoruz.",
        location: "Çağış Yerleşkesi, Mühendislik Fakültesi",
        contactEmail: "jam@jam.test",
      },
      {
        slug: "baun-oyun-kampi",
        name: "BAÜN Oyun Kampı",
        year,
        status: "published",
        ...dates(-32),
        rules,
        theme: theme({ background: "#0F1B3D", ink: "#F8FAFC", accent: "#5685FF", layout: "poster" }),
        summary: "Unity ve oyun tasarımı üzerine yoğun bir kamp.",
        description: "Katılımcılar eğitimlerini sürdürüyor. Yarışma, kampın bitiminden iki gün sonra başlıyor.",
        location: "Çağış Yerleşkesi, Bilgisayar Laboratuvarı 2",
        contactEmail: "jam@jam.test",
      },
      {
        slug: "baun-mini-jam",
        name: "BAÜN Mini Jam",
        year,
        status: "published",
        ...dates(-22),
        rules,
        programmerQuota: 8,
        designerQuota: 4,
        theme: theme({ background: "#1D1B3A", ink: "#F8FAFC", accent: "#B79CFF", layout: "poster" }),
        summary: "Başvurular tamamlandı, adaylar değerlendiriliyor.",
        description: "Sonuçlar açıklandığında başvuranlara e-postayla haber verilecek.",
        location: "Çağış Yerleşkesi, Mühendislik Fakültesi",
        contactEmail: "jam@jam.test",
      },
      {
        slug: "baun-kis-jam",
        name: "BAÜN Kış Jam",
        year,
        status: "published",
        ...dates(-42),
        rules,
        programmerQuota: 8,
        designerQuota: 4,
        applicationStart: day(-60),
        applicationEnd: day(-40),
        trainingStart: day(-20),
        trainingEnd: day(-10),
        jamStart: day(-3),
        jamEnd: day(-1),
        resultsAt: day(4),
        theme: theme({ background: "#13242E", accent: "#F6C76E", layout: "poster" }),
        summary: "Oyunlar teslim edildi. Jüri değerlendiriyor, halk oylaması sürüyor.",
        description: "Dört takım 48 saatte birer oyun tamamladı. Oyunları deneyip favorinize oy verebilirsiniz.",
        location: "Çağış Yerleşkesi, Mühendislik Fakültesi",
        contactEmail: "jam@jam.test",
      },
      {
        slug: "baun-game-jam-2025",
        name: "BAÜN Game Jam",
        year: year - 1,
        status: "archived",
        ...dates(-380),
        rules,
        theme: theme({
          background: "#1E2A1C",
          ink: "#F8FAFC",
          accent: "#B7CF6A",
          layout: "compact",
          showCountdown: false,
        }),
        summary: "İlk yılın kampı ve yarışması.",
        description: "Sekiz takım, kampta öğrendikleriyle 48 saatte birer oyun tamamladı. Oyunların hepsi galeride.",
        location: "Çağış Yerleşkesi",
        contactEmail: "jam@jam.test",
      },
    ])
    .returning();
  const [open, running, deciding, judging, old] = seeded.map((e) => e.id) as [string, string, string, string, string];
  const roles: [string, Role, string | null][] = [
    ["yonetici", "admin", null],
    ["organizator", "organizer", deciding],
    ["organizator", "organizer", judging],
    ["organizator2", "organizer", judging],
    ["egitmen", "instructor", judging],
    ["organizator2", "organizer", deciding],
    ["organizator", "organizer", open],
    ["organizator", "organizer", old],
    ["organizator2", "organizer", running],
    ["egitmen", "instructor", running],
    ["yardimci", "assistant", running],
    ["juri", "jury", running],
    ["organizator2", "jury", open],
    ["katilimci", "participant", running],
    ["basvuran", "applicant", open],
  ];
  await tx.insert(roleAssignments).values(roles.map(([key, role, eventId]) => ({ userId: id(key), role, eventId })));

  // ── Başvurular ──
  const catalog: Record<string, string[]> = {
    "Mühendislik Fakültesi": ["Bilgisayar Mühendisliği", "Elektrik-Elektronik Mühendisliği", "Endüstri Mühendisliği"],
    "Güzel Sanatlar Fakültesi": ["Görsel İletişim Tasarımı", "Resim"],
    "Balıkesir Meslek Yüksekokulu": ["Bilgisayar Programcılığı", "Grafik Tasarımı"],
  };
  const deps: { id: string; name: string }[] = [];
  for (const [name, list] of Object.entries(catalog)) {
    const [f] = await tx.insert(faculties).values({ name }).returning();
    deps.push(
      ...(await tx
        .insert(departments)
        .values(list.map((d) => ({ facultyId: f!.id, name: d })))
        .returning()),
    );
  }
  const config = {
    ...DEFAULT_CONFIG,
    emailDomains: ["ogr.balikesir.edu.tr", "ogr.jam.test"],
    questions: [{ id: "ekip", label: "Ekip çalışmasında hangi görevi üstlenirsin?", long: false, required: false }],
  };
  await tx.insert(applicationSettings).values(seeded.map((e) => ({ eventId: e.id, config })));
  const criteria = await tx
    .insert(evaluationCriteria)
    .values(seeded.flatMap((e) => DEFAULT_CRITERIA.map((c, position) => ({ ...c, eventId: e.id, position }))))
    .returning();

  const first = [
    "Aylin",
    "Berk",
    "Ceren",
    "Deniz",
    "Emir",
    "Feyza",
    "Gökhan",
    "Hazal",
    "İlker",
    "Jale",
    "Kerem",
    "Lale",
    "Murat",
    "Naz",
    "Oğuz",
    "Pınar",
    "Rüzgar",
    "Sude",
    "Tolga",
    "Umay",
  ];
  const last = [
    "Akın",
    "Balcı",
    "Coşar",
    "Durmaz",
    "Eren",
    "Fidan",
    "Güler",
    "Işık",
    "Kılıç",
    "Öztaş",
    "Parlak",
    "Sarı",
    "Türkmen",
  ];
  type Extra = Partial<typeof applications.$inferInsert>;
  async function apply(eventId: string, n: number, when: Date, extra: Extra = {}) {
    const name = `${first[n % first.length]} ${last[n % last.length]}`,
      studentNo = String(202300000000 + n);
    const designer = n % 3 === 0,
      stored = await storePdf({
        name: "transkript.pdf",
        bytes: samplePdf(`Ornek transkript ${studentNo} (sentetik veri)`),
      });
    const [file] = await tx.insert(files).values(stored.record).returning();
    const [row] = await tx
      .insert(applications)
      .values({
        eventId,
        email: `${studentNo}@ogr.jam.test`,
        studentNo,
        name,
        phone: `+90555${String(1000000 + n)}`,
        departmentId: deps[designer ? 3 + (n % 2) : n % 3]!.id,
        classYear: 1 + (n % 4),
        gpa: (2 + ((n * 37) % 200) / 100).toFixed(2),
        category: designer ? "designer" : "programmer",
        transcriptId: file!.id,
        consentAt: when,
        createdAt: when,
        updatedAt: when,
        tools: designer ? "Figma, Blender" : "C#, Unity",
        motivation: "Bir oyunu baştan sona tamamlamak ve takımla çalışmayı öğrenmek istiyorum.",
        ...extra,
      })
      .returning();
    return row!;
  }
  for (let n = 1; n <= 14; n++) await apply(open, n, day(-5 + ((n * 7) % 5)));
  for (let n = 20; n < 26; n++)
    await apply(old, n, day(-370), { status: "rejected", studentCheck: "verified", decidedAt: day(-355) });
  for (let n = 20; n < 44; n++) {
    const app = await apply(deciding, n, day(-21 + ((n * 11) % 19)), { studentCheck: "verified" });
    if (n >= 42) {
      await tx
        .update(applications)
        .set({ studentCheck: "pending" })
        .where(sql`id = ${app.id}`);
      continue;
    }
    for (const [k, key] of ["organizator", "organizator2"].entries()) {
      const [review] = await tx
        .insert(reviews)
        .values({ applicationId: app.id, reviewerId: id(key) })
        .returning();
      await tx
        .insert(reviewScores)
        .values(
          criteria
            .filter((c) => c.eventId === deciding)
            .map((c, i) => ({ reviewId: review!.id, criterionId: c.id, score: 4 + ((n * 7 + i * 3 + k) % 7) })),
        );
    }
  }
  await seedCamp(tx, {
    eventId: running,
    passwordHash,
    apply: (n, when, extra) => apply(running, n, when, extra),
    id,
    day,
  });
  const jam = { passwordHash, id };
  await seedJam(tx, jam, {
    eventId: old,
    specs: OLD_GAMES,
    finished: true,
    jamEnd: seeded[4]!.jamEnd!,
    theme: "Hasat",
    makeMember: memberFactory(tx, jam, old, 200, (n) => apply(old, n, day(-378 + ((n * 5) % 16)))),
  });
  await seedJam(tx, jam, {
    eventId: judging,
    specs: NEW_GAMES,
    finished: false,
    jamEnd: seeded[3]!.jamEnd!,
    theme: "Sessizlik",
    makeMember: memberFactory(tx, jam, judging, 230, (n) => apply(judging, n, day(-58 + ((n * 5) % 16))), {
      0: id("katilimci"),
    }),
  });
  await apply(running, 60, day(-20), {
    name: "Nehir Uslu",
    studentCheck: "verified",
    status: "confirmed",
    userId: id("katilimci"),
    confirmBy: day(-6),
    decidedAt: day(-9),
    respondedAt: day(-8),
  });
  await seedCommunity(tx, { id, day, events: { open, running, deciding, judging, old } });
  await issueIn(tx, seeded[4]!);
  console.log(`${people.length} kişi ve ${seeded.length} etkinlik eklendi.`);
});
await db().$client.end();

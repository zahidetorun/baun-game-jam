import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { rng } from "@/lib/team-builder";
import type { Tx } from "@/server/db";
import {
  albums,
  announcements,
  attendance,
  budgetItems,
  equipment,
  eventAssets,
  eventFaqs,
  files,
  meals,
  mediaComments,
  mediaLikes,
  mediaPosts,
  mediaReports,
  mediaTags,
  notifications,
  orgTasks,
  payEntries,
  roleAssignments,
  sponsors,
  teams,
  trainings,
  trainingStaff,
  workspaces,
} from "@/server/db/schema";
import { locate } from "@/server/modules/files";

type Scene = "lab" | "masa" | "sunum" | "sahne" | "gece" | "mola";
type Palette = { wall: string; floor: string; dark: string; light: string; accent: string };
const SKIN = ["#e8b48f", "#c98d66", "#f0c9a4", "#9a6544"],
  HAIR = ["#20242f", "#4a2f24", "#7b4a2d", "#151821"],
  SHIRT = ["#c8fa2c", "#5685ff", "#f6c76e", "#ff9f6b", "#b79cff", "#e7ecf3"];
/** Kamp günlerinden sahneler: gerçek kişi içermeyen, kendi çizimimiz olan piksel resimler. */
function scene(kind: Scene, seed: number, p: Palette) {
  const random = rng(seed * 7919 + 3),
    W = 80,
    H = 60,
    out: string[] = [],
    r = (x: number, y: number, w: number, h: number, f: string) =>
      out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`),
    any = <T>(a: T[]) => a[Math.floor(random() * a.length)]!;
  const head = (x: number, y: number, back = false) => {
    const hair = any(HAIR),
      long = random() < 0.4;
    r(x, y, 6, 6, back ? hair : any(SKIN));
    r(x, y - 1, 6, 2, hair);
    r(x - 1, y, 1, long ? 7 : 3, hair);
    r(x + 6, y, 1, long ? 7 : 3, hair);
    if (!back) {
      r(x + 1, y + 3, 1, 1, "#151821");
      r(x + 4, y + 3, 1, 1, "#151821");
    }
  };
  const person = (x: number, y: number, back = false, arms = false) => {
    const s = any(SHIRT);
    r(x - 2, y + 7, 10, 10, s);
    r(x + 2, y + 6, 2, 1, "#c98d66");
    if (arms) {
      r(x - 4, y - 1, 2, 9, s);
      r(x + 8, y - 1, 2, 9, s);
      r(x - 4, y - 3, 2, 2, "#e8b48f");
      r(x + 8, y - 3, 2, 2, "#e8b48f");
    }
    head(x, y, back);
  };
  const laptop = (x: number, y: number) => {
    r(x, y, 12, 8, p.dark);
    r(x + 1, y + 1, 10, 6, "#0d1524");
    for (let i = 0; i < 4; i++)
      r(x + 2, y + 2 + i, 2 + Math.floor(random() * 6), 0.6, any([p.accent, "#5685ff", "#f8fafc"]));
    r(x - 1, y + 8, 14, 1, p.light);
  };
  r(0, 0, W, H, p.wall);
  r(0, 44, W, 16, p.floor);
  if (kind === "lab" || kind === "masa") {
    for (let i = 0; i < 3; i++) {
      r(5 + i * 26, 5, 20, 13, p.light);
      r(6 + i * 26, 6, 18, 11, "#8fc6e8");
      r(6 + i * 26, 13, 18, 4, "#4f8f6b");
      r(14.5 + i * 26, 6, 1, 11, p.light);
    }
  }
  if (kind === "lab") {
    [8, 32, 56].forEach((x) => {
      person(x + 5, 24);
      r(x - 4, 41, 24, 3, "#b98a5e");
      r(x - 2, 44, 2, 12, "#8a6443");
      r(x + 16, 44, 2, 12, "#8a6443");
      laptop(x + 1, 32);
    });
  }
  if (kind === "masa") {
    [10, 34, 58].forEach((x) => person(x, 22));
    r(3, 39, 74, 5, "#c99a6b");
    r(6, 44, 3, 13, "#8a6443");
    r(71, 44, 3, 13, "#8a6443");
    laptop(16, 30);
    laptop(50, 30);
    [32, 38, 43].forEach((x) => {
      r(x, 36, 4, 3, "#f8fafc");
      r(x + 1, 37, 2, 1, p.accent);
    });
    r(66, 35, 3, 4, p.accent);
  }
  if (kind === "sunum") {
    r(16, 4, 48, 27, p.light);
    r(17, 5, 46, 25, p.dark);
    r(21, 9, 18, 2, p.accent);
    for (let i = 0; i < 4; i++) r(21, 14 + i * 3, 10 + Math.floor(random() * 12), 1, "#94a3b8");
    r(46, 12, 12, 12, "#5685ff");
    r(49, 15, 6, 6, p.accent);
    person(6, 22);
    [10, 25, 40, 55, 69].forEach((x) => person(x, 45, true));
  }
  if (kind === "sahne") {
    r(0, 0, 8, 44, p.accent);
    r(72, 0, 8, 44, p.accent);
    r(8, 0, 64, 4, p.dark);
    r(4, 40, 72, 5, "#b98a5e");
    [18, 36, 54].forEach((x, i) => person(x, 22, false, i === 1 || random() < 0.5));
    r(36, 8, 8, 5, "#f6c76e");
    r(34, 9, 2, 2, "#f6c76e");
    r(44, 9, 2, 2, "#f6c76e");
    r(39, 13, 2, 3, "#f6c76e");
    r(37, 16, 6, 1, "#f6c76e");
    for (let i = 0; i < 34; i++) r(9 + Math.floor(random() * 62), 4 + Math.floor(random() * 33), 1, 1, any(SHIRT));
    [6, 22, 38, 54, 70].forEach((x) => person(x, 50, true, random() < 0.4));
  }
  if (kind === "gece") {
    r(0, 0, W, H, "#0b1220");
    for (let i = 0; i < 40; i++) r(Math.floor(random() * W), Math.floor(random() * 20), 0.6, 0.6, "#f8fafc");
    r(62, 6, 7, 7, "#f6e7c0");
    r(60, 5, 6, 6, "#0b1220");
    r(8, 20, 64, 30, "#1f2e43");
    r(8, 18, 64, 2, "#2a3a51");
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 9; x++) r(12 + x * 6.6, 23 + y * 8, 4, 4, random() < 0.55 ? "#f6c76e" : "#101827");
    r(0, 50, W, 10, "#16241f");
    r(36, 42, 8, 8, p.accent);
  }
  if (kind === "mola") {
    r(6, 6, 22, 22, p.light);
    r(7, 7, 20, 20, "#8fc6e8");
    r(7, 20, 20, 7, "#4f8f6b");
    r(60, 26, 12, 3, "#b98a5e");
    r(62, 12, 8, 14, "#4f8f6b");
    r(65, 10, 3, 4, "#6fb58a");
    [18, 34, 50].forEach((x, i) => {
      person(x, 25 + (i % 2));
      r(x + 8, 34, 3, 4, "#f8fafc");
    });
    r(2, 46, 76, 4, "#c99a6b");
    for (let i = 0; i < 5; i++) {
      r(8 + i * 14, 43, 8, 3, "#f8fafc");
      r(10 + i * 14, 42, 4, 1, any(["#ff9f6b", "#f6c76e", "#8fb84a"]));
    }
  }
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="1200" height="900" shape-rendering="crispEdges">${out.join("")}</svg>`,
  );
}
const PALETTES: Palette[] = [
  { wall: "#2b3d57", floor: "#1f2e43", dark: "#101827", light: "#dce3ec", accent: "#c8fa2c" },
  { wall: "#3a4d74", floor: "#283a5c", dark: "#141f38", light: "#e5ecff", accent: "#5685ff" },
  { wall: "#4a4266", floor: "#332d4b", dark: "#1d1b3a", light: "#ece6ff", accent: "#b79cff" },
  { wall: "#2f4c4f", floor: "#213739", dark: "#13242e", light: "#e3f3ef", accent: "#f6c76e" },
];
async function store(tx: Tx, svg: Buffer, ownerId: string, eventId: string, scope: "public" | "event" | "owner") {
  const base = randomUUID(),
    bytes = await sharp(svg).webp({ lossless: true }).toBuffer();
  await mkdir(locate(""), { recursive: true });
  await writeFile(locate(`${base}.webp`), bytes);
  await sharp(svg)
    .resize(640)
    .webp({ lossless: true })
    .toFile(locate(`${base}-k.webp`));
  const [f] = await tx
    .insert(files)
    .values({
      storageKey: `${base}.webp`,
      thumbKey: `${base}-k.webp`,
      originalName: "fotograf.webp",
      mime: "image/webp",
      size: bytes.length,
      sha256: "0".repeat(64),
      kind: "image",
      scope,
      ownerId,
      eventId,
    })
    .returning();
  return f!.id;
}
/** Sponsor logosu: uydurma işletme, kendi çizimimiz. */
const logo = (name: string, color: string, mark: number) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="240" viewBox="0 0 360 120"><g fill="${color}" shape-rendering="crispEdges">${
      [
        ["M20 40h40v40H20z M30 50h20v20H30z", "evenodd"],
        ["M20 80V40h14v26h12V40h14v40z", ""],
        ["M20 40h40v12H34v16h26v12H20z", ""],
        ["M20 60h14V46h14v14h14v14H48v14H34V74H20z", ""],
      ].map(([d, rule]) => `<path d="${d}" ${rule ? `fill-rule="${rule}"` : ""}/>`)[mark % 4]
    }</g><text x="76" y="72" font-family="Space Grotesk, DejaVu Sans, sans-serif" font-weight="700" font-size="${name.length > 12 ? 27 : 34}" fill="#101827">${name}</text></svg>`,
  );

export async function seedCommunity(
  tx: Tx,
  c: {
    id: (key: string) => string;
    day: (n: number) => Date;
    events: { open: string; running: string; deciding: string; judging: string; old: string };
  },
) {
  const { open, running, deciding, judging, old } = c.events,
    org = c.id("organizator"),
    org2 = c.id("organizator2"),
    HOUR = 3600_000;

  // Başvurusu açık etkinliğin programı önceden ilan edilir.
  await tx
    .insert(roleAssignments)
    .values([
      { userId: c.id("egitmen"), role: "instructor", eventId: open },
      { userId: c.id("yardimci"), role: "assistant", eventId: open },
      { userId: c.id("juri"), role: "jury", eventId: open },
      ...[judging, old].flatMap((eventId) => [
        { userId: c.id("egitmen"), role: "instructor" as const, eventId },
        { userId: c.id("yardimci"), role: "assistant" as const, eventId },
      ]),
    ])
    .onConflictDoNothing();
  const plan: [string, string, number, number][] = [
    ["Oyun fikrinden prototipe", "Kâğıt prototip, oyun döngüsü ve hedef belirleme.", 23, 4],
    ["Unity'ye giriş", "Sahne, bileşen ve C# temelleri.", 24, 8],
    ["Piksel sanat ve arayüz", "Palet seçimi, animasyon ve okunabilir arayüz.", 25, 6],
    ["Oynanış ve fizik", "Çarpışma, hareket ve geri bildirim.", 27, 8],
    ["Ses ve atmosfer", "Ses efektleri ve müzikle his yaratma.", 29, 4],
    ["Takımla Git kullanımı", "Dal açma, birleştirme ve çakışma çözme.", 31, 4],
  ];
  // Biten etkinliklerin programı, yoklaması ve ödenmiş hakedişi de arşivde durur.
  for (const [eventId, shift] of [
    [open, 0],
    [judging, -43],
    [old, -375],
  ] as const)
    for (const [title, description, offset, hours] of plan) {
      const startsAt = c.day(offset + shift),
        [t] = await tx
          .insert(trainings)
          .values({
            eventId,
            title,
            description,
            location: "Bilgisayar Laboratuvarı 2",
            startsAt,
            endsAt: new Date(+startsAt + hours * HOUR),
          })
          .returning();
      await tx.insert(trainingStaff).values([
        { trainingId: t!.id, userId: c.id("egitmen"), role: "instructor" },
        { trainingId: t!.id, userId: c.id("yardimci"), role: "assistant" },
      ]);
      if (eventId === open) continue;
      const members = await tx
          .select({ userId: roleAssignments.userId })
          .from(roleAssignments)
          .where(and(eq(roleAssignments.eventId, eventId), eq(roleAssignments.role, "participant"))),
        endsAt = new Date(+startsAt + hours * HOUR);
      await tx.insert(attendance).values(
        members.map(({ userId }, k) => ({
          trainingId: t!.id,
          userId,
          viaQr: true,
          status: (k + offset) % 9 === 0 ? ("absent" as const) : ("present" as const),
        })),
      );
      await tx.insert(payEntries).values(
        (
          [
            ["egitmen", "instructor", 90_000],
            ["yardimci", "assistant", 45_000],
          ] as const
        ).map(([key, role, hourly]) => ({
          trainingId: t!.id,
          userId: c.id(key),
          role,
          plannedMinutes: hours * 60,
          actualMinutes: hours * 60,
          status: "paid" as const,
          hourly,
          amount: hours * hourly,
          approvedBy: org2,
          approvedAt: endsAt,
          paidAt: endsAt,
          payNote: "Havale",
        })),
      );
    }

  const faqs = [
    [
      "Daha önce hiç oyun yapmadım, başvurabilir miyim?",
      "Evet. Kamp temel bilgiden başlar; başvuruda istek ve devam edebilme durumu da değerlendirilir.",
    ],
    [
      "Hangi bölümlerden katılım olabiliyor?",
      "Balıkesir Üniversitesi öğrencisi olmanız yeterli. Programcı veya tasarımcı olarak başvurursunuz.",
    ],
    [
      "Takımımı kendim seçebilir miyim?",
      "Takımlar kampın sonunda sistem tarafından dengeli kurulur; her takımda iki programcı ve bir tasarımcı bulunur.",
    ],
    [
      "Bilgisayar getirmem gerekiyor mu?",
      "Laboratuvar bilgisayarları açık olacak. Kendi bilgisayarınızla çalışmak isterseniz getirebilirsiniz.",
    ],
    [
      "Katılım belgesi veriliyor mu?",
      "Devam koşulunu sağlayan her katılımcı, QR kodla doğrulanabilen dijital belge alır.",
    ],
  ];
  for (const [i, eventId] of [open, running, deciding, judging, old].entries())
    for (const [k, [question, answer]] of faqs.slice(0, i ? 3 : 5).entries())
      await tx
        .insert(eventFaqs)
        .values({ eventId, question: question!, answer: answer!, createdAt: new Date(Date.now() + k) });

  const firms: [string, string, string, number, string, number][] = [
    ["Kampüs Yazılım", "Ana sponsor", "#4c6a00", 2_500_000, "", 0],
    ["Piksel Donanım", "Ekipman sponsoru", "#2f5bdb", 0, "6 grafik tablet, 4 kulaklık", 1_800_000],
    ["Demlik Kahve", "İkram sponsoru", "#a4531c", 500_000, "Kamp boyunca çay ve kahve", 400_000],
    ["Öğrenci Kitabevi", "Destekleyen", "#7a3e9d", 300_000, "", 0],
  ];
  for (const eventId of [open, running, judging, old])
    for (const [i, [name, tier, color, cash, inKind, inKindValue]] of firms.entries()) {
      const file = await store(tx, logo(name, color, i), org, eventId, "public");
      await tx
        .insert(sponsors)
        .values({ eventId, name, tier, cash, inKind, inKindValue, logoId: file, createdAt: new Date(Date.now() + i) });
    }

  const shots: [Scene, string, "public" | "event", number][] = [
    ["sunum", "Kampın ilk günü, oyun döngüsünü konuşuyoruz.", "public", 0],
    ["lab", "Laboratuvarda Unity saati.", "public", 1],
    ["masa", "Kâğıt prototipler masada, herkesin bir fikri var.", "public", 1],
    ["mola", "Çay molası uzadı, fikirler çoğaldı.", "public", 2],
    ["gece", "Saat üç, ışıklar hâlâ açık.", "public", 3],
    ["masa", "Son bölümün tasarımını tartışıyoruz.", "public", 3],
    ["sahne", "Ve kazananlar sahnede!", "public", 4],
    ["lab", "Derleme hatasını beş kişi arıyoruz.", "event", 2],
  ];
  for (const [n, [eventId, count, base]] of (
    [
      [old, 8, -336],
      [judging, 6, -18],
      [running, 4, -3],
    ] as const
  ).entries()) {
    const people = (
      await tx
        .select({ id: roleAssignments.userId })
        .from(roleAssignments)
        .where(and(eq(roleAssignments.eventId, eventId), eq(roleAssignments.role, "participant")))
    ).map((x) => x.id);
    const [first] = await tx
        .insert(albums)
        .values([
          { eventId, title: "Eğitim kampı" },
          { eventId, title: "48 saat" },
        ])
        .returning(),
      list = await tx.select().from(albums).where(eq(albums.eventId, eventId)),
      squads = await tx.select({ id: teams.id }).from(teams).where(eq(teams.eventId, eventId));
    for (const [i, [kind, caption, visibility, day]] of shots.slice(0, count).entries()) {
      const author = people[(i * 5) % people.length]!,
        at = new Date(+c.day(base + day) + (i + 2) * HOUR),
        fileId = await store(tx, scene(kind, n * 100 + i, PALETTES[(i + n) % 4]!), author, eventId, visibility);
      const [post] = await tx
        .insert(mediaPosts)
        .values({
          eventId,
          authorId: author,
          fileId,
          caption,
          visibility,
          status: "visible",
          albumId: i < 4 ? first!.id : list.find((a) => a.id !== first!.id)!.id,
          createdAt: at,
        })
        .returning();
      await tx
        .insert(mediaLikes)
        .values(people.slice(0, 2 + ((i * 3) % 7)).map((userId) => ({ postId: post!.id, userId })));
      await tx.insert(mediaComments).values({
        postId: post!.id,
        userId: people[(i * 5 + 1) % people.length]!,
        body: ["Ne güzel gündü!", "Arkada görünen ben miyim?", "O hatayı hâlâ unutamıyorum.", "Seneye yine gelelim."][
          i % 4
        ]!,
        createdAt: new Date(+at + HOUR),
      });
      if (squads[i]) await tx.insert(mediaTags).values({ postId: post!.id, teamId: squads[i].id });
      if (eventId === running && i === 3)
        await tx
          .insert(mediaReports)
          .values({ postId: post!.id, userId: people[2]!, reason: "Fotoğrafta olmak istemiyorum." });
    }
  }
  for (const [i, eventId] of [old, judging, running, deciding, open].entries())
    await tx.insert(eventAssets).values({
      eventId,
      kind: "cover",
      fileId: await store(
        tx,
        scene((["sahne", "gece", "lab", "masa", "sunum"] as const)[i]!, 900 + i, PALETTES[[3, 3, 1, 2, 0][i]!]!),
        org,
        eventId,
        "public",
      ),
    });

  const notes: [string, string, string, ("participant" | "instructor" | "assistant" | "jury")[], number][] = [
    [
      running,
      "Laboratuvar giriş saatleri",
      "Laboratuvar 08.30'da açılıyor. Öğrenci kimliğinizi yanınızda bulundurun.",
      ["participant"],
      -3,
    ],
    [
      running,
      "Yarınki eğitim için hazırlık",
      "Oynanış ve fizik eğitiminden önce örnek projeyi indirip açmayı deneyin.",
      ["participant", "assistant"],
      -1,
    ],
    [
      running,
      "Yarışma günü programı",
      "Tema açılışı 09.00'da. Takım masaları bir gün önce panelde görünecek.",
      ["participant", "instructor", "jury"],
      5,
    ],
    [
      judging,
      "Teslim süresi doldu",
      "Bütün takımların oyunu elimize ulaştı. Emeğinize sağlık.",
      ["participant", "instructor"],
      -1,
    ],
    [
      judging,
      "Değerlendirme takvimi",
      "Puanlarınızı sonuç tarihinden bir gün önce onaylamanızı rica ederiz.",
      ["jury"],
      -1,
    ],
  ];
  for (const [eventId, title, body, roles, when] of notes) {
    const publishAt = c.day(when),
      past = publishAt <= new Date();
    await tx
      .insert(announcements)
      .values({ eventId, title, body, roles, publishAt, publishedAt: past ? publishAt : null, authorId: org2 });
    if (past) {
      const who = await tx
        .selectDistinct({ userId: roleAssignments.userId, role: roleAssignments.role })
        .from(roleAssignments)
        .where(eq(roleAssignments.eventId, eventId));
      await tx.insert(notifications).values(
        [...new Set(who.filter((w) => (roles as string[]).includes(w.role)).map((w) => w.userId))].map((userId) => ({
          userId,
          eventId,
          title,
          body,
          href: `/panel/etkinlikler/${eventId}/duyurular`,
          createdAt: publishAt,
        })),
      );
    }
  }

  for (const [eventId, base] of [
    [running, 0],
    [judging, -8],
    [old, -340],
    [open, 40],
  ] as const) {
    const squads = await tx.select({ id: teams.id }).from(teams).where(eq(teams.eventId, eventId));
    await tx.insert(budgetItems).values(
      (
        [
          ["expense", "Ödül", "Grafik tablet ve kulaklık", 1_450_000, -4],
          ["expense", "Tanıtım", "Afiş ve yaka kartı baskısı", 285_000, -6],
          ["expense", "Kırtasiye", "Prototip malzemeleri", 92_050, -3],
          ["expense", "Ulaşım", "Konuk jüri ulaşımı", 340_000, -2],
          ["income", "Diğer", "Fakülte desteği", 750_000, -8],
        ] as const
      ).map(([kind, category, title, amount, d]) => ({
        eventId,
        kind,
        category,
        title,
        amount,
        happenedOn: c.day(base + d),
      })),
    );
    await tx.insert(meals).values([
      { eventId, title: "Öğle yemeği, kamp", servedAt: c.day(base + 1), headcount: 30, cost: 420_000 },
      {
        eventId,
        title: "Gece ikramı, yarışma",
        servedAt: c.day(base + 7),
        headcount: 34,
        cost: 180_000,
        note: "İki vejetaryen, bir glutensiz",
      },
    ]);
    await tx.insert(equipment).values(
      [
        ["Grafik tablet 1", "GT-001"],
        ["Grafik tablet 2", "GT-002"],
        ["Kulaklık seti", "KL-010"],
        ["Yedek dizüstü", "PC-104"],
        ["Oyun kolu", "OK-021"],
      ].map(([name, serial], i) => ({
        eventId,
        name: name!,
        serial: serial!,
        ...(squads[i]
          ? { status: "assigned" as const, teamId: squads[i].id }
          : i === 4
            ? { status: "broken" as const, note: "Sol analog takılıyor" }
            : {}),
      })),
    );
    await tx.insert(workspaces).values(
      Array.from({ length: 4 }, (_, i) => ({
        eventId,
        name: `Masa ${i + 1}`,
        capacity: 4,
        teamId: squads[i]?.id ?? null,
        note: i < 2 ? "Laboratuvar 2" : "Laboratuvar 3",
      })),
    );
    await tx.insert(orgTasks).values(
      (
        [
          ["Yaka kartlarını bastır", org2, "done", -1],
          ["Jüri davetlerini gönder", org, "doing", 2],
          ["Yarışma gecesi nöbet çizelgesi", org2, "todo", 5],
          ["Ödülleri teslim al", null, "todo", 6],
        ] as const
      ).map(([title, assigneeId, status, d]) => ({
        eventId,
        title,
        assigneeId,
        status: eventId === old ? ("done" as const) : status,
        dueAt: c.day(base + d),
      })),
    );
  }
}

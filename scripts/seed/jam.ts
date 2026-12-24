import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import yazl from "yazl";
import { rng } from "@/lib/team-builder";
import { rankGames } from "@/lib/scoring";
import type { Tx } from "@/server/db";
import {
  awards,
  awardWinners,
  devlogs,
  eventResults,
  files,
  gameResults,
  games,
  gameShots,
  gameVersions,
  jamThemes,
  juryCriteria,
  juryReviews,
  juryScores,
  roleAssignments,
  supportRequests,
  teamMembers,
  teamRuns,
  teams,
  teamTasks,
  users,
  votes,
  applications,
} from "@/server/db/schema";
import { locate } from "@/server/modules/files";

type Ctx = { passwordHash: string; id: (key: string) => string };
type Spec = {
  title: string;
  genre: string;
  engine: string;
  tech: string;
  text: string;
  how: string;
  team: string;
  colors: [string, string, string, string];
  sprite: string[];
  playable?: boolean;
};

// 12×12 piksel çizimler: . boş, 1 ve 2 ana renkler, 3 vurgu.
const SPRITES = {
  lighthouse: [
    "....3333....",
    "...322223...",
    "...311113...",
    "....1111....",
    "....1221....",
    "....1111....",
    "....2222....",
    "....1111....",
    "...111111...",
    "...222222...",
    "...111111...",
    "..33333333..",
  ],
  boat: [
    ".....1......",
    ".....12.....",
    ".....122....",
    ".....1222...",
    ".....12222..",
    ".....122222.",
    ".....1......",
    "333333333333",
    ".3222222223.",
    "..33333333..",
    "1..11..11..1",
    ".11..11..11.",
  ],
  olive: [
    "......33....",
    ".....33.33..",
    "....3...33..",
    "...11....3..",
    "..1111..11..",
    ".111211.111.",
    ".111121.1211",
    ".111111.1121",
    "..1111..1111",
    "...11....11.",
    "............",
    "............",
  ],
  clock: [
    "...222222...",
    "..21111112..",
    ".2111311112.",
    "211113111112",
    "211113111112",
    "211113333112",
    "211111111112",
    "211111111112",
    ".2111111112.",
    "..21111112..",
    "...222222...",
    "............",
  ],
  fish: [
    "............",
    "......11....",
    "....111111.2",
    "..11111111.2",
    ".1131111122.",
    ".11111111222",
    ".1111111122.",
    "..11111111.2",
    "....111111.2",
    "......11....",
    "............",
    "............",
  ],
  ghost: [
    "...111111...",
    "..11111111..",
    ".1111111111.",
    ".1133113311.",
    ".1133113311.",
    ".1111111111.",
    ".1111111111.",
    ".1111221111.",
    ".1111111111.",
    ".1111111111.",
    ".11.1111.11.",
    ".1...11...1.",
  ],
  key: [
    "...3333.....",
    "..33..33....",
    "..3....3....",
    "..33..33....",
    "...3333.....",
    "....33......",
    "....33......",
    "....3333....",
    "....33......",
    "....3333....",
    "....33......",
    "............",
  ],
  mushroom: [
    "....1111....",
    "..11111111..",
    ".1133111131.",
    ".1133111111.",
    "111111133111",
    "111111133111",
    ".2222222222.",
    "....2222....",
    "....2322....",
    "....2222....",
    "...222222...",
    "............",
  ],
  robot: [
    ".....33.....",
    ".....22.....",
    "..11111111..",
    "..13311331..",
    "..13311331..",
    "..11111111..",
    "....2222....",
    ".1111111111.",
    ".1.112211.1.",
    ".1.111111.1.",
    "...11..11...",
    "..222..222..",
  ],
  cat: [
    ".1......1...",
    ".11....11...",
    ".11111111...",
    ".13111131...",
    ".11133111..1",
    "..111111...1",
    "..1111111..1",
    ".111111111.1",
    ".1211111211.",
    ".111111111..",
    ".11.1.1.11..",
    "............",
  ],
  rocket: [
    ".....33.....",
    "....1111....",
    "....1111....",
    "...112211...",
    "...112211...",
    "...111111...",
    "...111111...",
    "..21111112..",
    ".2211111122.",
    ".22.1111.22.",
    ".....33.....",
    "....3..3....",
  ],
  bread: [
    "............",
    "...111111...",
    "..11111111..",
    ".1121121121.",
    ".1121121121.",
    ".1111111111.",
    ".1111111111.",
    ".2222222222.",
    "3..........3",
    "33333333333.",
    ".3333333333.",
    "............",
  ],
} as const;

/** Her oyun için kendi çizimimiz olan piksel kapak ve ekran görüntüsü üretir. */
async function art(s: Spec, variant: number) {
  const [sky, hill, a, b] = s.colors,
    random = rng(s.title.length * 977 + variant * 31),
    W = 40,
    H = 32,
    parts = [`<rect width="${W}" height="${H}" fill="${sky}"/>`];
  for (let i = 0; i < 26; i++)
    parts.push(
      `<rect x="${Math.floor(random() * W)}" y="${Math.floor(random() * 18)}" width=".5" height=".5" fill="${b}" opacity=".7"/>`,
    );
  let h = 8;
  for (let x = 0; x < W; x++) {
    h = Math.max(4, Math.min(13, h + Math.round((random() - 0.5) * 3)));
    parts.push(`<rect x="${x}" y="${H - h}" width="1" height="${h}" fill="${hill}"/>`);
    if (random() < 0.12)
      parts.push(`<rect x="${x}" y="${H - 2 - Math.floor(random() * (h - 2))}" width="1" height="1" fill="${b}"/>`);
  }
  const size = variant ? 1 : 2,
    ox = variant ? 4 + Math.floor(random() * 22) : 8,
    oy = variant ? 10 : 4;
  s.sprite.forEach((row, y) =>
    [...row].forEach(
      (c, x) =>
        c !== "." &&
        parts.push(
          `<rect x="${ox + x * size}" y="${oy + y * size}" width="${size}" height="${size}" fill="${c === "1" ? a : c === "2" ? hill : b}" ${c === "2" ? `stroke="${a}" stroke-width=".12"` : ""}/>`,
        ),
    ),
  );
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="1200" height="960" shape-rendering="crispEdges">${parts.join("")}</svg>`,
  );
}
async function image(tx: Tx, svg: Buffer, ownerId: string, eventId: string, teamId: string, scope: "public" | "team") {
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
      originalName: "gorsel.webp",
      mime: "image/webp",
      size: bytes.length,
      sha256: "0".repeat(64),
      kind: "image",
      scope,
      ownerId,
      eventId,
      teamId,
    })
    .returning();
  return f!.id;
}

/** Örnek HTML5 oyunu: düşen zeytinleri sepetle yakala. */
const MINI = `<!doctype html><html lang="tr"><meta charset="utf-8"><title>Zeytin Hasadı</title><style>html,body{margin:0;height:100%;background:#101827;display:grid;place-items:center;font:16px sans-serif;color:#f8fafc}canvas{width:min(100vw,177.7vh);image-rendering:pixelated;touch-action:none}</style><canvas id="c" width="320" height="180"></canvas><script>
const c=document.getElementById("c"),g=c.getContext("2d");let x=150,left=false,right=false,o=[],score=0,miss=0,t=0,over=false;
addEventListener("keydown",e=>{if(e.key==="ArrowLeft")left=true;if(e.key==="ArrowRight")right=true;if(over&&(e.key===" "||e.key==="Enter"))reset()});
addEventListener("keyup",e=>{if(e.key==="ArrowLeft")left=false;if(e.key==="ArrowRight")right=false});
c.addEventListener("pointermove",e=>{const r=c.getBoundingClientRect();x=(e.clientX-r.left)/r.width*320-16});c.addEventListener("pointerdown",()=>over&&reset());
function reset(){o=[];score=miss=t=0;over=false}
function frame(){t++;g.fillStyle="#101827";g.fillRect(0,0,320,180);g.fillStyle="#192638";for(let i=0;i<40;i++)g.fillRect(i*8,150-((i*37)%28),8,60);
if(!over){if(left)x-=4;if(right)x+=4;x=Math.max(0,Math.min(288,x));if(t%Math.max(16,44-score)===0)o.push({x:8+Math.random()*300,y:-6,v:1.2+score*.03});
for(const p of o)p.y+=p.v;o=o.filter(p=>{if(p.y>158&&p.y<170&&p.x>x-4&&p.x<x+34){score++;return false}if(p.y>182){miss++;return false}return true});if(miss>=5)over=true}
g.fillStyle="#8fb84a";for(const p of o){g.fillRect(p.x,p.y,6,8);g.fillStyle="#5d7d2b";g.fillRect(p.x+3,p.y-3,2,3);g.fillStyle="#8fb84a"}
g.fillStyle="#20d6c7";g.fillRect(x,164,32,4);g.fillRect(x+3,168,26,8);g.fillStyle="#f8fafc";g.font="10px monospace";g.fillText("Zeytin: "+score,8,14);g.fillText("Kalan: "+(5-miss),262,14);
if(over){g.font="16px monospace";g.fillText("Hasat bitti: "+score,92,84);g.font="10px monospace";g.fillText("Yeniden için dokun veya boşluk",74,102)}requestAnimationFrame(frame)}frame();</script></html>`;
const zip = (entries: Record<string, string>) =>
  new Promise<Buffer>((ok, no) => {
    const z = new yazl.ZipFile(),
      c: Buffer[] = [];
    for (const [n, b] of Object.entries(entries)) z.addBuffer(Buffer.from(b), n);
    z.end();
    z.outputStream
      .on("data", (d: Buffer) => c.push(d))
      .on("end", () => ok(Buffer.concat(c)))
      .on("error", no);
  });

export const OLD_GAMES: Spec[] = [
  {
    title: "Zeytin Hasadı",
    genre: "Refleks",
    engine: "HTML5",
    tech: "JavaScript, Canvas",
    team: "Dal Budak",
    playable: true,
    colors: ["#16241b", "#22382a", "#8fb84a", "#e3c565"],
    sprite: [...SPRITES.olive],
    text: "Hasat zamanı geldi. Dallardan düşen zeytinleri sepetinizle toplayın; hız arttıkça rüzgâr da sertleşiyor.",
    how: "Sol ve sağ ok tuşlarıyla ya da parmağınızla sepeti hareket ettirin. Beş zeytin kaçırınca oyun biter.",
  },
  {
    title: "Son Fener",
    genre: "Bulmaca",
    engine: "Unity",
    tech: "C#, Aseprite",
    team: "Gece Vardiyası",
    colors: ["#0f1b3d", "#1c2f5e", "#f8fafc", "#f6c76e"],
    sprite: [...SPRITES.lighthouse],
    text: "Sisli bir gecede deniz fenerinin ışığını yönlendirerek gemileri kayalıklardan uzak tutuyorsunuz.",
    how: "Aynaları fareyle çevirin. Işık, gemiye ulaşınca bölüm tamamlanır.",
  },
  {
    title: "Duran Saat",
    genre: "Platform",
    engine: "Godot",
    tech: "GDScript",
    team: "Kırk Beşinci Dakika",
    colors: ["#2b1d3a", "#41305a", "#d9c7f5", "#ff9090"],
    sprite: [...SPRITES.clock],
    text: "Saat kulesi durunca kasabanın zamanı da durdu. Zamanı kısa süreliğine başlatıp yolunuzu açın.",
    how: "Ok tuşlarıyla yürüyün, boşlukla zıplayın, Z ile zamanı başlatın.",
  },
  {
    title: "Mantar Postası",
    genre: "Macera",
    engine: "Unity",
    tech: "C#",
    team: "Ormancılar",
    colors: ["#1d2a24", "#2d4238", "#ff9f6b", "#f8fafc"],
    sprite: [...SPRITES.mushroom],
    text: "Ormanın en küçük postacısı olarak mektupları yağmur başlamadan sahiplerine ulaştırın.",
    how: "WASD ile yürüyün, E ile mektubu teslim edin.",
  },
  {
    title: "Pas Tutmaz",
    genre: "Platform",
    engine: "Godot",
    tech: "GDScript, LMMS",
    team: "Hurda Takımı",
    colors: ["#1a2740", "#2a3d60", "#9db8ff", "#20d6c7"],
    sprite: [...SPRITES.robot],
    text: "Hurdalıktan uyanan küçük robot, söktüğü her parçayla yeni bir hareket öğreniyor.",
    how: "Ok tuşlarıyla yürüyün, X ile parça takın veya bırakın.",
  },
  {
    title: "Kampüs Kedisi",
    genre: "Simülasyon",
    engine: "Unity",
    tech: "C#, Aseprite",
    team: "Dört Pati",
    colors: ["#2a2233", "#40334d", "#ff9f6b", "#f6e7c0"],
    sprite: [...SPRITES.cat],
    text: "Çağış'ın sahibi sizsiniz. Öğrencilere kendinizi sevdirin, en iyi güneş köşelerini kapın.",
    how: "Fareyle gezinin, sol tuşla miyavlayın, sağ tuşla kıvrılın.",
  },
  {
    title: "Son Yakıt",
    genre: "Strateji",
    engine: "Unreal",
    tech: "Blueprint, Blender",
    team: "Yörünge",
    colors: ["#0d1330", "#1c2552", "#f8fafc", "#ff7a6b"],
    sprite: [...SPRITES.rocket],
    text: "Dönüş yolunda tek bir depo yakıt kaldı. Gezegenlerin çekimini kullanarak eve ulaşın.",
    how: "Rotayı fareyle çizin, boşlukla motoru ateşleyin.",
  },
  {
    title: "Fırın Nöbeti",
    genre: "Zaman yönetimi",
    engine: "HTML5",
    tech: "TypeScript, Canvas",
    team: "Mayalılar",
    colors: ["#33201a", "#4e3126", "#e8b06a", "#f8fafc"],
    sprite: [...SPRITES.bread],
    text: "Gün doğmadan bütün mahallenin ekmeğini yetiştirin. Sipariş çok, kürek tek.",
    how: "Siparişe tıklayın, hamuru tepsiye sürükleyin, yanmadan çıkarın.",
  },
];
export const NEW_GAMES: Spec[] = [
  {
    title: "Poyraz",
    genre: "Yarış",
    engine: "Unity",
    tech: "C#, Blender",
    team: "Yelkenciler",
    colors: ["#10303f", "#1b4a5e", "#f8fafc", "#20d6c7"],
    sprite: [...SPRITES.boat],
    text: "Rüzgârın yönünü okuyup yelkeni doğru açıyla tutarak parkuru en kısa sürede bitirin.",
    how: "Ok tuşlarıyla dümeni, A ve D ile yelkeni ayarlayın.",
  },
  {
    title: "Gece Bekçisi",
    genre: "Gizlilik",
    engine: "Godot",
    tech: "GDScript, Aseprite",
    team: "Uykusuzlar",
    playable: true,
    colors: ["#171a33", "#262b52", "#c9d4ff", "#b79cff"],
    sprite: [...SPRITES.ghost],
    text: "Müzenin hayaleti sizsiniz. Bekçiye görünmeden her eseri gerçek yerine taşıyın.",
    how: "Ok tuşlarıyla süzülün, boşlukla eseri alıp bırakın.",
  },
  {
    title: "Derin Sular",
    genre: "Keşif",
    engine: "Unreal",
    tech: "Blueprint",
    team: "Vurgun",
    colors: ["#0b2233", "#133a52", "#5685ff", "#55e2d6"],
    sprite: [...SPRITES.fish],
    text: "Oksijeniniz bitmeden batık kentin haritasını tamamlayın. Her dalışta akıntı değişiyor.",
    how: "Fareyle yön verin, sol tuşla ışığı yakın.",
  },
  {
    title: "Üç Anahtar",
    genre: "Kaçış",
    engine: "Unity",
    tech: "C#",
    team: "Kilit Taşı",
    colors: ["#33231a", "#4d3727", "#f6c76e", "#f8fafc"],
    sprite: [...SPRITES.key],
    text: "Eski bir konakta üç kapı, üç anahtar ve birbirini yalanlayan üç ipucu.",
    how: "Nesnelere tıklayın, çantanızdakileri sürükleyerek birleştirin.",
  },
];

/** Takımlar, oyunlar, jüri ve (bitmiş etkinlikte) sonuçlar. */
export async function seedJam(
  tx: Tx,
  c: Ctx,
  o: {
    eventId: string;
    specs: Spec[];
    finished: boolean;
    jamEnd: Date;
    theme: string;
    first?: string[];
    makeMember: (n: number) => Promise<{ userId: string; category: "programmer" | "designer" }>;
  },
) {
  const at = (h: number) => new Date(+o.jamEnd - h * 3600_000),
    jury = [c.id("juri"), c.id("juri2")];
  for (const j of jury)
    await tx.insert(roleAssignments).values({ userId: j, role: "jury", eventId: o.eventId }).onConflictDoNothing();
  await tx.insert(jamThemes).values({
    eventId: o.eventId,
    title: o.theme,
    description: "Temayı dilediğiniz gibi yorumlayabilirsiniz.",
    revealAt: at(48),
    announcedAt: at(48),
  });
  await tx.insert(teamRuns).values({
    eventId: o.eventId,
    kind: "applied",
    seed: 20260,
    note: "",
    actorId: c.id("organizator2"),
    createdAt: at(60),
  });
  const criteria = await tx
    .insert(juryCriteria)
    .values(
      [
        ["Oynanış", 35],
        ["Temaya uygunluk", 25],
        ["Görsel ve ses", 25],
        ["Özgünlük", 15],
      ].map(([name, weight], position) => ({
        eventId: o.eventId,
        name: name as string,
        weight: weight as number,
        position,
        minScore: 1,
        maxScore: 10,
      })),
    )
    .returning();
  const prizes = await tx
    .insert(awards)
    .values([
      { eventId: o.eventId, name: "Birincilik", prize: "Grafik tablet", kind: "rank", rank: 1 },
      { eventId: o.eventId, name: "İkincilik", prize: "Kulaklık", kind: "rank", rank: 2 },
      { eventId: o.eventId, name: "En iyi görsel", prize: "", kind: "criterion", criterionId: criteria[2]!.id },
      { eventId: o.eventId, name: "Halkın favorisi", prize: "", kind: "votes" },
    ])
    .returning();
  const scored: { gameId: string; reviews: Record<string, number>[]; votes: number }[] = [];
  for (const [i, s] of o.specs.entries()) {
    const [team] = await tx
      .insert(teams)
      .values({
        eventId: o.eventId,
        name: s.team,
        bio: "Kampta tanışıp bu oyunu 48 saatte tamamladık.",
        repoUrl: null,
        createdAt: new Date(+at(60) + i * 1000),
      })
      .returning();
    const members: string[] = [];
    for (let k = 0; k < 3; k++) {
      const m = await o.makeMember(i * 3 + k);
      members.push(m.userId);
      await tx.insert(teamMembers).values({
        teamId: team!.id,
        eventId: o.eventId,
        ...m,
        duty: m.category === "designer" ? "Görsel tasarım" : k === 0 ? "Oynanış programlama" : "Ses ve arayüz",
      });
    }
    const author = members[0]!,
      scope = "public" as const;
    const coverId = await image(tx, await art(s, 0), author, o.eventId, team!.id, scope);
    const slug = s.title
      .toLocaleLowerCase("tr")
      .replace(/[ığüşöç]/g, (x) => ({ ı: "i", ğ: "g", ü: "u", ş: "s", ö: "o", ç: "c" })[x]!)
      .replace(/[^a-z0-9]+/g, "-");
    const [game] = await tx
      .insert(games)
      .values({
        teamId: team!.id,
        eventId: o.eventId,
        slug,
        title: s.title,
        description: s.text,
        genre: s.genre,
        engine: s.engine,
        technologies: s.tech,
        instructions: s.how,
        coverId,
        publishedAt: o.jamEnd,
      })
      .returning();
    for (const v of [1, 2])
      await tx
        .insert(gameShots)
        .values({ gameId: game!.id, fileId: await image(tx, await art(s, v), author, o.eventId, team!.id, scope) });
    const html = MINI.replaceAll("Zeytin Hasadı", s.title),
      bytes = await zip({ "index.html": html }),
      key = `${randomUUID()}.zip`;
    await writeFile(locate(key), bytes);
    const [file] = await tx
      .insert(files)
      .values({
        storageKey: key,
        originalName: `${slug}.zip`,
        mime: "application/zip",
        size: bytes.length,
        sha256: "0".repeat(64),
        kind: "game",
        scope,
        ownerId: author,
        eventId: o.eventId,
        teamId: team!.id,
      })
      .returning();
    const [v] = await tx
      .insert(gameVersions)
      .values({
        gameId: game!.id,
        number: 1,
        notes: "Teslim sürümü",
        fileId: file!.id,
        play: s.playable ? "ready" : "none",
        playInfo: s.playable ? "index.html" : null,
        authorId: author,
        createdAt: at(2),
      })
      .returning();
    if (s.playable) {
      await mkdir(locate(`play/${v!.id}`), { recursive: true });
      await writeFile(locate(`play/${v!.id}/index.html`), html);
    }
    await tx.execute(`update games set final_version_id = '${v!.id}' where id = '${game!.id}'`);
    await tx.insert(teamTasks).values(
      [
        ["Ana menü", "done"],
        ["Bölüm tasarımı", "done"],
        ["Ses dengesi", o.finished ? "done" : "doing"],
      ].map(([title, status], k) => ({
        teamId: team!.id,
        title: title!,
        status: status as "done",
        assigneeId: members[k],
      })),
    );
    await tx.insert(devlogs).values([
      {
        teamId: team!.id,
        authorId: author,
        body: "Temayı konuştuk, kâğıt üstünde ilk bölümü çizdik.",
        createdAt: at(44),
      },
      {
        teamId: team!.id,
        authorId: members[1]!,
        body: "Temel mekanik çalışıyor. Sırada bölüm geçişleri var.",
        createdAt: at(20),
      },
    ]);
    if (i === 0)
      await tx.insert(supportRequests).values({
        teamId: team!.id,
        authorId: author,
        title: "Derleme boyutu",
        body: "Oyun beklediğimizden büyük çıkıyor, nasıl küçültebiliriz?",
        status: "resolved",
        helperId: c.id("egitmen"),
        createdAt: at(10),
        resolvedAt: at(9),
      });
    const reviews: Record<string, number>[] = [];
    for (const [j, juryId] of jury.entries()) {
      if (!o.finished && (j === 0 || i > 1)) continue;
      const scores = Object.fromEntries(criteria.map((cr, k) => [cr.id, 6 + ((i * 3 + k * (i + 2) + j) % 5)]));
      const [r] = await tx
        .insert(juryReviews)
        .values({
          gameId: game!.id,
          juryId,
          feedback: "Fikir net ve oyun ilk dakikada kendini anlatıyor. Zorluk artışı biraz daha yumuşak olabilir.",
        })
        .returning();
      await tx
        .insert(juryScores)
        .values(Object.entries(scores).map(([criterionId, score]) => ({ reviewId: r!.id, criterionId, score })));
      await tx.execute(`update jury_reviews set submitted_at = '${at(-20).toISOString()}' where id = '${r!.id}'`);
      reviews.push(scores);
    }
    const count = 14 + ((i * 23) % 31);
    await tx.insert(votes).values(
      Array.from({ length: count }, (_, k) => ({
        eventId: o.eventId,
        gameId: game!.id,
        voterHash: `ornek-${o.eventId}-${i}-${k}`,
      })),
    );
    scored.push({ gameId: game!.id, reviews, votes: count });
  }
  if (!o.finished) return;
  const ranked = rankGames(criteria, scored, "criteria");
  await tx
    .insert(gameResults)
    .values(
      ranked.map((r) => ({ gameId: r.gameId, eventId: o.eventId, score: r.score, rank: r.rank, votes: r.votes })),
    );
  const best = (f: (r: (typeof ranked)[number]) => number) => ranked.reduce((a, b) => (f(b) > f(a) ? b : a)).gameId;
  await tx
    .insert(awardWinners)
    .values([
      ...ranked.filter((r) => r.rank === 1).map((r) => ({ awardId: prizes[0]!.id, gameId: r.gameId })),
      ...ranked.filter((r) => r.rank === 2).map((r) => ({ awardId: prizes[1]!.id, gameId: r.gameId })),
      { awardId: prizes[2]!.id, gameId: best((r) => r.byCriterion[criteria[2]!.id]!) },
      { awardId: prizes[3]!.id, gameId: best((r) => r.votes) },
    ]);
  await tx
    .insert(eventResults)
    .values({ eventId: o.eventId, finalizedBy: c.id("organizator"), finalizedAt: at(-20), announcedAt: at(-24) });
}
/** Başvurusu onaylanmış yeni bir katılımcı açar. */
export const memberFactory =
  (
    tx: Tx,
    c: Ctx,
    eventId: string,
    start: number,
    apply: (n: number) => Promise<typeof applications.$inferSelect>,
    known: Record<number, string> = {},
  ) =>
  async (n: number) => {
    const category = n % 3 === 2 ? ("designer" as const) : ("programmer" as const);
    const app = await apply(start + n);
    let userId = known[n];
    if (!userId) {
      const [u] = await tx
        .insert(users)
        .values({ email: app.email, name: app.name, phone: app.phone, passwordHash: c.passwordHash })
        .returning();
      userId = u!.id;
    }
    await tx.execute(
      `update applications set category = '${category}', status = 'confirmed', student_check = 'verified', user_id = '${userId}', confirm_by = created_at + interval '5 days', decided_at = created_at + interval '2 days', responded_at = created_at + interval '3 days' where id = '${app.id}'`,
    );
    await tx.insert(roleAssignments).values({ userId, role: "participant", eventId }).onConflictDoNothing();
    return { userId, category };
  };

import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import os from "node:os";
import { sql } from "drizzle-orm";
import { hashToken, newToken } from "@/server/auth/crypto";
import { db } from "@/server/db";

/**
 * Ölçümlü yük testi. _test veritabanını sıfırlar, örnek veriye 2.000 başvuru ekler, üretim derlemesini ölçer.
 * Çalıştırma: npm run build && npm run test:perf  → docs/performans-sonuc.json
 */
const PORT = 3300,
  URL_ = `http://localhost:${PORT}`,
  SECONDS = Number(process.env.PERF_SECONDS ?? 8),
  USERS = 25;
const env = {
  ...process.env,
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_test",
  APP_URL: URL_,
  SEED_PASSWORD: "perf-icin-uzun-parola",
  STORAGE_DIR: "./test-results-storage",
};
process.env.DATABASE_URL = env.DATABASE_URL;
const run = (cmd: string) =>
  new Promise<void>((ok, no) =>
    spawn(cmd, { shell: true, env, stdio: "ignore" }).on("exit", (c) => (c ? no(new Error(`${cmd}: ${c}`)) : ok())),
  );
await run("npx tsx tests/e2e/reset.ts");
await run("npx tsx scripts/migrate.ts");
await run("npx tsx scripts/seed.ts");
const one = async <T extends Record<string, unknown>>(q: ReturnType<typeof sql>) => (await db().execute<T>(q)).rows[0]!;
const { id: eventId } = await one<{ id: string }>(sql`select id from events where slug = 'baun-mini-jam'`),
  { id: staff } = await one<{ id: string }>(sql`select id from users where email = 'organizator2@jam.test'`);
await db().execute(sql`
    insert into
      applications (
        event_id,
        student_no,
        email,
        name,
        phone,
        department_id,
        class_year,
        gpa,
        category,
        consent_at,
        created_at
      )
    select
      ${eventId},
      (202400000000 + n)::text,
      (202400000000 + n) || '@ogr.jam.test',
      'Aday ' || n,
      '+905550000000',
      (
        select
          id
        from
          departments
        order by
          id
        limit
          1
        offset
          n % 7
      ),
      1 + n % 4,
      2 + (n % 200) / 100.0,
      (
        case
          when n % 3 = 0 then 'designer'
          else 'programmer'
        end
      )::application_category,
      now(),
      now() - n * interval '1 minute'
    from
      generate_series(1, 2000) n
  `);
await db().execute(sql`analyze`);
const token = newToken();
await db().execute(
  sql`
    insert into
      sessions (token_hash, user_id, expires_at)
    values
      (${hashToken(token)}, ${staff}, now() + interval '1 hour')
  `,
);
const { id: photo } = await one<{ id: string }>(
  sql`select file_id as id from media_posts where visibility = 'public' limit 1`,
);
const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
  env: { ...env, NODE_ENV: "production" },
  stdio: "ignore",
  detached: true,
});
for (let i = 0; i < 60; i++) {
  if (
    await fetch(`${URL_}/api/saglik`).then(
      (r) => r.ok,
      () => false,
    )
  )
    break;
  await new Promise((r) => setTimeout(r, 500));
}
const cookie = `__Host-oturum=${token}`,
  base = `/panel/etkinlikler/${eventId}`;
const cases: [string, string, boolean][] = [
  ["Ana sayfa", "/", false],
  ["Etkinlik sayfası (arşiv)", "/etkinlik/baun-game-jam-2025", false],
  ["Oyun galerisi, arama", "/oyunlar?q=a", false],
  ["Fotoğraf (küçük sürüm)", `/dosya/${photo}?k=1`, false],
  ["Organizatör paneli", "/panel", true],
  ["2.024 başvuruda liste", `${base}/basvurular`, true],
  ["2.024 başvuruda fakülte raporu", `${base}/raporlar?tur=fakulte`, true],
];
const results = [];
for (const [name, path, auth] of cases) {
  const headers: Record<string, string> = auth ? { cookie } : {},
    times: number[] = [];
  let errors = 0,
    bytes = 0;
  for (let i = 0; i < 5; i++) await fetch(URL_ + path, { headers }).then((r) => r.arrayBuffer());
  const start = performance.now(),
    end = start + SECONDS * 1000;
  await Promise.all(
    Array.from({ length: USERS }, async () => {
      while (performance.now() < end) {
        const t = performance.now(),
          r = await fetch(URL_ + path, { headers, redirect: "manual" });
        bytes = (await r.arrayBuffer()).byteLength;
        times.push(performance.now() - t);
        if (r.status !== 200) errors++;
      }
    }),
  );
  times.sort((a, b) => a - b);
  const p = (q: number) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * q))]!);
  results.push({
    name,
    istek: times.length,
    saniyede: Math.round(times.length / ((performance.now() - start) / 1000)),
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    hata: errors,
    kb: Math.round(bytes / 1024),
  });
}
process.kill(-server.pid!);
writeFileSync(
  "docs/performans-sonuc.json",
  JSON.stringify(
    {
      tarih: new Date().toISOString().slice(0, 10),
      kullanici: USERS,
      saniye: SECONDS,
      makine: `${os.cpus().length} çekirdek, ${Math.round(os.totalmem() / 2 ** 30)} GB`,
      node: process.version,
      results,
    },
    null,
    2,
  ),
);
console.table(results);
await db().$client.end();

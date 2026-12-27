import { db } from "@/server/db";
import { JOBS, runJob } from "@/server/jobs";

/** Web sunucusundan ayrı süreç: yavaş işler istekleri bekletmez. Vercel'de aynı işleri src/server/kick.ts başlatır. */
const once = process.argv.includes("--once"),
  next = new Map<string, number>();
let running = true;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    running = false;
  });
console.log("Arka plan işçisi başladı.");
do {
  for (const [name, seconds, job] of JOBS) {
    if (!running || (next.get(name) ?? 0) > Date.now()) continue;
    next.set(name, Date.now() + seconds * 1000);
    await runJob(name, job);
  }
  if (running && !once) await new Promise((r) => setTimeout(r, 1000));
} while (running && !once);
await db().$client.end();

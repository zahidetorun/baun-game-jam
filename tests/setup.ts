import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";

/** Testler gerçek PostgreSQL üzerinde, ayrı bir veritabanında çalışır. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_test";
  if (!new URL(url).pathname.endsWith("_test"))
    throw new Error("Test veritabanının adı _test ile bitmeli; testler bütün veriyi siler.");
  process.env.DATABASE_URL = url;
  process.env.STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "jam-test-"));
  const db = drizzle(url);
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.$client.end();
}

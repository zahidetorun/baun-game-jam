import { rmSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/server/db";

if (!new URL(process.env.DATABASE_URL ?? "").pathname.endsWith("_test"))
  throw new Error("Yalnızca _test ile biten veritabanı sıfırlanır.");
await db().execute(sql`drop schema if exists public cascade`);
await db().execute(sql`drop schema if exists drizzle cascade`);
await db().execute(sql`create schema public`);
await db().$client.end();
if (process.env.BLOB_TAKLIT_DIR) rmSync(process.env.BLOB_TAKLIT_DIR, { recursive: true, force: true });

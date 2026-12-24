import { sql } from "drizzle-orm";
import { db } from "@/server/db";

// Bütün veriyi siler; yalnızca kendi bilgisayarındaki geliştirme veritabanında çalışır.
const { hostname } = new URL(process.env.DATABASE_URL ?? "");
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1"].includes(hostname))
  throw new Error("db:reset yalnızca yerel veritabanında çalışır.");
await db().execute(sql`drop schema if exists public cascade`);
await db().execute(sql`drop schema if exists drizzle cascade`);
await db().execute(sql`create schema public`);
await db().$client.end();
console.log("Yerel veritabanı boşaltıldı.");

import { attachDatabasePool } from "@vercel/functions";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { PgPreparedQuery } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { env, onVercel } from "@/server/env";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema> & { $client: Pool };
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
/** Servisler hem bağlantı havuzuyla hem de açık bir transaction ile çağrılabilir. */
export type Executor = Database | Tx;

/**
 * Drizzle, başarısız sorgunun hatasına parametre değerlerini de (e-posta, telefon, özet) yazar; Next.js sayfa
 * hatalarını olduğu gibi günlüğe basar. Değerler, hata daha oluştuğu yerdeyken silinir.
 */
export function hideQueryValues(error: unknown) {
  if (!(error instanceof DrizzleQueryError)) return error;
  const safe = new DrizzleQueryError(error.query, [], error.cause);
  const cause = error.cause as { detail?: string; where?: string } | undefined;
  if (cause) cause.detail = cause.where = undefined;
  return safe;
}
type Runner = { queryWithCache(...args: unknown[]): Promise<unknown> };
const prepared = PgPreparedQuery.prototype as unknown as Runner & { __hidesValues?: true };
if (!prepared.__hidesValues) {
  const run = prepared.queryWithCache;
  prepared.queryWithCache = function (...args) {
    return run.apply(this, args).catch((error: unknown) => {
      throw hideQueryValues(error);
    });
  };
  prepared.__hidesValues = true;
}

const holder = globalThis as unknown as { __db?: Database };

export function db(): Database {
  if (holder.__db) return holder.__db;
  const pool = new Pool({ connectionString: env().DATABASE_URL, max: 10 });
  // Vercel işlevi uyutmadan önce boştaki bağlantılar kapanır; veritabanının bağlantı sınırı dolmaz.
  if (onVercel) attachDatabasePool(pool);
  return (holder.__db = drizzle(pool, { schema, casing: "snake_case" }));
}

/** PostgreSQL 23505: benzersizlik ihlali. */
export function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

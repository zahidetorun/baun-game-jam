import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema> & { $client: Pool };
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
/** Servisler hem bağlantı havuzuyla hem de açık bir transaction ile çağrılabilir. */
export type Executor = Database | Tx;

const holder = globalThis as unknown as { __db?: Database };

export function db(): Database {
  return (holder.__db ??= drizzle(new Pool({ connectionString: env().DATABASE_URL, max: 10 }), {
    schema,
    casing: "snake_case",
  }));
}

/** PostgreSQL 23505: benzersizlik ihlali. */
export function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

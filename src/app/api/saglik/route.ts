import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await db().execute(sql`select 1`);
    return Response.json({ durum: "calisiyor" });
  } catch {
    return Response.json({ durum: "veritabani-yok" }, { status: 503 });
  }
}

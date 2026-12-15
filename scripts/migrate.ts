import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/server/db";

await migrate(db(), { migrationsFolder: "./drizzle" });
console.log("Migrasyonlar uygulandı.");
await db().$client.end();

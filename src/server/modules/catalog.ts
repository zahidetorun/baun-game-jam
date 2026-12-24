import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, isUniqueViolation } from "@/server/db";
import { departments, faculties } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";

const name = z.string().trim().min(3, "Adı yazın.").max(120);

async function grouped(onlyActive: boolean) {
  const rows = await db()
    .select({
      facultyId: faculties.id,
      faculty: faculties.name,
      facultyActive: faculties.isActive,
      id: departments.id,
      name: departments.name,
      isActive: departments.isActive,
    })
    .from(faculties)
    .leftJoin(departments, eq(departments.facultyId, faculties.id))
    .where(onlyActive ? and(eq(faculties.isActive, true), eq(departments.isActive, true)) : undefined)
    .orderBy(asc(faculties.name), asc(departments.name));
  const map = new Map<
    string,
    { id: string; name: string; isActive: boolean; departments: { id: string; name: string; isActive: boolean }[] }
  >();
  for (const r of rows) {
    const f = map.get(r.facultyId) ?? { id: r.facultyId, name: r.faculty, isActive: r.facultyActive, departments: [] };
    if (r.id) f.departments.push({ id: r.id, name: r.name!, isActive: r.isActive! });
    map.set(r.facultyId, f);
  }
  return [...map.values()];
}
export const listActiveDepartments = () => grouped(true);
export async function listCatalog(actor: Actor | null) {
  authorize(actor, "catalog.manage");
  return grouped(false);
}

export async function addFaculty(actor: Actor | null, input: unknown) {
  authorize(actor, "catalog.manage");
  const data = z.object({ name }).parse(input);
  const [row] = await db().insert(faculties).values(data).onConflictDoNothing().returning();
  if (!row) throw new AppError("CONFLICT", "Bu birim zaten var.", { name: "Bu birim zaten var." });
  await audit(db(), { actorId: actor.id, action: "catalog.added", entityType: "faculty", entityId: row.id, data });
}
export async function addDepartment(actor: Actor | null, input: unknown) {
  authorize(actor, "catalog.manage");
  const data = z.object({ facultyId: z.uuid("Birim seçin."), name }).parse(input);
  try {
    const [row] = await db().insert(departments).values(data).returning();
    await audit(db(), {
      actorId: actor.id,
      action: "catalog.added",
      entityType: "department",
      entityId: row!.id,
      data,
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw new AppError("CONFLICT", "Bu bölüm zaten var.", { name: "Bu bölüm zaten var." });
    throw error;
  }
}
/** Bölüm silinmez, kapatılır: geçmiş başvurular bölüm adını korur. */
export async function setDepartmentActive(actor: Actor | null, id: string, isActive: boolean) {
  authorize(actor, "catalog.manage");
  const [row] = await db().update(departments).set({ isActive }).where(eq(departments.id, id)).returning();
  if (!row) throw new AppError("NOT_FOUND", "Bölüm bulunamadı.");
  await audit(db(), {
    actorId: actor.id,
    action: "catalog.changed",
    entityType: "department",
    entityId: id,
    data: { isActive },
  });
}

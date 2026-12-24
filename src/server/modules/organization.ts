import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { parseLocal } from "@/lib/dates";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, isUniqueViolation, type Executor } from "@/server/db";
import {
  budgetItems,
  equipment,
  meals,
  orgTasks,
  roleAssignments,
  sponsors,
  teams,
  users,
  workspaces,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { writableEvent } from "./trainings";

const text = (message: string, max = 120) => z.string().trim().min(2, message).max(max),
  note = z.string().trim().max(500).default("");
const lira = (min: number) =>
  z
    .string()
    .trim()
    .transform((v) => v || "0")
    .pipe(z.string().regex(/^\d{1,7}([.,]\d{1,2})?$/, "Tutarı 1250 veya 1250,50 biçiminde yazın."))
    .transform((v) => Math.round(Number(v.replace(",", ".")) * 100))
    .refine((v) => v >= min, "Tutarı yazın.");
const optionalId = z
  .literal("")
  .transform(() => null)
  .or(z.uuid());
const local = (suffix = "") =>
  z
    .string()
    .transform(
      (v, ctx) =>
        parseLocal(`${v}${suffix}`) ?? (ctx.addIssue({ code: "custom", message: "Geçerli bir tarih seçin." }), z.NEVER),
    );
const count = (message: string) => z.coerce.number(message).int().min(1, message).max(10_000);

/** Aynı kuralla çalışan beş kayıt türü: tek ekle/güncelle/sil yolu, ortak yetki ve arşiv denetimi. */
const KINDS = {
  budget: {
    table: budgetItems,
    schema: z.object({
      kind: z.enum(["income", "expense"]),
      category: text("Kategori seçin.", 40),
      title: text("Açıklamayı yazın."),
      amount: lira(1),
      happenedOn: local("T12:00"),
      note,
    }),
  },
  equipment: {
    table: equipment,
    schema: z
      .object({
        name: text("Ekipmanın adını yazın."),
        serial: text("Demirbaş veya seri numarasını yazın.", 60),
        status: z.enum(["available", "assigned", "broken"]),
        teamId: optionalId,
        note,
      })
      .refine((v) => (v.status === "assigned") === !!v.teamId, {
        path: ["teamId"],
        message: "Tahsis edilen ekipman için takım seçin; diğerlerinde boş bırakın.",
      }),
  },
  workspace: {
    table: workspaces,
    schema: z.object({
      name: text("Alanın adını yazın."),
      capacity: count("Kapasiteyi yazın."),
      teamId: optionalId,
      note,
    }),
  },
  meal: {
    table: meals,
    schema: z.object({
      title: text("Öğünü yazın."),
      servedAt: local(),
      headcount: count("Kişi sayısını yazın."),
      cost: lira(0),
      note,
    }),
  },
  task: {
    table: orgTasks,
    schema: z.object({
      title: text("Görevi yazın.", 200),
      assigneeId: optionalId,
      dueAt: z
        .literal("")
        .transform(() => null)
        .or(local()),
      status: z.enum(["todo", "doing", "done"]),
      note,
    }),
  },
} as const;
export type OrgKind = keyof typeof KINDS;
export const isOrgKind = (v: string): v is OrgKind => Object.hasOwn(KINDS, v);

export async function saveRecord(
  actor: Actor | null,
  eventId: string,
  kind: OrgKind,
  id: string | null,
  input: unknown,
) {
  authorize(actor, "budget.manage", eventId);
  const { table, schema } = KINDS[kind],
    data = schema.parse(input) as Record<string, unknown> & {
      teamId?: string | null;
      assigneeId?: string | null;
      category?: string;
      title?: string;
    };
  try {
    await db().transaction(async (tx) => {
      await writableEvent(tx, eventId);
      if (data.teamId && !(await tx.$count(teams, and(eq(teams.id, data.teamId), eq(teams.eventId, eventId)))))
        throw new AppError("INVALID", "Takım bu etkinliğe ait değil.");
      if (
        data.assigneeId &&
        !(await tx.$count(
          roleAssignments,
          and(
            eq(roleAssignments.userId, data.assigneeId),
            eq(roleAssignments.eventId, eventId),
            eq(roleAssignments.role, "organizer"),
          ),
        ))
      )
        throw new AppError("INVALID", "Görev yalnızca organizatöre verilebilir.");
      if (kind === "budget" && !(await loadEventSettings(tx, eventId)).budget.categories.includes(data.category!))
        throw new AppError("INVALID", "Kategori listede yok.", { category: "Listeden seçin." });
      const t = table as typeof orgTasks,
        [old] = id
          ? await tx
              .select()
              .from(t)
              .where(and(eq(t.id, id), eq(t.eventId, eventId)))
          : [];
      if (id && !old) throw new AppError("NOT_FOUND", "Kayıt bulunamadı.");
      const [row] = id
        ? await tx
            .update(t)
            .set(data as never)
            .where(eq(t.id, id))
            .returning()
        : await tx
            .insert(t)
            .values({ eventId, ...data } as never)
            .returning();
      if (kind === "task" && data.assigneeId && data.assigneeId !== actor.id && old?.assigneeId !== data.assigneeId)
        await notify(tx, [data.assigneeId], {
          eventId,
          href: `/panel/etkinlikler/${eventId}/organizasyon?bolum=gorev`,
          title: `Size görev verildi: ${data.title}`,
        });
      await audit(tx, {
        actorId: actor.id,
        action: id ? "org.updated" : "org.created",
        entityType: kind,
        entityId: row!.id,
        eventId,
        data: kind === "budget" ? { amount: data.amount } : {},
      });
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw new AppError(
        "CONFLICT",
        kind === "workspace"
          ? "Bu alan adı kullanılıyor veya takımın zaten bir alanı var."
          : "Bu demirbaş numarası zaten kayıtlı.",
      );
    throw error;
  }
}
export async function deleteRecordOf(actor: Actor | null, eventId: string, kind: OrgKind, id: string) {
  authorize(actor, "budget.manage", eventId);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const t = KINDS[kind].table as typeof orgTasks,
      [row] = await tx
        .delete(t)
        .where(and(eq(t.id, id), eq(t.eventId, eventId)))
        .returning();
    if (!row) throw new AppError("NOT_FOUND", "Kayıt bulunamadı.");
    await audit(tx, {
      actorId: actor.id,
      action: "org.deleted",
      entityType: kind,
      entityId: id,
      eventId,
      data: row as Record<string, unknown>,
    });
  });
}
export async function organizationBoard(actor: Actor | null, eventId: string) {
  authorize(actor, "budget.manage", eventId);
  const [budget, gear, rooms, food, tasks, list, people, settings, summary] = await Promise.all([
    db().select().from(budgetItems).where(eq(budgetItems.eventId, eventId)).orderBy(asc(budgetItems.happenedOn)),
    db().select().from(equipment).where(eq(equipment.eventId, eventId)).orderBy(asc(equipment.name)),
    db().select().from(workspaces).where(eq(workspaces.eventId, eventId)).orderBy(asc(workspaces.name)),
    db().select().from(meals).where(eq(meals.eventId, eventId)).orderBy(asc(meals.servedAt)),
    db()
      .select()
      .from(orgTasks)
      .where(eq(orgTasks.eventId, eventId))
      .orderBy(asc(orgTasks.status), sql`${orgTasks.dueAt} nulls last`),
    db()
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(eq(teams.eventId, eventId))
      .orderBy(asc(teams.name)),
    db()
      .select({ id: users.id, name: users.name })
      .from(roleAssignments)
      .innerJoin(users, eq(users.id, roleAssignments.userId))
      .where(and(eq(roleAssignments.eventId, eventId), inArray(roleAssignments.role, ["organizer"])))
      .orderBy(asc(users.name)),
    loadEventSettings(db(), eventId),
    budgetSummary(db(), eventId),
  ]);
  return {
    budget,
    equipment: gear,
    workspaces: rooms,
    meals: food,
    tasks,
    teams: list,
    organizers: people,
    categories: settings.budget.categories,
    summary,
  };
}
/** Gelir: sponsor nakdi + gelir kalemleri. Gider: kalemler + onaylı eğitmen hakedişleri + ikram. Ayni destek ayrı gösterilir. */
export async function budgetSummary(tx: Executor, eventId: string) {
  const {
    rows: [r],
  } = await tx.execute<Record<"sponsor" | "in_kind" | "income" | "expense" | "pay" | "meals", number>>(sql`
    select
      (
        select
          coalesce(sum(cash), 0)::float8
        from
          ${sponsors}
        where
          event_id = ${eventId}
      ) as sponsor,
      (
        select
          coalesce(sum(in_kind_value), 0)::float8
        from
          ${sponsors}
        where
          event_id = ${eventId}
      ) as in_kind,
      (
        select
          coalesce(sum(amount), 0)::float8
        from
          budget_items
        where
          event_id = ${eventId}
          and kind = 'income'
      ) as income,
      (
        select
          coalesce(sum(amount), 0)::float8
        from
          budget_items
        where
          event_id = ${eventId}
          and kind = 'expense'
      ) as expense,
      (
        select
          coalesce(sum(p.amount), 0)::float8
        from
          pay_entries p
          join trainings t on t.id = p.training_id
        where
          t.event_id = ${eventId}
          and p.status <> 'pending'
      ) as pay,
      (
        select
          coalesce(sum(cost), 0)::float8
        from
          meals
        where
          event_id = ${eventId}
      ) as meals
  `);
  const { rows: categories } = await tx.execute<{ category: string; amount: number }>(
    sql`
      select
        category,
        sum(amount)::float8 as amount
      from
        budget_items
      where
        event_id = ${eventId}
        and kind = 'expense'
      group by
        category
      order by
        amount desc
    `,
  );
  const totalIncome = r!.sponsor + r!.income,
    totalExpense = r!.expense + r!.pay + r!.meals;
  return {
    ...r!,
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    byCategory: [
      ...categories,
      ...(r!.pay ? [{ category: "Eğitmen ücretleri", amount: r!.pay }] : []),
      ...(r!.meals ? [{ category: "Yemek ve ikram", amount: r!.meals }] : []),
    ].sort((a, b) => b.amount - a.amount),
  };
}

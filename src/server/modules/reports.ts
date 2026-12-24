import { sql } from "drizzle-orm";
import { APPLICATION_STATUS, CATEGORY_LABELS } from "@/lib/application";
import { formatDateTime } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/roles";
import { authorize, isAdmin, type Actor } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { summarize } from "./attendance";
import { audit } from "./audit";
import { juryBoard, readResults } from "./jury";
import { organizationBoard } from "./organization";
import { listPay } from "./pay";
import { sameStudent } from "./privacy";
import { csvCell } from "./selection";
import { progress } from "./teams";

export type Report = {
  title: string;
  columns: string[];
  rows: (string | number | null)[][];
  chart?: { label: string; value: number; note?: string }[];
  chartTitle?: string;
};
const tl = (kurus: number) => kurus / 100,
  money = (kurus: number) => `${(kurus / 100).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} TL`;
const PAY = { pending: "Onay bekliyor", approved: "Ödeme bekliyor", paid: "Ödendi" };

async function grouped(eventId: string, title: string, head: string, column: ReturnType<typeof sql>): Promise<Report> {
  const { rows } = await db().execute<{
    label: string;
    total: number;
    accepted: number;
    rejected: number;
    waiting: number;
  }>(sql`
    select
      ${column} as label,
      count(*)::int as total,
      count(*) filter (
        where
          a.status in ('accepted', 'confirmed')
      )::int as accepted,
      count(*) filter (
        where
          a.status = 'rejected'
      )::int as rejected,
      count(*) filter (
        where
          a.status = 'waitlisted'
      )::int as waiting
    from
      applications a
      join departments d on d.id = a.department_id
      join faculties f on f.id = d.faculty_id
      join events e on e.id = a.event_id
    where
      a.event_id = ${eventId}
    group by
      1
    order by
      total desc,
      label
  `);
  return {
    title,
    columns: [head, "Başvuru", "Kabul", "Ret", "Yedek"],
    rows: rows.map((r) => [r.label, r.total, r.accepted, r.rejected, r.waiting]),
    chartTitle: "Başvuru sayısı",
    chart: rows.slice(0, 12).map((r) => ({ label: r.label, value: r.total })),
  };
}
type Make = (actor: Actor, eventId: string) => Promise<Report>;
export const REPORTS: Record<string, { label: string; make: Make }> = {
  durum: {
    label: "Başvuru ve kabul",
    make: async (_, id) => {
      const r = await grouped(id, "Başvuru ve kabul durumu", "Durum", sql`a.status::text`);
      const name = (s: string) => APPLICATION_STATUS[s as "submitted"] ?? s;
      return {
        ...r,
        columns: ["Durum", "Başvuru"],
        rows: r.rows.map((x) => [name(String(x[0])), x[1]!]),
        chart: r.chart!.map((c) => ({ ...c, label: name(c.label) })),
      };
    },
  },
  fakulte: { label: "Fakülte", make: (_, id) => grouped(id, "Fakültelere göre başvuru", "Fakülte", sql`f.name`) },
  bolum: { label: "Bölüm", make: (_, id) => grouped(id, "Bölümlere göre başvuru", "Bölüm", sql`d.name`) },
  sinif: {
    label: "Sınıf",
    make: (_, id) => grouped(id, "Sınıflara göre başvuru", "Sınıf", sql`a.class_year || '. sınıf'`),
  },
  kategori: {
    label: "Programcı / tasarımcı",
    make: async (_, id) => {
      const r = await grouped(id, "Kategorilere göre başvuru", "Kategori", sql`a.category::text`),
        name = (s: string) => CATEGORY_LABELS[s as "programmer"] ?? s;
      return {
        ...r,
        rows: r.rows.map((x) => [name(String(x[0])), ...x.slice(1)]),
        chart: r.chart!.map((c) => ({ ...c, label: name(c.label) })),
      };
    },
  },
  tekrar: {
    label: "Tekrar başvuru",
    make: (_, id) =>
      grouped(
        id,
        "Önceki yıllarda reddedilip yeniden başvuranlar",
        "Geçmiş",
        sql`
          case
            when exists (
              select
                1
              from
                applications p
                join events pe on pe.id = p.event_id
              where
                ${sameStudent()}
                and p.status = 'rejected'
                and pe.year < e.year
            ) then 'Yeniden başvuruyor'
            else 'İlk başvuru'
          end
        `,
      ),
  },
  devam: {
    label: "Devam",
    make: async (_, id) => {
      const s = await summarize(db(), id);
      return {
        title: "Devam raporu",
        columns: ["Katılımcı", "Devam (%)", "Katıldı", "Geç", "Mazeretli", "Mazeretsiz", "Koşul"],
        rows: s.rows.map((r) => [
          r.name,
          r.ratio === null ? null : Math.round(r.ratio * 10) / 10,
          r.present,
          r.late,
          r.excused,
          r.absent,
          r.ratio === null ? "" : r.ratio >= s.threshold ? "Sağlıyor" : "Altında",
        ]),
        chartTitle: "Katılımcı sayısı",
        chart: (
          [
            ["%90 ve üzeri", 90, 101],
            ["%70–89", 70, 90],
            ["%50–69", 50, 70],
            ["%50 altı", 0, 50],
          ] as const
        ).map(([label, a, b]) => ({
          label,
          value: s.rows.filter((r) => r.ratio !== null && r.ratio >= a && r.ratio < b).length,
        })),
      };
    },
  },
  egitim: {
    label: "Eğitim saatleri",
    make: async (_, id) => {
      const { rows } = await db().execute<{
        title: string;
        at: string;
        planned: number;
        actual: number | null;
        staff: string | null;
        present: number;
        rating: number | null;
      }>(
        sql`
          select
            t.title,
            to_char(t.starts_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as at,
            (
              extract(
                epoch
                from
                  t.ends_at - t.starts_at
              ) / 3600
            )::float8 as planned,
            (
              select
                max(p.actual_minutes)::float8 / 60
              from
                pay_entries p
              where
                p.training_id = t.id
                and p.status <> 'pending'
            ) as actual,
            (
              select
                string_agg(
                  u.name,
                  ', '
                  order by
                    s.role,
                    u.name
                )
              from
                training_staff s
                join users u on u.id = s.user_id
              where
                s.training_id = t.id
            ) as staff,
            (
              select
                count(*)::int
              from
                attendance a
              where
                a.training_id = t.id
                and a.status in ('present', 'late')
            ) as present,
            (
              select
                round(avg(rating), 1)::float8
              from
                training_feedback f
              where
                f.training_id = t.id
            ) as rating
          from
            trainings t
          where
            t.event_id = ${id}
            and t.cancelled_at is null
          order by
            t.starts_at
        `,
      );
      return {
        title: "Eğitim saatleri",
        columns: ["Eğitim", "Tarih", "Planlanan (saat)", "Onaylanan (saat)", "Eğitmenler", "Katılan", "Değerlendirme"],
        rows: rows.map((r) => [r.title, r.at, r.planned, r.actual, r.staff, r.present, r.rating]),
        chartTitle: "Planlanan saat",
        chart: rows.map((r) => ({ label: r.title, value: r.planned })),
      };
    },
  },
  hakedis: {
    label: "Hakediş",
    make: async (a, id) => {
      const p = await listPay(a, id);
      return {
        title: "Eğitmen hakedişleri",
        columns: [
          "Kişi",
          "Görev",
          "Eğitim",
          "Planlanan (dk)",
          "Gerçekleşen (dk)",
          "Saatlik (TL)",
          "Tutar (TL)",
          "Durum",
          "Ödeme tarihi",
          "Açıklama",
        ],
        rows: p.entries.map((e) => [
          e.name,
          ROLE_LABELS[e.role],
          e.training,
          e.plannedMinutes,
          e.actualMinutes,
          e.hourly === null ? null : tl(e.hourly),
          e.amount === null ? null : tl(e.amount),
          PAY[e.status],
          e.paidAt ? formatDateTime(e.paidAt).slice(0, -6) : "",
          e.payNote,
        ]),
        chartTitle: "Onaylı hakediş",
        chart: p.people.map((x) => ({ label: x.name, value: x.amount, note: money(x.amount) })),
      };
    },
  },
  teslim: {
    label: "Takım teslimleri",
    make: async (a, id) => {
      const r = await progress(a, id);
      return {
        title: "Takım teslimleri",
        columns: ["Takım", "Üye", "Biten görev", "Görev", "Günlük", "Oyun", "Sürüm", "Kesinleşti"],
        rows: r.map((t) => [
          t.name,
          t.members,
          t.done,
          t.tasks,
          t.logs,
          t.game ?? "",
          t.versions,
          t.finalized ? "Evet" : "Hayır",
        ]),
      };
    },
  },
  juri: {
    label: "Jüri ilerlemesi",
    make: async (a, id) => {
      const b = await juryBoard(a, id),
        n = (j: string) => b.reviews.filter((r) => r.juryId === j && r.submittedAt).length;
      return {
        title: "Jüri ilerlemesi",
        columns: ["Jüri üyesi", "Onaylanan", "Taslak", "Toplam oyun"],
        rows: b.jury.map((j) => [
          j.name,
          n(j.id),
          b.reviews.filter((r) => r.juryId === j.id && !r.submittedAt).length,
          b.games.length,
        ]),
        chartTitle: "Onaylanan değerlendirme",
        chart: b.jury.map((j) => ({ label: j.name, value: n(j.id), note: `${n(j.id)}/${b.games.length}` })),
      };
    },
  },
  sonuc: {
    label: "Sonuçlar",
    make: async (_, id) => {
      const r = await readResults(db(), id, true);
      return {
        title: "Yarışma sonuçları",
        columns: ["Sıra", "Oyun", "Takım", "Puan", "Halk oyu", "Ödüller"],
        rows: (r?.ranking ?? []).map((g) => [
          g.rank,
          g.title,
          g.team,
          Math.round(g.score * 100) / 100,
          g.votes,
          r!.awards
            .filter((x) => x.gameId === g.gameId)
            .map((x) => x.name)
            .join(", "),
        ]),
        chartTitle: "Jüri puanı",
        chart: (r?.ranking ?? []).map((g) => ({ label: g.title, value: Math.round(g.score * 10) / 10 })),
      };
    },
  },
  butce: {
    label: "Bütçe",
    make: async (a, id) => {
      const { summary: s, budget } = await organizationBoard(a, id);
      return {
        title: "Etkinlik maliyet raporu",
        columns: ["Tür", "Kategori", "Açıklama", "Tutar (TL)"],
        rows: [
          ...(s.sponsor ? [["Gelir", "Sponsor", "Nakdi sponsor desteği", tl(s.sponsor)]] : []),
          ...budget.map((b) => [b.kind === "income" ? "Gelir" : "Gider", b.category, b.title, tl(b.amount)]),
          ...(s.pay ? [["Gider", "Eğitmen ücretleri", "Onaylı hakedişler", tl(s.pay)]] : []),
          ...(s.meals ? [["Gider", "Yemek ve ikram", "Planlanan öğünler", tl(s.meals)]] : []),
          ["", "", "Toplam gelir", tl(s.totalIncome)],
          ["", "", "Toplam gider", tl(s.totalExpense)],
          ["", "", "Fark", tl(s.balance)],
          ["", "", "Ayni destek (toplama girmez)", tl(s.in_kind)],
        ],
        chartTitle: "Gider dağılımı",
        chart: s.byCategory.map((c) => ({ label: c.category, value: c.amount, note: money(c.amount) })),
      };
    },
  },
};
export async function makeReport(actor: Actor | null, eventId: string, type: string): Promise<Report> {
  authorize(actor, "report.view", eventId);
  if (!Object.hasOwn(REPORTS, type)) throw new AppError("NOT_FOUND", "Rapor bulunamadı.");
  return REPORTS[type]!.make(actor, eventId);
}
export const toCsv = (r: Report) => "﻿" + [r.columns, ...r.rows].map((l) => l.map(csvCell).join(";")).join("\r\n");
export const logExport = (actor: Actor, eventId: string | null, type: string, format: string) =>
  audit(db(), {
    actorId: actor.id,
    action: "report.exported",
    entityType: "report",
    entityId: type,
    eventId: eventId ?? undefined,
    data: { format },
  });

/** Yıllar arası karşılaştırma: yönetici hepsini, organizatör yalnızca kendi etkinliklerini görür. */
export async function compareEvents(actor: Actor | null) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Giriş yapın.");
  const own = actor.roles.filter((r) => r.role === "organizer" && r.eventId).map((r) => r.eventId!);
  if (!isAdmin(actor) && !own.length) throw new AppError("FORBIDDEN", "Bu sayfayı görme yetkiniz yok.");
  const { rows } = await db().execute<{
    id: string;
    name: string;
    year: number;
    applications: number;
    accepted: number;
    returning: number;
    participants: number;
    hours: number;
    teams: number;
    games: number;
    votes: number;
    expense: number;
  }>(sql`
    select
      e.id,
      e.name,
      e.year,
      (
        select
          count(*)::int
        from
          applications a
        where
          a.event_id = e.id
      ) as applications,
      (
        select
          count(*)::int
        from
          applications a
        where
          a.event_id = e.id
          and a.status in ('accepted', 'confirmed', 'withdrawn')
      ) as accepted,
      (
        select
          count(*)::int
        from
          applications a
        where
          a.event_id = e.id
          and exists (
            select
              1
            from
              applications p
              join events pe on pe.id = p.event_id
            where
              ${sameStudent()}
              and p.status = 'rejected'
              and pe.year < e.year
          )
      ) as
    returning
    ,
      (
        select
          count(*)::int
        from
          role_assignments r
        where
          r.event_id = e.id
          and r.role = 'participant'
      ) as participants,
      (
        select
          coalesce(
            sum(
              extract(
                epoch
                from
                  t.ends_at - t.starts_at
              ) / 3600
            ),
            0
          )::float8
        from
          trainings t
        where
          t.event_id = e.id
          and t.cancelled_at is null
      ) as hours,
      (
        select
          count(*)::int
        from
          teams t
        where
          t.event_id = e.id
      ) as teams,
      (
        select
          count(*)::int
        from
          games g
        where
          g.event_id = e.id
          and g.final_version_id is not null
      ) as games,
      (
        select
          count(*)::int
        from
          votes v
        where
          v.event_id = e.id
      ) as votes,
      (
        (
          select
            coalesce(sum(amount), 0)
          from
            budget_items b
          where
            b.event_id = e.id
            and b.kind = 'expense'
        ) + (
          select
            coalesce(sum(p.amount), 0)
          from
            pay_entries p
            join trainings t on t.id = p.training_id
          where
            t.event_id = e.id
            and p.status <> 'pending'
        ) + (
          select
            coalesce(sum(cost), 0)
          from
            meals m
          where
            m.event_id = e.id
        )
      )::float8 as expense
    from
      events e
    where
      e.status <> 'draft' ${isAdmin(actor) ? sql`` : sql`and e.id in ${own}`}
    order by
      e.year desc,
      e.name
  `);
  return rows;
}

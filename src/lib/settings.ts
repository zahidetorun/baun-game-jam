import { z } from "zod";

const int = (min: number, max: number, fallback: number) =>
  z.coerce
    .number("Sayı yazın.")
    .int("Tam sayı yazın.")
    .min(min, `En az ${min}.`)
    .max(max, `En fazla ${max}.`)
    .default(fallback);
const moment = z.iso.datetime("Geçerli bir tarih seçin.").nullable().default(null);

export const CREATIVE_TYPES = { word: "Kavram (kısa metin)", color: "Renk", sentence: "Cümle" } as const;
export const DEFAULT_CREATIVE = [
  { id: "kavram1", label: "1. kavram", type: "word" as const },
  { id: "kavram2", label: "2. kavram", type: "word" as const },
  { id: "renk1", label: "1. renk", type: "color" as const },
  { id: "renk2", label: "2. renk", type: "color" as const },
  { id: "cumle", label: "Bir cümle", type: "sentence" as const },
];

/** Etkinlik kuralları. Her bölümün varsayılanı vardır; panelden değiştirilir, kodda sabit kalmaz. */
export const settingsSchema = z.object({
  attendance: z
    .object({
      threshold: int(0, 100, 70),
      lateAfterMinutes: int(0, 240, 15),
      latePercent: int(0, 100, 50),
      excused: z.enum(["exclude", "count", "absent"]).default("exclude"),
      qrMinutes: int(1, 120, 10),
    })
    .prefault({}),
  creative: z
    .object({
      deadline: moment,
      items: z
        .array(
          z.object({
            id: z.string().min(1).max(40),
            label: z.string().trim().min(2, "Adı yazın.").max(80),
            type: z.enum(["word", "color", "sentence"]),
          }),
        )
        .min(1, "En az bir girdi tanımlayın.")
        .max(10)
        .default(DEFAULT_CREATIVE),
    })
    .prefault({}),
  teams: z
    .object({
      teamCount: int(1, 200, 8),
      programmersPerTeam: int(0, 20, 2),
      designersPerTeam: int(0, 20, 1),
      extras: z.enum(["reject", "distribute"]).default("reject"),
      balance: z.enum(["class", "score", "none"]).default("class"),
    })
    .prefault({}),
  voting: z
    .object({
      enabled: z.boolean().default(true),
      start: moment,
      end: moment,
      emailDomains: z
        .array(z.string().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, "Alan adını örneğin balikesir.edu.tr biçiminde yazın."))
        .max(10)
        .default([]),
    })
    .prefault({}),
  jury: z
    .object({ minReviews: int(1, 20, 1), tieBreak: z.enum(["criteria", "votes", "shared"]).default("criteria") })
    .prefault({}),
  certificates: z
    .object({ requireAttendance: z.boolean().default(true), requireGame: z.boolean().default(false) })
    .prefault({}),
  media: z.object({ premoderation: z.boolean().default(false), allowPublic: z.boolean().default(true) }).prefault({}),
  reminders: z
    .object({
      applicationHours: int(0, 336, 24),
      confirmHours: int(0, 336, 24),
      trainingHours: int(0, 336, 24),
      submissionHours: int(0, 336, 6),
      juryHours: int(0, 336, 24),
    })
    .prefault({}),
  budget: z
    .object({
      categories: z
        .array(z.string().trim().min(2, "Kategori adını yazın.").max(40))
        .min(1, "En az bir kategori yazın.")
        .max(30)
        .default(["Ulaşım", "Ödül", "Ekipman", "Tanıtım", "Kırtasiye", "Diğer"]),
    })
    .prefault({}),
  archive: z.object({ showParticipants: z.boolean().default(true) }).prefault({}),
});
export type EventSettings = z.infer<typeof settingsSchema>;
export type SettingsSection = keyof EventSettings;

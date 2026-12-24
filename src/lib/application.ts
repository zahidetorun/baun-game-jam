import { z } from "zod";

export const CATEGORY_LABELS = { programmer: "Programcı", designer: "Tasarımcı" } as const;
export type Category = keyof typeof CATEGORY_LABELS;
export const CHECK_LABELS = { pending: "Kontrol bekliyor", verified: "Doğrulandı", rejected: "Doğrulanamadı" } as const;
export const APPLICATION_STATUS = {
  submitted: "Değerlendiriliyor",
  accepted: "Kabul edildi, onay bekleniyor",
  confirmed: "Katılımı onayladı",
  declined: "Daveti reddetti",
  expired: "Onay süresi doldu",
  waitlisted: "Yedek listede",
  rejected: "Kabul edilmedi",
  withdrawn: "Etkinlikten ayrıldı",
} as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUS;

export const OPTIONAL_FIELDS = {
  githubUrl: "GitHub profili",
  portfolioUrl: "Portfolyo bağlantısı",
  experience: "Oyun geliştirme deneyimi",
  tools: "Bilinen teknoloji ve araçlar",
  motivation: "Katılım motivasyonu",
} as const;
export type OptionalField = keyof typeof OPTIONAL_FIELDS;
export const FIELD_MODES = { hidden: "Gösterme", optional: "İsteğe bağlı", required: "Zorunlu" } as const;

const mode = z.enum(["hidden", "optional", "required"]);
const bonus = z.coerce.number("Sayı yazın.").min(0, "Negatif olamaz.").max(50, "En fazla 50.");

export const configSchema = z.object({
  emailDomains: z
    .array(z.string().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, "Alan adlarını ogr.balikesir.edu.tr biçiminde yazın."))
    .min(1, "En az bir alan adı yazın.")
    .max(5),
  /** BAÜN öğrenci e-postası öğrenci numarasıyla başlar; açıkken numara e-postadan alınır. */
  studentNoFromEmail: z.boolean(),
  fields: z.object({ githubUrl: mode, portfolioUrl: mode, experience: mode, tools: mode, motivation: mode }),
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        label: z.string().trim().min(3, "Soruyu yazın.").max(200),
        long: z.boolean(),
        required: z.boolean(),
      }),
    )
    .max(6),
  priorityYears: z.array(z.number().int().min(1).max(6)),
  priorityBonus: bonus,
  reapplicantBonus: bonus,
  minReviews: z.coerce.number("Sayı yazın.").int().min(1, "En az 1.").max(10),
  confirmHours: z.coerce.number("Sayı yazın.").int().min(1, "En az 1 saat.").max(336, "En fazla 14 gün."),
  autoInvite: z.boolean(),
  transcriptRetentionDays: z.coerce.number("Sayı yazın.").int().min(1).max(730, "En fazla 2 yıl."),
  personalDataRetentionDays: z.coerce
    .number("Sayı yazın.")
    .int()
    .min(30, "En az 30 gün.")
    .max(3650, "En fazla 10 yıl."),
});
export type ApplicationConfig = z.infer<typeof configSchema>;

export const DEFAULT_CONFIG: ApplicationConfig = {
  emailDomains: ["ogr.balikesir.edu.tr"],
  studentNoFromEmail: true,
  fields: {
    githubUrl: "optional",
    portfolioUrl: "optional",
    experience: "optional",
    tools: "optional",
    motivation: "optional",
  },
  questions: [],
  priorityYears: [2, 3],
  priorityBonus: 10,
  reapplicantBonus: 5,
  minReviews: 1,
  confirmHours: 72,
  autoInvite: true,
  transcriptRetentionDays: 180,
  personalDataRetentionDays: 730,
};
export const DEFAULT_CRITERIA = [
  { name: "Teknik yeterlilik", maxScore: 10, weight: 40 },
  { name: "Portfolyo ve projeler", maxScore: 10, weight: 35 },
  { name: "Motivasyon", maxScore: 10, weight: 25 },
];

export type GithubSummary = {
  name: string | null;
  publicRepos: number;
  followers: number;
  createdAt: string;
  repos: { name: string; language: string | null; stars: number; url: string }[];
};

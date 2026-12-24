export const ROLES = ["admin", "organizer", "instructor", "assistant", "jury", "participant", "applicant"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Sistem yöneticisi",
  organizer: "Organizatör",
  instructor: "Eğitmen",
  assistant: "Yardımcı eğitmen",
  jury: "Jüri",
  participant: "Katılımcı",
  applicant: "Başvuru sahibi",
};
/** Elle atanabilen ekip rolleri. Katılımcı ve başvuru sahibi, başvuru sürecinin sonucudur. */
export const STAFF_ROLES = ["organizer", "instructor", "assistant", "jury"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STATUS_LABELS = { draft: "Taslak", published: "Yayında", archived: "Arşiv" } as const;

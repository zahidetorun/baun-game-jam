import { pgEnum, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid().primaryKey().defaultRandom();
export const at = () => timestamp({ withTimezone: true });
export const createdAt = () => at().notNull().defaultNow();

// "Ziyaretçi" bir kayıt değildir: oturumu olmayan herkes ziyaretçidir.
export const roleEnum = pgEnum("role", [
  "admin",
  "organizer",
  "instructor",
  "assistant",
  "jury",
  "participant",
  "applicant",
]);
export const categoryEnum = pgEnum("application_category", ["programmer", "designer"]);

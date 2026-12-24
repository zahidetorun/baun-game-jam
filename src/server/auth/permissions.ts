import type { Role } from "@/lib/roles";
import { AppError } from "@/server/errors";

export type Actor = {
  id: string;
  email: string;
  name: string;
  mustChangePassword: boolean;
  sessionId: string;
  roles: { role: Role; eventId: string | null }[];
};

/**
 * Yetki matrisinin tek kaynağı. Yönetici hepsine sahiptir; buradaki roller
 * yalnızca atandıkları etkinlikte geçerlidir.
 */
const MATRIX = {
  "user.manage": [],
  "audit.view": [],
  "email.manage": [],
  "event.create": [],
  "event.assignOrganizer": [],
  "event.viewDraft": ["organizer", "instructor", "assistant", "jury"],
  "event.update": ["organizer"],
  "event.publish": ["organizer"],
  "event.assignStaff": ["organizer"],
  "event.member": ["organizer", "instructor", "assistant", "jury", "participant"],
  "training.manage": ["organizer"],
  "pay.manage": ["organizer"],
  "attendance.manage": ["organizer"],
  "creative.track": ["organizer"],
  "team.manage": ["organizer"],
  "jam.manage": ["organizer"],
  "jam.monitor": ["organizer", "instructor", "assistant", "jury"],
  "support.answer": ["organizer", "instructor", "assistant"],
  "game.moderate": ["organizer"],
  "jury.manage": ["organizer"],
  "jury.review": ["jury"],
  "announcement.manage": ["organizer"],
  "media.moderate": ["organizer"],
  "certificate.manage": ["organizer"],
  "budget.manage": ["organizer"],
  "report.view": ["organizer"],
  "catalog.manage": [],
  "application.configure": ["organizer"],
  "application.review": ["organizer"],
  "application.decide": ["organizer"],
  "application.export": ["organizer"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof MATRIX;

export const isAdmin = (actor: Actor) => actor.roles.some((r) => r.role === "admin");

export function can(actor: Actor | null, permission: Permission, eventId?: string): boolean {
  if (!actor || actor.mustChangePassword) return false;
  if (isAdmin(actor)) return true;
  const allowed: readonly Role[] = MATRIX[permission];
  return eventId !== undefined && actor.roles.some((r) => r.eventId === eventId && allowed.includes(r.role));
}

export function authorize(actor: Actor | null, permission: Permission, eventId?: string): asserts actor is Actor {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Devam etmek için giriş yapın.");
  if (!can(actor, permission, eventId)) throw new AppError("FORBIDDEN", "Bu işlem için yetkiniz yok.");
}

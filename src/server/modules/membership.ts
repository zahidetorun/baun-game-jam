import type { Actor } from "@/server/auth/permissions";

/** Takımlar 4. aşamada eklenir. */
export const isTeamMember = async (_actor: Actor, _teamId: string) => false;

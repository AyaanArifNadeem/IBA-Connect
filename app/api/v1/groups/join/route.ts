import { ok, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireMember } from "@/lib/auth/session";
import { joinSchema, joinWithInvite } from "@/lib/services/groups";

/** POST /api/v1/groups/join: join a group with an invite link (FR5.2, US5.3). */
export const POST = route(async (request) => {
  const member = await requireMember();
  const { token } = await parseJson(request, joinSchema);
  return ok(await joinWithInvite(member.id, token));
});

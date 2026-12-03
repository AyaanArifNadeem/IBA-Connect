import { created, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireMember } from "@/lib/auth/session";
import { createGroup, createGroupSchema } from "@/lib/services/groups";

/** POST /api/v1/groups: create a study or project group (FR5.1, US5.1). */
export const POST = route(async (request) => {
  const member = await requireMember();
  const input = await parseJson(request, createGroupSchema);
  return created(await createGroup(member.id, input));
});

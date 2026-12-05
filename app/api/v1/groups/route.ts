import { created, ok, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireMember } from "@/lib/auth/session";
import { createGroup, createGroupSchema, listMyGroups } from "@/lib/services/groups";

/** GET /api/v1/groups: the groups you belong to (FR5.1, US5.1). Other groups are never listed (US5.4). */
export const GET = route(async () => {
  const member = await requireMember();
  return ok(await listMyGroups(member.id));
});

/** POST /api/v1/groups: create a study or project group (FR5.1, US5.1). */
export const POST = route(async (request) => {
  const member = await requireMember();
  const input = await parseJson(request, createGroupSchema);
  return created(await createGroup(member.id, input));
});

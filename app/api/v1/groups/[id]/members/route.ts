import { created, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireGroupAdmin } from "@/lib/auth/groups";
import { addMemberDirectly, addMemberSchema } from "@/lib/services/groups";

/** POST /api/v1/groups/{id}/members: the admin adds a verified member directly (FR5.2, US5.2). */
export const POST = route<RouteContext<"/api/v1/groups/[id]/members">>(async (request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupAdmin(id);
  const { userId } = await parseJson(request, addMemberSchema);
  await addMemberDirectly(group.id, member.id, userId);
  return created({ userId });
});

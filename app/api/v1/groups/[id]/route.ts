import { ok, route } from "@/lib/api/handler";
import { requireGroupMember } from "@/lib/auth/groups";
import { listGroupMembers } from "@/lib/services/groups";

/** GET /api/v1/groups/{id}: a group and its members; members only (FR5.3, US5.4). */
export const GET = route<RouteContext<"/api/v1/groups/[id]">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { group, role } = await requireGroupMember(id);
  return ok({ ...group, createdAt: group.createdAt.toISOString(), role, members: await listGroupMembers(group.id) });
});

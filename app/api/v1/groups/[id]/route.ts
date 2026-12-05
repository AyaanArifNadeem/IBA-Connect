import { noContent, ok, route } from "@/lib/api/handler";
import { requireGroupAdmin, requireGroupMember } from "@/lib/auth/groups";
import { deleteGroup, inviteStatus, listGroupMembers } from "@/lib/services/groups";

/** GET /api/v1/groups/{id}: a group and its members; members only (FR5.3, US5.4). */
export const GET = route<RouteContext<"/api/v1/groups/[id]">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { group, role } = await requireGroupMember(id);
  const isAdmin = role === "ADMIN";
  const [members, invite] = await Promise.all([listGroupMembers(group.id), isAdmin ? inviteStatus(group.id) : null]);
  return ok({ ...group, createdAt: group.createdAt.toISOString(), role, members, ...(invite ? { invite } : {}) });
});

/** DELETE /api/v1/groups/{id}: the admin deletes the group (soft delete, FR5.5). */
export const DELETE = route<RouteContext<"/api/v1/groups/[id]">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { group } = await requireGroupAdmin(id);
  await deleteGroup(group.id);
  return noContent();
});

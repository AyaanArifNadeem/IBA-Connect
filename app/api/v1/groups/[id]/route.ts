import { ok, route } from "@/lib/api/handler";
import { requireGroupMember } from "@/lib/auth/groups";
import { inviteStatus, listGroupMembers } from "@/lib/services/groups";

/** GET /api/v1/groups/{id}: a group and its members; members only (FR5.3, US5.4). */
export const GET = route<RouteContext<"/api/v1/groups/[id]">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { group, role } = await requireGroupMember(id);
  const isAdmin = role === "ADMIN";
  const [members, invite] = await Promise.all([listGroupMembers(group.id), isAdmin ? inviteStatus(group.id) : null]);
  return ok({ ...group, createdAt: group.createdAt.toISOString(), role, members, ...(invite ? { invite } : {}) });
});

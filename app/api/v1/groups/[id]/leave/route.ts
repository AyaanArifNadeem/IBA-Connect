import { noContent, route } from "@/lib/api/handler";
import { requireGroupMember } from "@/lib/auth/groups";
import { leaveGroup } from "@/lib/services/groups";

/** POST /api/v1/groups/{id}/leave: leave a group (FR5.4). The admin must hand over the role first. */
export const POST = route<RouteContext<"/api/v1/groups/[id]/leave">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupMember(id);
  await leaveGroup(group.id, member.id);
  return noContent();
});

import { z } from "zod";
import { notFound } from "@/lib/api/errors";
import { noContent, route } from "@/lib/api/handler";
import { requireGroupAdmin } from "@/lib/auth/groups";
import { removeMember } from "@/lib/services/groups";

/** DELETE /api/v1/groups/{id}/members/{userId}: the admin removes a member (FR5.4). */
export const DELETE = route<RouteContext<"/api/v1/groups/[id]/members/[userId]">>(async (_request, ctx) => {
  const { id, userId } = await ctx.params;
  const { member, group } = await requireGroupAdmin(id);
  if (!z.uuid().safeParse(userId).success) throw notFound("This person is not in the group.");
  await removeMember(group.id, member.id, userId);
  return noContent();
});

import { noContent, route } from "@/lib/api/handler";
import { requireGroupMember } from "@/lib/auth/groups";
import { deleteFile } from "@/lib/services/group-files";

/** DELETE /api/v1/groups/{id}/files/{fileId}: the uploader or the group admin deletes a file (FR6.3, US6.4). */
export const DELETE = route<RouteContext<"/api/v1/groups/[id]/files/[fileId]">>(async (_request, ctx) => {
  const { id, fileId } = await ctx.params;
  const { member, group, role } = await requireGroupMember(id);
  await deleteFile(group.id, fileId, member.id, role === "ADMIN");
  return noContent();
});

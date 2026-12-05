import { ok, route } from "@/lib/api/handler";
import { requireGroupMember } from "@/lib/auth/groups";
import { downloadLink } from "@/lib/services/group-files";

/** GET /api/v1/groups/{id}/files/{fileId}/download: a signed link that works for one minute (FR6.2, US6.3). */
export const GET = route<RouteContext<"/api/v1/groups/[id]/files/[fileId]/download">>(async (_request, ctx) => {
  const { id, fileId } = await ctx.params;
  const { group } = await requireGroupMember(id);
  return ok(await downloadLink(group.id, fileId));
});

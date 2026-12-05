import { created, ok, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireGroupMember } from "@/lib/auth/groups";
import { listFiles, startUpload, startUploadSchema } from "@/lib/services/group-files";

/** GET /api/v1/groups/{id}/files: the group's files; members only (FR6.2, US6.3). */
export const GET = route<RouteContext<"/api/v1/groups/[id]/files">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { member, group, role } = await requireGroupMember(id);
  return ok(await listFiles(group.id, member.id, role === "ADMIN"));
});

/** POST /api/v1/groups/{id}/files: start an upload and get a one-time upload token (FR6.1, US6.1). */
export const POST = route<RouteContext<"/api/v1/groups/[id]/files">>(async (request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupMember(id);
  const input = await parseJson(request, startUploadSchema);
  return created(await startUpload(group.id, member.id, input));
});

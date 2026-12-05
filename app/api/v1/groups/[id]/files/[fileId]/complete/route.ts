import { z } from "zod";
import { notFound } from "@/lib/api/errors";
import { ok, route } from "@/lib/api/handler";
import { requireGroupMember } from "@/lib/auth/groups";
import { FILE_NOT_FOUND, completeUpload } from "@/lib/services/group-files";

/** POST /api/v1/groups/{id}/files/{fileId}/complete: check the uploaded file's real type and size (FR6.1). */
export const POST = route<RouteContext<"/api/v1/groups/[id]/files/[fileId]/complete">>(async (_request, ctx) => {
  const { id, fileId } = await ctx.params;
  const { member, group } = await requireGroupMember(id);
  if (!z.uuid().safeParse(fileId).success) throw notFound(FILE_NOT_FOUND);
  return ok(await completeUpload(group.id, member.id, fileId));
});

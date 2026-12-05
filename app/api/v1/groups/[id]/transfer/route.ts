import { noContent, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireGroupAdmin } from "@/lib/auth/groups";
import { transferAdmin, transferSchema } from "@/lib/services/groups";

/** POST /api/v1/groups/{id}/transfer: hand the admin role to another member (FR5.5). */
export const POST = route<RouteContext<"/api/v1/groups/[id]/transfer">>(async (request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupAdmin(id);
  const { userId } = await parseJson(request, transferSchema);
  await transferAdmin(group.id, member.id, userId);
  return noContent();
});

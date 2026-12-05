import { ok, route } from "@/lib/api/handler";
import { parseQuery } from "@/lib/api/validation";
import { requireGroupAdmin } from "@/lib/auth/groups";
import { candidateQuerySchema, searchAddableMembers } from "@/lib/services/groups";

/** GET /api/v1/groups/{id}/candidates?q=: members the admin can add by name (US5.2). */
export const GET = route<RouteContext<"/api/v1/groups/[id]/candidates">>(async (request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupAdmin(id);
  const { q } = parseQuery(request, candidateQuerySchema);
  return ok(await searchAddableMembers(group.id, member.id, q));
});

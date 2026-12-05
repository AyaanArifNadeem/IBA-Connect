import { created, noContent, route } from "@/lib/api/handler";
import { requireGroupAdmin } from "@/lib/auth/groups";
import { createInvite, revokeInvite } from "@/lib/services/groups";

/**
 * POST /api/v1/groups/{id}/invite: make an invite link, or a new one that replaces the old
 * link (FR5.2, FR5.4, US5.2). The admin can read the link again any time (GET /groups/{id}).
 */
export const POST = route<RouteContext<"/api/v1/groups/[id]/invite">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { group } = await requireGroupAdmin(id);
  const { url, expiresAt } = await createInvite(group.id);
  return created({ url, expiresAt });
});

/** DELETE /api/v1/groups/{id}/invite: turn the invite link off (FR5.4). */
export const DELETE = route<RouteContext<"/api/v1/groups/[id]/invite">>(async (_request, ctx) => {
  const { id } = await ctx.params;
  const { group } = await requireGroupAdmin(id);
  await revokeInvite(group.id);
  return noContent();
});

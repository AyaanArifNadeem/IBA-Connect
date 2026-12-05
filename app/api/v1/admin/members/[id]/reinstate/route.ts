import { z } from "zod";
import { notFound } from "@/lib/api/errors";
import { noContent, route } from "@/lib/api/handler";
import { requireAdmin } from "@/lib/auth/session";
import { reinstateMember } from "@/lib/services/reports";

/** POST /api/v1/admin/members/{id}/reinstate: let a suspended member back in (FR8.2, US8.2). Audited (FR8.4). */
export const POST = route<RouteContext<"/api/v1/admin/members/[id]/reinstate">>(async (_request, ctx) => {
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) throw notFound("This member could not be found.");
  await reinstateMember(admin.id, id);
  return noContent();
});

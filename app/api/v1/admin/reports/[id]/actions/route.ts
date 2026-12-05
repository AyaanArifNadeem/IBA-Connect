import { z } from "zod";
import { notFound } from "@/lib/api/errors";
import { noContent, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireAdmin } from "@/lib/auth/session";
import { applyReportAction, reportActionSchema } from "@/lib/services/reports";

/** POST /api/v1/admin/reports/{id}/actions: hide or remove, warn, suspend or dismiss (FR8.2, US8.3). Audited (FR8.4). */
export const POST = route<RouteContext<"/api/v1/admin/reports/[id]/actions">>(async (request, ctx) => {
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) throw notFound("This report could not be found.");
  await applyReportAction(admin.id, id, await parseJson(request, reportActionSchema));
  return noContent();
});

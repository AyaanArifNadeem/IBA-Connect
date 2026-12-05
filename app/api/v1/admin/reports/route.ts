import { ok, route } from "@/lib/api/handler";
import { parseQuery } from "@/lib/api/validation";
import { requireAdmin } from "@/lib/auth/session";
import { listReports, reportQuerySchema } from "@/lib/services/reports";

/** GET /api/v1/admin/reports: the report queue, open or handled (FR8.2, US8.2). */
export const GET = route(async (request) => {
  await requireAdmin();
  return ok(await listReports(parseQuery(request, reportQuerySchema)));
});

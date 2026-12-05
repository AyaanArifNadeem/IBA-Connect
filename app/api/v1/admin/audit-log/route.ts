import { ok, route } from "@/lib/api/handler";
import { parseQuery } from "@/lib/api/validation";
import { requireAdmin } from "@/lib/auth/session";
import { auditQuerySchema, listAuditLog } from "@/lib/services/reports";

/** GET /api/v1/admin/audit-log: every admin action, newest first (FR8.4). */
export const GET = route(async (request) => {
  await requireAdmin();
  const { page } = parseQuery(request, auditQuerySchema);
  return ok(await listAuditLog(page));
});

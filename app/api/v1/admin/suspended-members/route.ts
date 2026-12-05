import { ok, route } from "@/lib/api/handler";
import { requireAdmin } from "@/lib/auth/session";
import { listSuspendedMembers } from "@/lib/services/reports";

/** GET /api/v1/admin/suspended-members: the members who are suspended right now (US8.2). */
export const GET = route(async () => {
  await requireAdmin();
  return ok(await listSuspendedMembers());
});

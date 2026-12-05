import { created, route } from "@/lib/api/handler";
import { parseJson } from "@/lib/api/validation";
import { requireMember } from "@/lib/auth/session";
import { createReport, createReportSchema } from "@/lib/services/reports";

/** POST /api/v1/reports: report a profile, message, post, group file or group, with a reason (FR8.1, US8.1). */
export const POST = route(async (request) => {
  const member = await requireMember();
  const input = await parseJson(request, createReportSchema);
  return created(await createReport(member.id, input));
});

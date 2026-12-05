import { noContent, route } from "@/lib/api/handler";
import { requireMember } from "@/lib/auth/session";
import { acknowledgeWarnings } from "@/lib/services/reports";

/** POST /api/v1/warnings/ack: the member has read their warnings and continues (FR8.3). */
export const POST = route(async () => {
  const member = await requireMember({ profileComplete: false });
  await acknowledgeWarnings(member.id);
  return noContent();
});

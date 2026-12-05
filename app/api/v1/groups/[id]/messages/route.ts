import { z } from "zod";
import { created, ok, route } from "@/lib/api/handler";
import { parseJson, parseQuery } from "@/lib/api/validation";
import { requireGroupMember } from "@/lib/auth/groups";
import { hasIncoming, listGroupMessages, markGroupRead, messageSchema, sendGroupMessage } from "@/lib/services/group-messages";

type Ctx = RouteContext<"/api/v1/groups/[id]/messages">;

/**
 * GET /api/v1/groups/{id}/messages?after=ISO: the group's chat, oldest first; `after` for polling
 * (FR5.6, US5.5). Members only: anyone else, including a member who left or was removed, gets 404.
 */
export const GET = route<Ctx>(async (request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupMember(id);
  const { after } = parseQuery(request, z.object({ after: z.iso.datetime().optional() }));
  const messages = await listGroupMessages(group.id, member.id, after ? new Date(after) : undefined);
  // Like the 1:1 chat: an empty poll makes no write; opening the whole chat, or new messages from others, marks it read
  if (!after || hasIncoming(messages)) await markGroupRead(group.id, member.id);
  return ok(messages);
});

/** POST /api/v1/groups/{id}/messages {body}: send a text message to the group (FR5.6, US5.5). */
export const POST = route<Ctx>(async (request, ctx) => {
  const { id } = await ctx.params;
  const { member, group } = await requireGroupMember(id);
  const { body } = await parseJson(request, messageSchema);
  return created(await sendGroupMessage(group.id, member.id, body));
});

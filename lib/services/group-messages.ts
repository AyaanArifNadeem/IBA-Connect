import "server-only";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MESSAGE_MAX, messageSchema } from "./messages";

export { MESSAGE_MAX, messageSchema };

/** What members see in place of a message an administrator hid (FR8.2, US5.5). */
export const GROUP_MESSAGE_HIDDEN_TEXT = "Message hidden by an admin";

export type GroupChatMessage = {
  id: string;
  body: string;
  hidden: boolean;
  sentAt: string;
  senderId: string;
  senderName: string;
  mine: boolean;
};

type Row = { id: string; body: string; hiddenAt: Date | null; sentAt: Date; senderId: string; sender: { name: string; deletedAt: Date | null } };

const select = { id: true, body: true, hiddenAt: true, sentAt: true, senderId: true, sender: { select: { name: true, deletedAt: true } } } as const;

function toView(m: Row, viewerId: string): GroupChatMessage {
  return {
    id: m.id,
    body: m.hiddenAt ? GROUP_MESSAGE_HIDDEN_TEXT : m.body,
    hidden: m.hiddenAt !== null,
    sentAt: m.sentAt.toISOString(),
    senderId: m.senderId,
    senderName: m.sender.deletedAt ? "Deleted member" : m.sender.name,
    mine: m.senderId === viewerId,
  };
}

/**
 * Messages of a group, oldest first; with `after`, only newer ones (for polling). The latest 200
 * otherwise. Call only after the membership check (requireGroupMember), like every group feature.
 */
export async function listGroupMessages(groupId: string, viewerId: string, after?: Date): Promise<GroupChatMessage[]> {
  const rows = after
    ? await db.groupMessage.findMany({ where: { groupId, sentAt: { gt: after } }, orderBy: [{ sentAt: "asc" }, { id: "asc" }], take: 200, select })
    : (await db.groupMessage.findMany({ where: { groupId }, orderBy: [{ sentAt: "desc" }, { id: "desc" }], take: 200, select })).reverse();
  return rows.map((m) => toView(m, viewerId));
}

/** Send a text message to the group (US5.5). Same rules and rate limit as the 1:1 chat (FR3.8). */
export async function sendGroupMessage(groupId: string, senderId: string, body: string): Promise<GroupChatMessage> {
  await enforceRateLimit({
    key: `group-message:${senderId}`,
    limit: 30,
    windowMs: 60_000,
    userId: senderId,
    message: "You are sending messages too quickly. Please wait a moment.",
  });
  const m = await db.groupMessage.create({ data: { groupId, senderId, body }, select });
  return toView(m, senderId);
}

/** The member has seen the chat up to now (clears the unread count on My groups). */
export async function markGroupRead(groupId: string, userId: string, now = new Date()) {
  await db.groupMember.updateMany({ where: { groupId, userId }, data: { lastReadAt: now } });
}

/** True when the list holds a visible message from someone else (so a poll should mark the chat read). */
export const hasIncoming = (messages: GroupChatMessage[]) => messages.some((m) => !m.mine);

/**
 * Unread messages per group for one member: messages from other people, not hidden, sent after the
 * member last opened the chat (or after they joined, if they never did). One query for all groups.
 */
export async function unreadByGroup(userId: string): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<{ groupId: string; n: number }[]>`
    SELECT gm."groupId" AS "groupId", count(m.id)::int AS n
    FROM "GroupMember" gm
    JOIN "Group" g ON g.id = gm."groupId" AND g."deletedAt" IS NULL
    JOIN "GroupMessage" m ON m."groupId" = gm."groupId"
      AND m."sentAt" > COALESCE(gm."lastReadAt", gm."joinedAt")
      AND m."senderId" <> gm."userId"
      AND m."hiddenAt" IS NULL
    WHERE gm."userId" = ${userId}::uuid
    GROUP BY gm."groupId"`;
  return new Map(rows.map((r) => [r.groupId, r.n]));
}

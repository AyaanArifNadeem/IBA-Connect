import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { badRequest, conflict, notFound } from "@/lib/api/errors";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";
import { searchWhere, visibleMembers } from "@/lib/services/directory";
import { unreadByGroup } from "@/lib/services/group-messages";

/** Create-group fields from FR5.1. Type is a label only; it does not change group behaviour. */
export const createGroupSchema = z.object({
  name: z.string().trim().min(1, "Enter a group name").max(100, "Group names can be at most 100 characters"),
  type: z.enum(GroupType, { error: "Choose study or project" }),
  description: z.string().trim().max(500, "Descriptions can be at most 500 characters").nullish().transform((value) => value || null),
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;

/** Create a group and its creator-admin membership atomically (US5.1). */
export function createGroup(creatorId: string, input: CreateGroupInput) {
  return db.group.create({
    data: {
      name: input.name,
      type: input.type,
      description: input.description,
      members: { create: { userId: creatorId, role: GroupMemberRole.ADMIN } },
    },
    select: {
      id: true,
      name: true,
      type: true,
      description: true,
      createdAt: true,
      members: { where: { userId: creatorId }, select: { role: true } },
    },
  }).then((group) => ({
    id: group.id,
    name: group.name,
    type: group.type,
    description: group.description,
    createdAt: group.createdAt.toISOString(),
    role: group.members[0].role,
  }));
}

export const GROUP_NOT_FOUND = "This group could not be found.";

/**
 * The member's place in a group, or null when they are not in it or the group is deleted.
 * Every group page and API goes through this (US5.4).
 */
export async function findMembership(userId: string, groupId: string) {
  const row = await db.groupMember.findFirst({
    where: { groupId, userId, group: { deletedAt: null } },
    select: { role: true, group: { select: { id: true, name: true, type: true, description: true, createdAt: true } } },
  });
  return row ? { role: row.role, group: row.group } : null;
}

/** The groups the member belongs to, newest membership first. Never includes other people's groups. */
export async function listMyGroups(userId: string) {
  const [rows, unread] = await Promise.all([
    db.groupMember.findMany({
      where: { userId, group: { deletedAt: null } },
      orderBy: { joinedAt: "desc" },
      select: {
        role: true,
        group: {
          select: { id: true, name: true, type: true, description: true, createdAt: true, _count: { select: { members: true } } },
        },
      },
    }),
    unreadByGroup(userId),
  ]);
  return rows.map((r) => ({
    id: r.group.id,
    name: r.group.name,
    type: r.group.type,
    description: r.group.description,
    createdAt: r.group.createdAt.toISOString(),
    role: r.role,
    memberCount: r.group._count.members,
    unread: unread.get(r.group.id) ?? 0,
  }));
}

/** The people in a group, admin first. Call only after the membership check. */
export async function listGroupMembers(groupId: string) {
  const rows = await db.groupMember.findMany({
    where: { groupId },
    select: {
      role: true,
      joinedAt: true,
      user: { select: { id: true, name: true, batch: true, department: true, deletedAt: true } },
    },
  });
  return rows
    .map((r) => ({
      id: r.user.id,
      name: r.user.deletedAt ? "Deleted member" : r.user.name,
      batch: r.user.deletedAt ? null : r.user.batch,
      department: r.user.deletedAt ? null : r.user.department,
      role: r.role,
      joinedAt: r.joinedAt.toISOString(),
    }))
    .sort((a, b) => (a.role === b.role ? a.joinedAt.localeCompare(b.joinedAt) : a.role === GroupMemberRole.ADMIN ? -1 : 1));
}

// ------------------------------------------------------------------ Invites (US5.2, US5.3)

/** How long an invite link works. */
export const INVITE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
export const INVITE_NOT_VALID = "This invite link is not valid. It may have expired or been replaced.";

export const joinSchema = z.object({ token: z.string().trim().min(20, "Invite link is not valid").max(100, "Invite link is not valid") });
export const addMemberSchema = z.object({ userId: z.uuid({ error: "Choose a member" }) });
export const candidateQuerySchema = z.object({ q: z.string().trim().min(2, "Type at least 2 letters").max(100) });

/**
 * Make a new invite link for the group. The secret is kept so the admin can see and copy the link
 * again (it is only ever returned to the group admin).
 * Making a new link replaces the old one, which stops working at once (US5.2, FR5.4).
 */
export async function createInvite(groupId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + INVITE_DAYS * DAY_MS);
  await db.group.update({ where: { id: groupId }, data: { inviteToken: token, inviteExpiresAt: expiresAt } });
  return { token, url: inviteUrl(token), expiresAt: expiresAt.toISOString() };
}

/** Turn the invite link off (FR5.4). Safe to call when there is none. */
export async function revokeInvite(groupId: string) {
  await db.group.update({ where: { id: groupId }, data: { inviteToken: null, inviteExpiresAt: null } });
}

/** The full link for an invite secret. */
export const inviteUrl = (token: string) => `${appUrl()}/groups/join/${token}`;

/** The group's working link, for the admin's screen: shown and copied again any time (FR5.2, FR5.4). */
export async function inviteStatus(groupId: string, now = new Date()) {
  const group = await db.group.findUniqueOrThrow({ where: { id: groupId }, select: { inviteToken: true, inviteExpiresAt: true } });
  if (!group.inviteToken || !group.inviteExpiresAt || group.inviteExpiresAt <= now) return { active: false, url: null, expiresAt: null };
  return { active: true, url: inviteUrl(group.inviteToken), expiresAt: group.inviteExpiresAt.toISOString() };
}

/** The group behind a valid link, or null for an unknown, expired, replaced or revoked link. */
export async function findGroupByInvite(token: string, now = new Date()) {
  const group = await db.group.findFirst({
    where: { inviteToken: token, inviteExpiresAt: { gt: now }, deletedAt: null },
    select: { id: true, name: true, type: true, description: true, _count: { select: { members: true } } },
  });
  return group ? { id: group.id, name: group.name, type: group.type, description: group.description, memberCount: group._count.members } : null;
}

/** Join a group with an invite link (US5.3). Joining twice is harmless. */
export async function joinWithInvite(userId: string, token: string, now = new Date()) {
  const group = await findGroupByInvite(token, now);
  if (!group) throw notFound(INVITE_NOT_VALID);
  const added = await db.groupMember.createMany({
    data: [{ groupId: group.id, userId, role: GroupMemberRole.MEMBER }],
    skipDuplicates: true,
  });
  return { groupId: group.id, joined: added.count === 1 };
}

/** Members the admin could add: visible, active, not in the group, and not blocked either way. */
export async function searchAddableMembers(groupId: string, adminId: string, q: string) {
  const blocks = await db.block.findMany({
    where: { OR: [{ blockerId: adminId }, { blockedId: adminId }] },
    select: { blockerId: true, blockedId: true },
  });
  const blockedIds = blocks.map((b) => (b.blockerId === adminId ? b.blockedId : b.blockerId));
  const users = await db.user.findMany({
    where: {
      AND: [
        visibleMembers(adminId),
        searchWhere(q),
        { id: { notIn: blockedIds }, groupMemberships: { none: { groupId } } },
      ],
    },
    orderBy: { name: "asc" },
    take: 8,
    select: { id: true, name: true, batch: true, department: true },
  });
  return users;
}

/** The admin adds a verified member straight away (US5.2). */
export async function addMemberDirectly(groupId: string, adminId: string, userId: string) {
  const target = await db.user.findFirst({ where: { AND: [visibleMembers(adminId), { id: userId }] }, select: { id: true } });
  const blocked = target
    ? await db.block.findFirst({
        where: { OR: [{ blockerId: adminId, blockedId: userId }, { blockerId: userId, blockedId: adminId }] },
        select: { blockerId: true },
      })
    : null;
  if (!target || blocked) throw notFound("This member could not be found.");
  const added = await db.groupMember.createMany({ data: [{ groupId, userId, role: GroupMemberRole.MEMBER }], skipDuplicates: true });
  if (added.count === 0) throw conflict("This member is already in the group.");
}

// ------------------------------------------------------- Member management (FR5.4)

/** The admin removes a member. The admin cannot remove themselves; they leave or hand over the role. */
export async function removeMember(groupId: string, adminId: string, userId: string) {
  if (userId === adminId) throw badRequest("You are the group admin. Hand the admin role to someone else, or delete the group.");
  const removed = await db.groupMember.deleteMany({ where: { groupId, userId } });
  if (removed.count === 0) throw notFound("This person is not in the group.");
}

/**
 * A member leaves the group. The admin cannot leave: that would leave a group with no admin
 * (FR5.5), so they must hand the role over or delete the group first.
 */
export async function leaveGroup(groupId: string, userId: string) {
  const removed = await db.groupMember.deleteMany({ where: { groupId, userId, role: GroupMemberRole.MEMBER } });
  if (removed.count === 0) {
    throw conflict("You are the group admin. Hand the admin role to another member, or delete the group, before you leave.");
  }
}

// --------------------------------------------------------------- Lifecycle (FR5.5)

export const transferSchema = z.object({ userId: z.uuid({ error: "Choose a member" }) });

/**
 * The admin hands the admin role to another member and becomes a plain member. It is one step,
 * so the group always has exactly one admin and is never left without one.
 */
export async function transferAdmin(groupId: string, adminId: string, userId: string) {
  if (userId === adminId) throw badRequest("You are already the group admin. Choose another member.");
  await db.$transaction(async (tx) => {
    const demoted = await tx.groupMember.updateMany({
      where: { groupId, userId: adminId, role: GroupMemberRole.ADMIN },
      data: { role: GroupMemberRole.MEMBER },
    });
    if (demoted.count === 0) throw conflict("You are no longer the admin of this group.");
    const promoted = await tx.groupMember.updateMany({
      where: { groupId, userId, role: GroupMemberRole.MEMBER },
      data: { role: GroupMemberRole.ADMIN },
    });
    // Throwing rolls back the first update too
    if (promoted.count === 0) throw notFound("This person is not in the group.");
  });
}

/** Soft delete: the group disappears for everyone and its invite link stops working (FR5.5). */
export async function deleteGroup(groupId: string, now = new Date()) {
  await db.group.update({ where: { id: groupId }, data: { deletedAt: now, inviteToken: null, inviteExpiresAt: null } });
}

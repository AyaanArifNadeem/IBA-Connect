import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";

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
  const rows = await db.groupMember.findMany({
    where: { userId, group: { deletedAt: null } },
    orderBy: { joinedAt: "desc" },
    select: {
      role: true,
      group: {
        select: { id: true, name: true, type: true, description: true, createdAt: true, _count: { select: { members: true } } },
      },
    },
  });
  return rows.map((r) => ({
    id: r.group.id,
    name: r.group.name,
    type: r.group.type,
    description: r.group.description,
    createdAt: r.group.createdAt.toISOString(),
    role: r.role,
    memberCount: r.group._count.members,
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

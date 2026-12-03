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

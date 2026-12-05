import "server-only";
import { notFound as notFoundPage } from "next/navigation";
import { z } from "zod";
import { forbidden, notFound } from "@/lib/api/errors";
import { GroupMemberRole } from "@/lib/generated/prisma/enums";
import { GROUP_NOT_FOUND, findMembership } from "@/lib/services/groups";
import { requireCompletedProfile } from "./pages";
import { requireMember } from "./session";

/**
 * Group guards (NFR7, US5.4). Every group route and page uses one of these, so a group's content
 * is only ever reached through a membership check on the server. Later group features (files,
 * reports) reuse them.
 *
 * A person who is not in the group gets "not found", the same as for a group that does not exist,
 * so the answer never tells outsiders that a private group is there.
 */
export async function requireGroupMember(groupId: string) {
  const member = await requireMember();
  if (!z.uuid().safeParse(groupId).success) throw notFound(GROUP_NOT_FOUND);
  const membership = await findMembership(member.id, groupId);
  if (!membership) throw notFound(GROUP_NOT_FOUND);
  return { member, group: membership.group, role: membership.role };
}

/** Same as requireGroupMember, and the member must be an admin of the group. */
export async function requireGroupAdmin(groupId: string) {
  const access = await requireGroupMember(groupId);
  if (access.role !== GroupMemberRole.ADMIN) throw forbidden("Only the group admin can do that.");
  return access;
}

/** For group pages: the same check, ending in the 404 page instead of a JSON error. */
export async function requireGroupPage(groupId: string) {
  const member = await requireCompletedProfile();
  if (!z.uuid().safeParse(groupId).success) notFoundPage();
  const membership = await findMembership(member.id, groupId);
  if (!membership) notFoundPage();
  return { member, group: membership.group, role: membership.role };
}

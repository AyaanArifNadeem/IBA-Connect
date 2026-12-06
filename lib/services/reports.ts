import "server-only";
import { z } from "zod";
import { badRequest, conflict, forbidden, notFound } from "@/lib/api/errors";
import { db } from "@/lib/db";
import {
  ConnectionStatus,
  GroupMemberRole,
  PostStatus,
  ReportStatus,
  ReportTargetType,
  Role,
  UserStatus,
} from "@/lib/generated/prisma/enums";
import { enforceRateLimit } from "@/lib/rate-limit";
import { REPORT_REASON_MAX, WARNING_MAX } from "@/lib/reports";
import { recordAdminAction } from "./audit";
import { visibleMembers } from "./directory";
import { findMembership } from "./groups";
import { openPostWhere } from "./posts";

// ------------------------------------------------------------ reporting (FR8.1, US8.1)

export const createReportSchema = z.object({
  targetType: z.enum(ReportTargetType, { error: "Choose what you are reporting" }),
  targetId: z.uuid({ error: "Choose what you are reporting" }),
  reason: z.string().trim().min(1, "Give a reason").max(REPORT_REASON_MAX, `The reason can be at most ${REPORT_REASON_MAX} characters`),
});
export type CreateReportInput = z.infer<typeof createReportSchema>;

const NOT_FOUND = "This item could not be found.";
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * Find what is being reported, check that the reporter can see it, and note who is responsible for
 * it. Anything the reporter cannot see is "not found", so reporting cannot be used to probe private items.
 */
async function resolveTarget(reporterId: string, type: ReportTargetType, id: string): Promise<{ subjectId: string | null; snapshot: string }> {
  switch (type) {
    case ReportTargetType.PROFILE: {
      const user = await db.user.findFirst({ where: { AND: [visibleMembers(reporterId), { id }] }, select: { id: true, name: true, department: true, batch: true, bio: true } });
      if (!user) throw notFound(NOT_FOUND);
      const line = [user.name, user.department, user.batch ? `Batch ${user.batch}` : null].filter(Boolean).join(", ");
      return { subjectId: user.id, snapshot: clip(user.bio ? `${line}\n${user.bio}` : line, 2000) };
    }
    case ReportTargetType.MESSAGE: {
      const message = await db.message.findFirst({
        where: {
          id,
          hiddenAt: null,
          connection: { status: ConnectionStatus.ACCEPTED, OR: [{ requesterId: reporterId }, { recipientId: reporterId }] },
        },
        select: { senderId: true, body: true },
      });
      if (!message) throw notFound(NOT_FOUND);
      return { subjectId: message.senderId, snapshot: clip(message.body, 2000) };
    }
    case ReportTargetType.POST: {
      const post = await db.post.findFirst({
        where: { AND: [openPostWhere(), { id, author: { status: UserStatus.ACTIVE, deletedAt: null } }] },
        select: { authorId: true, title: true, body: true },
      });
      if (!post) throw notFound(NOT_FOUND);
      return { subjectId: post.authorId, snapshot: clip(`${post.title}\n${post.body}`, 2000) };
    }
    case ReportTargetType.FILE: {
      const file = await db.groupFile.findFirst({
        where: { id, readyAt: { not: null }, deletedAt: null, group: { deletedAt: null, members: { some: { userId: reporterId } } } },
        select: { uploaderId: true, name: true, group: { select: { name: true } } },
      });
      if (!file) throw notFound(NOT_FOUND);
      return { subjectId: file.uploaderId, snapshot: clip(`${file.name} (in the group "${file.group.name}")`, 2000) };
    }
    case ReportTargetType.GROUP_MESSAGE: {
      // The reporter must be in the group now, and the group must still exist
      const message = await db.groupMessage.findFirst({
        where: { id, hiddenAt: null, group: { deletedAt: null, members: { some: { userId: reporterId } } } },
        select: { senderId: true, body: true },
      });
      if (!message) throw notFound(NOT_FOUND);
      return { subjectId: message.senderId, snapshot: clip(message.body, 2000) };
    }
    case ReportTargetType.GROUP: {
      const membership = await findMembership(reporterId, id);
      if (!membership) throw notFound(NOT_FOUND);
      const admin = await db.groupMember.findFirst({ where: { groupId: id, role: GroupMemberRole.ADMIN }, select: { userId: true } });
      const { name, description } = membership.group;
      return { subjectId: admin?.userId ?? null, snapshot: clip(description ? `${name}\n${description}` : name, 2000) };
    }
  }
}

/** A member reports an item and gives a reason (FR8.1, US8.1). The report joins the admin queue. */
export async function createReport(reporterId: string, input: CreateReportInput) {
  await enforceRateLimit({
    key: `reports:create:${reporterId}`,
    limit: 20,
    windowMs: 60 * 60 * 1000,
    message: "You have sent a lot of reports. Please try again later.",
    userId: reporterId,
  });
  const { subjectId, snapshot } = await resolveTarget(reporterId, input.targetType, input.targetId);
  if (subjectId === reporterId) throw badRequest("You cannot report your own content.");

  const already = await db.report.findFirst({
    where: { reporterId, targetType: input.targetType, targetId: input.targetId, status: ReportStatus.OPEN },
    select: { id: true },
  });
  if (already) throw conflict("You have already reported this. The team will review it.");

  const report = await db.report.create({
    data: { reporterId, subjectId, targetType: input.targetType, targetId: input.targetId, reason: input.reason, snapshot },
    select: { id: true, createdAt: true },
  });
  return { id: report.id, createdAt: report.createdAt.toISOString() };
}

// ------------------------------------------------------------ the admin queue (FR8.2, US8.2)

export const REPORTS_PAGE_SIZE = 20;

export const reportQuerySchema = z.object({
  status: z.enum(["open", "handled"]).default("open"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** Reports for the admin panel: open ones oldest first, handled ones newest first. */
export async function listReports(query: z.infer<typeof reportQuerySchema>) {
  const open = query.status === "open";
  const where = { status: open ? ReportStatus.OPEN : { not: ReportStatus.OPEN } };
  const [total, rows] = await Promise.all([
    db.report.count({ where }),
    db.report.findMany({
      where,
      orderBy: { createdAt: open ? "asc" : "desc" },
      skip: (query.page - 1) * REPORTS_PAGE_SIZE,
      take: REPORTS_PAGE_SIZE,
      select: {
        id: true,
        targetType: true,
        targetId: true,
        reason: true,
        snapshot: true,
        status: true,
        createdAt: true,
        handledAt: true,
        reporter: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true, status: true, role: true } },
        handledBy: { select: { name: true } },
      },
    }),
  ]);
  return {
    page: query.page,
    pages: Math.max(1, Math.ceil(total / REPORTS_PAGE_SIZE)),
    total,
    reports: rows.map((r) => ({
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      reason: r.reason,
      snapshot: r.snapshot,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      handledAt: r.handledAt?.toISOString() ?? null,
      handledBy: r.handledBy?.name ?? null,
      reporter: r.reporter,
      subject: r.subject ? { id: r.subject.id, name: r.subject.name, suspended: r.subject.status === UserStatus.SUSPENDED, isAdmin: r.subject.role === Role.ADMIN } : null,
      // A profile has nothing to hide: the choices there are warn and suspend
      canHide: r.targetType !== ReportTargetType.PROFILE,
    })),
  };
}

// ------------------------------------------------------------ admin actions (FR8.2, US8.3, FR8.4)

export const REPORT_ACTIONS = ["HIDE", "WARN", "SUSPEND", "DISMISS"] as const;

export const reportActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("HIDE") }),
  z.object({ action: z.literal("SUSPEND") }),
  z.object({ action: z.literal("DISMISS") }),
  z.object({ action: z.literal("WARN"), message: z.string().trim().min(3, "Write the warning").max(WARNING_MAX, `The warning can be at most ${WARNING_MAX} characters`) }),
]);
export type ReportActionInput = z.infer<typeof reportActionSchema>;

/**
 * An admin hides or removes the item, warns or suspends the member, or dismisses the report. The change,
 * the report's new state and the audit record are saved together or not at all (FR8.4).
 */
export async function applyReportAction(adminId: string, reportId: string, input: ReportActionInput, now = new Date()) {
  const report = await db.report.findUnique({ where: { id: reportId } });
  if (!report) throw notFound("This report could not be found.");
  if (report.status === ReportStatus.DISMISSED) throw conflict("This report was dismissed.");

  const subject = report.subjectId
    ? await db.user.findUnique({ where: { id: report.subjectId }, select: { id: true, role: true, status: true, deletedAt: true } })
    : null;
  if ((input.action === "WARN" || input.action === "SUSPEND") && (!subject || subject.deletedAt)) {
    throw badRequest("There is no active member to " + (input.action === "WARN" ? "warn." : "suspend."));
  }
  if (input.action === "SUSPEND") {
    if (subject!.id === adminId) throw badRequest("You cannot suspend yourself.");
    if (subject!.role === Role.ADMIN) throw forbidden("Admin accounts cannot be suspended here.");
  }
  if (input.action === "HIDE" && report.targetType === ReportTargetType.PROFILE) {
    throw badRequest("A profile cannot be hidden. Warn or suspend the member instead.");
  }

  await db.$transaction(async (tx) => {
    switch (input.action) {
      case "HIDE":
        await hideTarget(tx, report.targetType, report.targetId, now);
        break;
      case "WARN":
        await tx.warning.create({ data: { userId: subject!.id, reportId, message: input.message } });
        break;
      case "SUSPEND":
        await tx.user.update({ where: { id: subject!.id }, data: { status: UserStatus.SUSPENDED } });
        break;
      case "DISMISS":
        break;
    }
    await tx.report.update({
      where: { id: reportId },
      data: { status: input.action === "DISMISS" ? ReportStatus.DISMISSED : ReportStatus.ACTIONED, handledById: adminId, handledAt: now },
    });
    await recordAdminAction(
      adminId,
      `report.${input.action.toLowerCase()}`,
      { type: "report", id: reportId },
      {
        targetType: report.targetType,
        targetId: report.targetId,
        subjectId: report.subjectId,
        ...(input.action === "WARN" ? { message: input.message } : {}),
      },
      tx,
    );
  });
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** Hide or remove the reported item. Rows are kept (soft removal) so the decision can be reviewed. */
async function hideTarget(tx: Tx, type: ReportTargetType, id: string, now: Date) {
  switch (type) {
    case ReportTargetType.MESSAGE:
      await tx.message.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: now } });
      break;
    case ReportTargetType.GROUP_MESSAGE:
      await tx.groupMessage.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: now } });
      break;
    case ReportTargetType.POST:
      await tx.post.updateMany({ where: { id }, data: { status: PostStatus.HIDDEN } });
      break;
    case ReportTargetType.FILE:
      await tx.groupFile.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: now } });
      break;
    case ReportTargetType.GROUP:
      await tx.group.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: now, inviteToken: null, inviteExpiresAt: null } });
      break;
    default:
      throw badRequest("This cannot be hidden.");
  }
}

// ------------------------------------------------------------ warnings (FR8.3)

/** Warnings the member has not yet acknowledged, oldest first. */
export async function unseenWarnings(userId: string) {
  const rows = await db.warning.findMany({ where: { userId, seenAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, message: true, createdAt: true } });
  return rows.map((w) => ({ id: w.id, message: w.message, createdAt: w.createdAt.toISOString() }));
}

export async function hasUnseenWarnings(userId: string) {
  return Boolean(await db.warning.findFirst({ where: { userId, seenAt: null }, select: { id: true } }));
}

/** The member has read their warnings and continues. */
export async function acknowledgeWarnings(userId: string, now = new Date()) {
  await db.warning.updateMany({ where: { userId, seenAt: null }, data: { seenAt: now } });
}

// ------------------------------------------------------------ audit log view (FR8.4)

export const AUDIT_PAGE_SIZE = 50;
export const auditQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) });

/** Every admin action, newest first: who, what, when and which item. */
export async function listAuditLog(page: number) {
  const [total, rows] = await Promise.all([
    db.adminAction.count(),
    db.adminAction.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      select: { id: true, action: true, targetType: true, targetId: true, details: true, createdAt: true, admin: { select: { name: true } } },
    }),
  ]);
  return {
    page,
    pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)),
    total,
    actions: rows.map((a) => ({
      id: a.id,
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      details: a.details,
      createdAt: a.createdAt.toISOString(),
      admin: a.admin?.name ?? "Removed admin",
    })),
  };
}

// ------------------------------------------------------------ reinstating a suspended member (FR8.2, US8.2)

/** Suspended members, for the admin panel. */
export async function listSuspendedMembers() {
  const rows = await db.user.findMany({
    where: { status: UserStatus.SUSPENDED, deletedAt: null },
    orderBy: { name: "asc" },
    take: 200,
    select: { id: true, name: true, batch: true, department: true, role: true },
  });
  return rows.map((u) => ({ id: u.id, name: u.name, batch: u.batch, department: u.department }));
}

/**
 * An admin lets a suspended member back in. The member can sign in again at once. The change and
 * the audit record are saved together (FR8.4).
 */
export async function reinstateMember(adminId: string, userId: string) {
  const member = await db.user.findUnique({ where: { id: userId }, select: { id: true, status: true, deletedAt: true } });
  if (!member || member.deletedAt) throw notFound("This member could not be found.");
  if (member.status !== UserStatus.SUSPENDED) throw conflict("This member is not suspended.");

  await db.$transaction(async (tx) => {
    // The status check is repeated in the update, so two admins cannot both "reinstate" the same member
    const changed = await tx.user.updateMany({ where: { id: userId, status: UserStatus.SUSPENDED }, data: { status: UserStatus.ACTIVE } });
    if (changed.count === 0) throw conflict("This member is not suspended.");
    await recordAdminAction(adminId, "member.reinstate", { type: "user", id: userId }, undefined, tx);
  });
}

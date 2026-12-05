import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionStatus, GroupMemberRole, GroupType, PostStatus, PostType } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));
const { POST } = await import("@/app/api/v1/reports/route");

const reporterId = "7b1f7c2e-0000-4000-8000-000000000001";
const authorId = "7b1f7c2e-0000-4000-8000-000000000002";
const outsiderId = "7b1f7c2e-0000-4000-8000-000000000003";

const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const report = (body: unknown) => POST(new Request("http://localhost/api/v1/reports", { method: "POST", body: JSON.stringify(body) }), {});

let ids: { message: string; post: string; file: string; group: string };
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  await makeUser({ id: reporterId, email: `${reporterId}@khi.iba.edu.pk`, name: "Reporter" });
  await makeUser({ id: authorId, email: `${authorId}@khi.iba.edu.pk`, name: "Author", bio: "A rude bio" });
  await makeUser({ id: outsiderId, email: `${outsiderId}@khi.iba.edu.pk`, name: "Outsider" });
  const connection = await testDb.connection.create({
    data: { requesterId: reporterId, recipientId: authorId, contextNote: "Hi", status: ConnectionStatus.ACCEPTED, respondedAt: new Date() },
  });
  const message = await testDb.message.create({ data: { connectionId: connection.id, senderId: authorId, body: "Something unkind" } });
  const post = await testDb.post.create({
    data: { authorId, type: PostType.STUDY_PARTNER, title: "Spam post", body: "Buy now", expiresAt: new Date(Date.now() + 86_400_000) },
  });
  const group = await testDb.group.create({
    data: {
      name: "Bad Group",
      type: GroupType.STUDY,
      description: "Not nice",
      members: { create: [{ userId: authorId, role: GroupMemberRole.ADMIN }, { userId: reporterId }] },
    },
  });
  const file = await testDb.groupFile.create({
    data: { groupId: group.id, uploaderId: authorId, name: "leak.pdf", mimeType: "application/pdf", sizeBytes: 10, storagePath: `${group.id}/f.pdf`, readyAt: new Date() },
  });
  ids = { message: message.id, post: post.id, file: file.id, group: group.id };
  signInAs(reporterId);
});
afterAll(() => testDb.$disconnect());

describe("POST /api/v1/reports (FR8.1, US8.1)", () => {
  it("TC-134: a member reports a profile, message, post, group file and group, each with a reason", async () => {
    const targets = [
      ["PROFILE", authorId],
      ["MESSAGE", ids.message],
      ["POST", ids.post],
      ["FILE", ids.file],
      ["GROUP", ids.group],
    ] as const;
    for (const [targetType, targetId] of targets) {
      const res = await report({ targetType, targetId, reason: "  This is harmful  " });
      expect(res.status, targetType).toBe(201);
    }
    const saved = await testDb.report.findMany({ orderBy: { createdAt: "asc" } });
    expect(saved).toHaveLength(5);
    for (const r of saved) {
      expect(r).toMatchObject({ reporterId, subjectId: authorId, reason: "This is harmful", status: "OPEN" });
    }
    const byType = Object.fromEntries(saved.map((r) => [r.targetType, r.snapshot]));
    expect(byType.PROFILE).toContain("A rude bio");
    expect(byType.MESSAGE).toBe("Something unkind");
    expect(byType.POST).toContain("Spam post");
    expect(byType.FILE).toContain("leak.pdf");
    expect(byType.GROUP).toContain("Bad Group");
  });

  it("TC-135: refuses a report with no reason, a bad type, your own content or a repeat", async () => {
    expect((await report({ targetType: "POST", targetId: ids.post, reason: "   " })).status).toBe(400);
    expect((await report({ targetType: "POST", targetId: ids.post })).status).toBe(400);
    expect((await report({ targetType: "POST", targetId: ids.post, reason: "x".repeat(501) })).status).toBe(400);
    expect((await report({ targetType: "QUIZ", targetId: ids.post, reason: "bad" })).status).toBe(400);
    expect((await report({ targetType: "POST", targetId: "not-an-id", reason: "bad" })).status).toBe(400);
    expect((await report({ targetType: "PROFILE", targetId: reporterId, reason: "me" })).status).toBe(404);

    signInAs(authorId);
    expect((await report({ targetType: "POST", targetId: ids.post, reason: "my own" })).status).toBe(400);
    expect((await report({ targetType: "FILE", targetId: ids.file, reason: "my own" })).status).toBe(400);

    signInAs(reporterId);
    expect((await report({ targetType: "POST", targetId: ids.post, reason: "spam" })).status).toBe(201);
    const again = await report({ targetType: "POST", targetId: ids.post, reason: "spam again" });
    expect(again.status).toBe(409);
    expect(await testDb.report.count()).toBe(1);
  });

  it("TC-136: refuses items the reporter cannot see, and signed-out visitors", async () => {
    signInAs(outsiderId);
    for (const [targetType, targetId] of [["MESSAGE", ids.message], ["FILE", ids.file], ["GROUP", ids.group]] as const) {
      expect((await report({ targetType, targetId, reason: "snooping" })).status, targetType).toBe(404);
    }
    await testDb.post.update({ where: { id: ids.post }, data: { status: PostStatus.CLOSED } });
    expect((await report({ targetType: "POST", targetId: ids.post, reason: "closed" })).status).toBe(404);

    signInAs(null);
    expect((await report({ targetType: "PROFILE", targetId: authorId, reason: "x" })).status).toBe(401);
    expect(await testDb.report.count()).toBe(0);
  });

  it("does not take a file from a deleted group, or a message that is already hidden", async () => {
    await testDb.group.update({ where: { id: ids.group }, data: { deletedAt: new Date() } });
    expect((await report({ targetType: "FILE", targetId: ids.file, reason: "x" })).status).toBe(404);
    expect((await report({ targetType: "GROUP", targetId: ids.group, reason: "x" })).status).toBe(404);
    await testDb.message.update({ where: { id: ids.message }, data: { hiddenAt: new Date() } });
    expect((await report({ targetType: "MESSAGE", targetId: ids.message, reason: "x" })).status).toBe(404);
  });
});

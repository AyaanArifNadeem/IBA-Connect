import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionStatus, GroupMemberRole, GroupType, PostStatus, PostType, Role, UserStatus } from "@/lib/generated/prisma/enums";
import { listConversations } from "@/lib/services/messages";
import { listOpenPosts } from "@/lib/services/posts";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const queue = await import("@/app/api/v1/admin/reports/route");
const actionRoute = await import("@/app/api/v1/admin/reports/[id]/actions/route");
const auditRoute = await import("@/app/api/v1/admin/audit-log/route");
const ackRoute = await import("@/app/api/v1/warnings/ack/route");
const signInRoute = await import("@/app/api/v1/auth/sign-in/route");
const messagesRoute = await import("@/app/api/v1/connections/[id]/messages/route");
const groupsRoute = await import("@/app/api/v1/groups/route");
const groupRoute = await import("@/app/api/v1/groups/[id]/route");
const filesRoute = await import("@/app/api/v1/groups/[id]/files/route");

const adminId = "7c1f7c2e-0000-4000-8000-000000000001";
const reporterId = "7c1f7c2e-0000-4000-8000-000000000002";
const subjectId = "7c1f7c2e-0000-4000-8000-000000000003";
const otherAdminId = "7c1f7c2e-0000-4000-8000-000000000004";

const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const act = (reportId: string, body: unknown) =>
  actionRoute.POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), ctx(reportId));
const getQueue = async (query = "") => (await (await queue.GET(new Request(`http://localhost/api/v1/admin/reports${query}`), {})).json()).data;
const audit = async () => (await (await auditRoute.GET(new Request("http://localhost/api/v1/admin/audit-log"), {})).json()).data;

let ids: { connection: string; message: string; post: string; file: string; group: string };
const makeReport = (targetType: "PROFILE" | "MESSAGE" | "POST" | "FILE" | "GROUP", targetId: string, extra: Record<string, unknown> = {}) =>
  testDb.report.create({ data: { reporterId, subjectId, targetType, targetId, reason: "Harmful", snapshot: "Snapshot text", ...extra } });

beforeEach(async () => {
  await resetDatabase();
  Object.values(auth).forEach((fn) => fn.mockReset());
  await makeUser({ id: adminId, email: `${adminId}@khi.iba.edu.pk`, name: "Admin Person", role: Role.ADMIN });
  await makeUser({ id: otherAdminId, email: `${otherAdminId}@khi.iba.edu.pk`, name: "Other Admin", role: Role.ADMIN });
  await makeUser({ id: reporterId, email: `${reporterId}@khi.iba.edu.pk`, name: "Reporter" });
  await makeUser({ id: subjectId, email: `${subjectId}@khi.iba.edu.pk`, name: "Subject" });
  const connection = await testDb.connection.create({
    data: { requesterId: reporterId, recipientId: subjectId, contextNote: "Hi", status: ConnectionStatus.ACCEPTED, respondedAt: new Date() },
  });
  const message = await testDb.message.create({ data: { connectionId: connection.id, senderId: subjectId, body: "Something unkind" } });
  const post = await testDb.post.create({
    data: { authorId: subjectId, type: PostType.STUDY_PARTNER, title: "Spam post", body: "Buy now", expiresAt: new Date(Date.now() + 86_400_000) },
  });
  const group = await testDb.group.create({
    data: { name: "Bad Group", type: GroupType.STUDY, members: { create: [{ userId: subjectId, role: GroupMemberRole.ADMIN }, { userId: reporterId }] } },
  });
  const file = await testDb.groupFile.create({
    data: { groupId: group.id, uploaderId: subjectId, name: "leak.pdf", mimeType: "application/pdf", sizeBytes: 10, storagePath: `${group.id}/f.pdf`, readyAt: new Date() },
  });
  ids = { connection: connection.id, message: message.id, post: post.id, file: file.id, group: group.id };
  signInAs(adminId);
});
afterAll(() => testDb.$disconnect());

describe("the report queue (FR8.2, US8.2)", () => {
  it("TC-137: an admin sees open reports with target, reporter, member and reason, oldest first", async () => {
    const first = await makeReport("POST", ids.post, { createdAt: new Date("2026-12-01T10:00:00Z") });
    await makeReport("MESSAGE", ids.message, { createdAt: new Date("2026-12-02T10:00:00Z"), status: "ACTIONED" });
    const second = await makeReport("PROFILE", subjectId, { createdAt: new Date("2026-12-03T10:00:00Z") });

    const open = await getQueue();
    expect(open.total).toBe(2);
    expect(open.reports.map((r: { id: string }) => r.id)).toEqual([first.id, second.id]);
    expect(open.reports[0]).toMatchObject({
      targetType: "POST",
      reason: "Harmful",
      snapshot: "Snapshot text",
      reporter: { id: reporterId, name: "Reporter" },
      subject: { id: subjectId, name: "Subject" },
      canHide: true,
    });
    expect(open.reports[1].canHide).toBe(false);

    const handled = await getQueue("?status=handled");
    expect(handled.reports).toHaveLength(1);
    expect(handled.reports[0].targetType).toBe("MESSAGE");
  });

  it("TC-138: the queue, actions and audit log are for admins only", async () => {
    const r = await makeReport("POST", ids.post);
    for (const id of [reporterId, subjectId]) {
      signInAs(id);
      expect((await queue.GET(new Request("http://localhost/x"), {})).status).toBe(403);
      expect((await act(r.id, { action: "DISMISS" })).status).toBe(403);
      expect((await auditRoute.GET(new Request("http://localhost/x"), {})).status).toBe(403);
    }
    signInAs(null);
    expect((await queue.GET(new Request("http://localhost/x"), {})).status).toBe(401);
    expect((await testDb.report.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("OPEN");
    expect(await testDb.adminAction.count()).toBe(0);
  });
});

describe("hide or remove (FR8.2, US8.3)", () => {
  it("TC-139: hiding a message shows a removed notice in chat", async () => {
    const r = await makeReport("MESSAGE", ids.message);
    expect((await act(r.id, { action: "HIDE" })).status).toBe(204);
    signInAs(reporterId);
    const chat = (await (await messagesRoute.GET(new Request("http://localhost/x"), ctx(ids.connection))).json()).data;
    expect(chat.map((m: { body: string }) => m.body)).toEqual(["This message was removed by an administrator."]);
    expect(JSON.stringify(await listConversations(reporterId))).not.toContain("unkind");
    expect((await testDb.report.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("ACTIONED");
  });

  it("TC-140: hiding a post takes it off the board and out of the author's list", async () => {
    const r = await makeReport("POST", ids.post);
    expect((await listOpenPosts(reporterId, { page: 1, type: undefined, course: undefined, department: undefined, q: undefined } as never)).total).toBe(1);
    await act(r.id, { action: "HIDE" });
    expect((await testDb.post.findUniqueOrThrow({ where: { id: ids.post } })).status).toBe(PostStatus.HIDDEN);
    expect((await listOpenPosts(reporterId, { page: 1, type: undefined, course: undefined, department: undefined, q: undefined } as never)).total).toBe(0);
  });

  it("TC-141: hiding a file or a group removes it for every member", async () => {
    const fileReport = await makeReport("FILE", ids.file);
    await act(fileReport.id, { action: "HIDE" });
    signInAs(reporterId);
    expect((await (await filesRoute.GET(new Request("http://localhost/x"), ctx(ids.group))).json()).data).toEqual([]);

    signInAs(adminId);
    const groupReport = await makeReport("GROUP", ids.group);
    await act(groupReport.id, { action: "HIDE" });
    signInAs(reporterId);
    expect((await groupRoute.GET(new Request("http://localhost/x"), ctx(ids.group))).status).toBe(404);
    expect((await (await groupsRoute.GET(new Request("http://localhost/x"), {})).json()).data).toEqual([]);
  });

  it("TC-142: refuses to hide a profile, a repeat on a dismissed report, a bad action and a missing report", async () => {
    const profile = await makeReport("PROFILE", subjectId);
    expect((await act(profile.id, { action: "HIDE" })).status).toBe(400);
    expect((await act(profile.id, { action: "DELETE_EVERYTHING" })).status).toBe(400);
    expect((await act(profile.id, { action: "WARN" })).status).toBe(400);
    expect((await act(profile.id, { action: "WARN", message: "  " })).status).toBe(400);
    expect((await act("not-an-id", { action: "DISMISS" })).status).toBe(404);
    expect((await act("7c1f7c2e-0000-4000-8000-0000000000ff", { action: "DISMISS" })).status).toBe(404);
    expect((await testDb.report.findUniqueOrThrow({ where: { id: profile.id } })).status).toBe("OPEN");

    expect((await act(profile.id, { action: "DISMISS" })).status).toBe(204);
    expect((await testDb.report.findUniqueOrThrow({ where: { id: profile.id } })).status).toBe("DISMISSED");
    expect((await act(profile.id, { action: "SUSPEND" })).status).toBe(409);
    expect((await testDb.user.findUniqueOrThrow({ where: { id: subjectId } })).status).toBe(UserStatus.ACTIVE);
  });
});

describe("warn and suspend (FR8.3, US8.3)", () => {
  it("TC-143: a warned member sees the warning at their next sign-in, and it goes away once read", async () => {
    const r = await makeReport("MESSAGE", ids.message);
    expect((await act(r.id, { action: "WARN", message: "Please keep chats respectful." })).status).toBe(204);
    expect(await testDb.warning.findFirstOrThrow({ where: { userId: subjectId } })).toMatchObject({ message: "Please keep chats respectful.", seenAt: null, reportId: r.id });

    const authUser = { id: subjectId, email: `${subjectId}@khi.iba.edu.pk`, user_metadata: {} };
    auth.signInWithPassword.mockResolvedValue({ data: { user: authUser }, error: null });
    const signIn = () =>
      signInRoute.POST(
        new Request("http://localhost/api/v1/auth/sign-in", { method: "POST", headers: { "x-forwarded-for": "198.51.100.77" }, body: JSON.stringify({ email: authUser.email, password: "Str0ng!Pass" }) }),
        {},
      );
    expect((await (await signIn()).json()).data.next).toBe("/warnings");

    signInAs(subjectId);
    expect((await ackRoute.POST(new Request("http://localhost/x", { method: "POST" }), {})).status).toBe(204);
    expect((await testDb.warning.findFirstOrThrow({ where: { userId: subjectId } })).seenAt).not.toBeNull();
    expect((await (await signIn()).json()).data.next).toBe("/dashboard");
  });

  it("TC-144: a suspended member is refused everywhere and cannot sign in", async () => {
    const r = await makeReport("PROFILE", subjectId);
    expect((await act(r.id, { action: "SUSPEND" })).status).toBe(204);
    expect((await testDb.user.findUniqueOrThrow({ where: { id: subjectId } })).status).toBe(UserStatus.SUSPENDED);

    signInAs(subjectId);
    const api = await groupsRoute.GET(new Request("http://localhost/x"), {});
    expect(api.status).toBe(403);
    expect((await api.json()).error.code).toBe("suspended");

    auth.signInWithPassword.mockResolvedValue({ data: { user: { id: subjectId, email: `${subjectId}@khi.iba.edu.pk`, user_metadata: {} } }, error: null });
    const res = await signInRoute.POST(
      new Request("http://localhost/api/v1/auth/sign-in", { method: "POST", headers: { "x-forwarded-for": "198.51.100.78" }, body: JSON.stringify({ email: `${subjectId}@khi.iba.edu.pk`, password: "Str0ng!Pass" }) }),
      {},
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("suspended");
  });

  it("TC-145: an admin cannot be suspended, you cannot suspend yourself, and nobody is warned when there is no member", async () => {
    const adminReport = await makeReport("PROFILE", otherAdminId, { subjectId: otherAdminId });
    expect((await act(adminReport.id, { action: "SUSPEND" })).status).toBe(403);
    const selfReport = await makeReport("POST", ids.post, { subjectId: adminId });
    expect((await act(selfReport.id, { action: "SUSPEND" })).status).toBe(400);
    const orphan = await makeReport("GROUP", ids.group, { subjectId: null });
    expect((await act(orphan.id, { action: "WARN", message: "Careful now" })).status).toBe(400);
    expect((await act(orphan.id, { action: "SUSPEND" })).status).toBe(400);
    expect(await testDb.warning.count()).toBe(0);
    expect((await testDb.user.findUniqueOrThrow({ where: { id: otherAdminId } })).status).toBe(UserStatus.ACTIVE);
    expect(await testDb.adminAction.count()).toBe(0);
  });
});

describe("the audit log (FR8.4)", () => {
  it("TC-146: every admin action is recorded with who, what, when and which item", async () => {
    const warn = await makeReport("MESSAGE", ids.message);
    const hide = await makeReport("POST", ids.post);
    const dismiss = await makeReport("PROFILE", subjectId);
    await act(warn.id, { action: "WARN", message: "Be kind" });
    await act(hide.id, { action: "HIDE" });
    await act(dismiss.id, { action: "DISMISS" });

    const log = await audit();
    expect(log.total).toBe(3);
    expect(log.actions.map((a: { action: string }) => a.action)).toEqual(["report.dismiss", "report.hide", "report.warn"]);
    expect(log.actions[2]).toMatchObject({ admin: "Admin Person", targetType: "report", targetId: warn.id });
    expect(log.actions[2].details).toMatchObject({ targetType: "MESSAGE", targetId: ids.message, subjectId, message: "Be kind" });
    expect(Date.parse(log.actions[0].createdAt)).not.toBeNaN();
  });

  it("TC-147: an action that fails leaves no change and no audit record", async () => {
    const r = await makeReport("PROFILE", subjectId);
    await act(r.id, { action: "HIDE" });
    await act(r.id, { action: "WARN", message: "no" });
    expect(await testDb.adminAction.count()).toBe(0);
    expect(await testDb.warning.count()).toBe(0);
    expect((await testDb.report.findUniqueOrThrow({ where: { id: r.id } })).handledAt).toBeNull();
  });

  it("TC-148: the audit log can only be read through the API, never changed", async () => {
    const files = await import("node:fs");
    const route = files.readFileSync("app/api/v1/admin/audit-log/route.ts", "utf8");
    expect([...route.matchAll(/export const (\w+)/g)].map((m) => m[1])).toEqual(["GET"]);
  });
});

describe("the admin role (FR8.5)", () => {
  it("TC-149: the admin role comes only from the database; a profile update cannot set it", async () => {
    const profile = await import("@/app/api/v1/profile/route");
    signInAs(reporterId);
    const res = await profile.PUT(
      new Request("http://localhost/api/v1/profile", {
        method: "PUT",
        body: JSON.stringify({ name: "Reporter", role: "ADMIN", batch: 2024, programme: "BS Computer Science", department: "Computer Science", semester: 5, bio: "x" }),
      }),
      {},
    );
    expect([200, 400]).toContain(res.status);
    expect((await testDb.user.findUniqueOrThrow({ where: { id: reporterId } })).role).toBe(Role.STUDENT);
    // The admin made in the database can use the admin routes
    signInAs(adminId);
    expect((await queue.GET(new Request("http://localhost/x"), {})).status).toBe(200);
  });
});

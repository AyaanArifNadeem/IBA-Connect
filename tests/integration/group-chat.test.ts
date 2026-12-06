import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType, Role } from "@/lib/generated/prisma/enums";
import { GROUP_MESSAGE_HIDDEN_TEXT } from "@/lib/services/group-messages";
import { listMyGroups } from "@/lib/services/groups";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const chat = await import("@/app/api/v1/groups/[id]/messages/route");
const reportsRoute = await import("@/app/api/v1/reports/route");
const actionRoute = await import("@/app/api/v1/admin/reports/[id]/actions/route");
const auditRoute = await import("@/app/api/v1/admin/audit-log/route");
const memberRoute = await import("@/app/api/v1/groups/[id]/members/[userId]/route");
const groupRoute = await import("@/app/api/v1/groups/[id]/route");

const siteAdminId = "7e1f7c2e-0000-4000-8000-000000000001";
const groupAdminId = "7e1f7c2e-0000-4000-8000-000000000002";
const memberId = "7e1f7c2e-0000-4000-8000-000000000003";
const otherId = "7e1f7c2e-0000-4000-8000-000000000004";
const outsiderId = "7e1f7c2e-0000-4000-8000-000000000005";

const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const ctx = (id: string, userId?: string) => ({ params: Promise.resolve({ id, userId }) }) as never;
const url = (g: string, q = "") => `http://localhost/api/v1/groups/${g}/messages${q}`;
const read = (g: string, q = "") => chat.GET(new Request(url(g, q)), ctx(g));
const send = (g: string, body: unknown) => chat.POST(new Request(url(g), { method: "POST", body: JSON.stringify({ body }) }), ctx(g));
const messages = async (g: string, q = "") => (await (await read(g, q)).json()).data as { id: string; body: string; hidden: boolean; senderName: string; mine: boolean; sentAt: string }[];
const report = (targetId: string, reason = "Not nice") => reportsRoute.POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ targetType: "GROUP_MESSAGE", targetId, reason }) }), {});
const act = (reportId: string, body: unknown) => actionRoute.POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), ctx(reportId));

let groupId: string;
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  for (const [id, name, role] of [
    [siteAdminId, "Site Admin", Role.ADMIN],
    [groupAdminId, "Group Admin", Role.STUDENT],
    [memberId, "Member One", Role.STUDENT],
    [otherId, "Member Two", Role.STUDENT],
    [outsiderId, "Outsider", Role.STUDENT],
  ] as const) {
    await makeUser({ id, email: `${id}@khi.iba.edu.pk`, name, role });
  }
  const group = await testDb.group.create({
    data: {
      name: "Study Circle",
      type: GroupType.STUDY,
      members: { create: [{ userId: groupAdminId, role: GroupMemberRole.ADMIN }, { userId: memberId }, { userId: otherId }] },
    },
  });
  groupId = group.id;
});
afterAll(() => testDb.$disconnect());

describe("group chat (FR5.6, US5.5)", () => {
  it("TC-158: members send and read messages in order, with the sender's name and time", async () => {
    signInAs(memberId);
    expect((await send(groupId, "Hi everyone")).status).toBe(201);
    signInAs(otherId);
    await send(groupId, "  Hello!  ");
    signInAs(groupAdminId);
    const list = await messages(groupId);
    expect(list.map((m) => [m.body, m.senderName, m.mine])).toEqual([
      ["Hi everyone", "Member One", false],
      ["Hello!", "Member Two", false],
    ]);
    expect(list[0].sentAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("polling returns only newer messages", async () => {
    signInAs(memberId);
    const first = (await (await send(groupId, "one")).json()).data;
    await new Promise((r) => setTimeout(r, 15));
    await send(groupId, "two");
    signInAs(otherId);
    expect((await messages(groupId, `?after=${encodeURIComponent(first.sentAt)}`)).map((m) => m.body)).toEqual(["two"]);
    expect(await messages(groupId, `?after=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`)).toEqual([]);
  });

  it("TC-159: someone outside the group, a signed-out visitor, a removed member and a deleted group are all refused", async () => {
    signInAs(memberId);
    await send(groupId, "private talk");

    signInAs(outsiderId);
    expect((await read(groupId)).status).toBe(404);
    expect((await send(groupId, "let me in")).status).toBe(404);
    signInAs(null);
    expect((await read(groupId)).status).toBe(401);
    expect((await send(groupId, "hi")).status).toBe(401);

    // Removed by the admin: access ends at once, for reading and for sending
    signInAs(groupAdminId);
    expect((await memberRoute.DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx(groupId, memberId))).status).toBe(204);
    signInAs(memberId);
    expect((await read(groupId)).status).toBe(404);
    expect((await send(groupId, "still here?")).status).toBe(404);

    // A member who leaves is out too; a deleted group hides its messages from everyone
    signInAs(otherId);
    expect((await read(groupId)).status).toBe(200);
    await testDb.group.update({ where: { id: groupId }, data: { deletedAt: new Date() } });
    expect((await read(groupId)).status).toBe(404);
    signInAs(groupAdminId);
    expect((await read(groupId)).status).toBe(404);
    expect(await testDb.groupMessage.count()).toBe(1);
  });

  it("TC-160: refuses an empty message and one over 2,000 characters; accepts exactly 2,000", async () => {
    signInAs(memberId);
    expect((await send(groupId, "   ")).status).toBe(400);
    const tooLong = await send(groupId, "x".repeat(2001));
    expect(tooLong.status).toBe(400);
    expect(JSON.stringify(await tooLong.json())).toMatch(/at most 2,000 characters/);
    expect((await send(groupId, "x".repeat(2000))).status).toBe(201);
    expect(await testDb.groupMessage.count()).toBe(1);
  });

  it("a member who leaves loses access to the chat", async () => {
    signInAs(otherId);
    await send(groupId, "bye");
    const leave = await import("@/app/api/v1/groups/[id]/leave/route");
    expect((await leave.POST(new Request("http://localhost/x", { method: "POST" }), ctx(groupId))).status).toBe(204);
    expect((await read(groupId)).status).toBe(404);
    expect((await send(groupId, "hello?")).status).toBe(404);
  });
});

describe("reporting and hiding group messages (US5.5, F8)", () => {
  it("TC-161: a member reports a group message; the admin hides it; members then see the hidden notice; it is audited", async () => {
    signInAs(memberId);
    const bad = (await (await send(groupId, "something unkind")).json()).data;
    signInAs(otherId);
    expect((await report(bad.id, "  This is rude  ")).status).toBe(201);
    const saved = await testDb.report.findFirstOrThrow({ where: { targetType: "GROUP_MESSAGE" } });
    expect(saved).toMatchObject({ reporterId: otherId, subjectId: memberId, targetId: bad.id, reason: "This is rude", snapshot: "something unkind" });

    signInAs(siteAdminId);
    const queue = await (await (await import("@/app/api/v1/admin/reports/route")).GET(new Request("http://localhost/api/v1/admin/reports"), {})).json();
    expect(queue.data.reports[0]).toMatchObject({ targetType: "GROUP_MESSAGE", canHide: true, subject: { name: "Member One" } });
    expect((await act(saved.id, { action: "HIDE" })).status).toBe(204);

    for (const viewer of [otherId, memberId, groupAdminId]) {
      signInAs(viewer);
      const list = await messages(groupId);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ hidden: true, body: GROUP_MESSAGE_HIDDEN_TEXT });
      expect(JSON.stringify(list)).not.toContain("something unkind");
    }
    expect((await testDb.groupMessage.findUniqueOrThrow({ where: { id: bad.id } })).hiddenAt).not.toBeNull();

    signInAs(siteAdminId);
    const log = (await (await auditRoute.GET(new Request("http://localhost/x"), {})).json()).data;
    expect(log.actions[0]).toMatchObject({ action: "report.hide", admin: "Site Admin", targetId: saved.id });
    expect(log.actions[0].details).toMatchObject({ targetType: "GROUP_MESSAGE", targetId: bad.id, subjectId: memberId });
  });

  it("TC-162: refuses to report your own message, a message from a group you are not in, a hidden one, or twice", async () => {
    signInAs(memberId);
    const mine = (await (await send(groupId, "my own words")).json()).data;
    expect((await report(mine.id)).status).toBe(400);

    signInAs(outsiderId);
    expect((await report(mine.id)).status).toBe(404);
    signInAs(null);
    expect((await report(mine.id)).status).toBe(401);

    signInAs(otherId);
    expect((await report(mine.id)).status).toBe(201);
    expect((await report(mine.id, "again")).status).toBe(409);
    await testDb.groupMessage.update({ where: { id: mine.id }, data: { hiddenAt: new Date() } });
    signInAs(groupAdminId);
    expect((await report(mine.id)).status).toBe(404);
    expect(await testDb.report.count()).toBe(1);
  });

  it("a removed member can no longer report a group message", async () => {
    signInAs(memberId);
    const m = (await (await send(groupId, "hello")).json()).data;
    await testDb.groupMember.delete({ where: { groupId_userId: { groupId, userId: otherId } } });
    signInAs(otherId);
    expect((await report(m.id)).status).toBe(404);
    // And the group page itself is gone for them, as before
    expect((await groupRoute.GET(new Request("http://localhost/x"), ctx(groupId))).status).toBe(404);
  });
});

describe("unread messages on My groups (US5.5)", () => {
  it("TC-163: counts other people's visible messages since the member last opened the chat, and clears when they read", async () => {
    signInAs(memberId);
    await send(groupId, "from member one");
    signInAs(otherId);
    await send(groupId, "from member two");
    await send(groupId, "another from member two");

    // Member one: two unread (own message does not count)
    expect((await listMyGroups(memberId))[0].unread).toBe(2);
    // Member two: one unread
    expect((await listMyGroups(otherId))[0].unread).toBe(1);

    // Opening the chat (full load) clears it
    signInAs(memberId);
    await read(groupId);
    expect((await listMyGroups(memberId))[0].unread).toBe(0);
    // A new message makes it 1 again; a hidden one is not counted
    signInAs(otherId);
    const newest = (await (await send(groupId, "newest")).json()).data;
    expect((await listMyGroups(memberId))[0].unread).toBe(1);
    await testDb.groupMessage.update({ where: { id: newest.id }, data: { hiddenAt: new Date() } });
    expect((await listMyGroups(memberId))[0].unread).toBe(0);
  });

  it("an empty poll does not mark the chat read, but a poll that brings new messages does", async () => {
    signInAs(memberId);
    await read(groupId); // opened: nothing unread
    signInAs(otherId);
    const first = (await (await send(groupId, "hello")).json()).data;
    signInAs(memberId);
    // An empty poll (nothing newer) leaves the unread count alone
    await messages(groupId, `?after=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`);
    expect((await listMyGroups(memberId))[0].unread).toBe(1);
    // A poll that returns the new message marks it read
    await messages(groupId, `?after=${encodeURIComponent(new Date(new Date(first.sentAt).getTime() - 1).toISOString())}`);
    expect((await listMyGroups(memberId))[0].unread).toBe(0);
  });

  it("does not count messages for a group the member has left or that was deleted", async () => {
    signInAs(otherId);
    await send(groupId, "hi");
    expect((await listMyGroups(memberId))[0].unread).toBe(1);
    await testDb.group.update({ where: { id: groupId }, data: { deletedAt: new Date() } });
    expect(await listMyGroups(memberId)).toEqual([]);
  });
});

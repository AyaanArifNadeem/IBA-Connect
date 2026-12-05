import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const detail = await import("@/app/api/v1/groups/[id]/route");
const list = await import("@/app/api/v1/groups/route");
const transferRoute = await import("@/app/api/v1/groups/[id]/transfer/route");
const leaveRoute = await import("@/app/api/v1/groups/[id]/leave/route");
const invite = await import("@/app/api/v1/groups/[id]/invite/route");
const join = await import("@/app/api/v1/groups/join/route");

const adminId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000001";
const memberId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000002";
const outsiderId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000003";

const signInAs = (id: string) =>
  auth.getUser.mockResolvedValue({ data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const url = (path: string) => `http://localhost/api/v1/groups${path}`;
const open = (id: string) => detail.GET(new Request(url(`/${id}`)), ctx(id));
const del = (id: string) => detail.DELETE(new Request(url(`/${id}`), { method: "DELETE" }), ctx(id));
const transfer = (id: string, userId: unknown) =>
  transferRoute.POST(new Request(url(`/${id}/transfer`), { method: "POST", body: JSON.stringify({ userId }) }), ctx(id));
const roleOf = async (groupId: string, userId: string) => (await testDb.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } }))?.role;

let groupId: string;
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  for (const [id, name] of [[adminId, "Admin"], [memberId, "Member One"], [outsiderId, "Outsider"]]) {
    await makeUser({ id, email: `${id}@khi.iba.edu.pk`, name });
  }
  const group = await testDb.group.create({
    data: { name: "Study Circle", type: GroupType.STUDY, members: { create: [{ userId: adminId, role: GroupMemberRole.ADMIN }, { userId: memberId }] } },
  });
  groupId = group.id;
});
afterAll(() => testDb.$disconnect());

describe("deleting a group (FR5.5)", () => {
  it("TC-116: the admin deletes the group; it is soft deleted and disappears for everyone", async () => {
    signInAs(adminId);
    const made = await invite.POST(new Request(url(`/${groupId}/invite`), { method: "POST" }), ctx(groupId));
    const token = (await made.json()).data.url.split("/").pop();

    expect((await del(groupId)).status).toBe(204);
    const saved = await testDb.group.findUniqueOrThrow({ where: { id: groupId } });
    expect(saved.deletedAt).not.toBeNull();
    expect(saved.inviteTokenHash).toBeNull();
    expect(await testDb.groupMember.count({ where: { groupId } })).toBe(2);

    for (const id of [adminId, memberId]) {
      signInAs(id);
      expect((await open(groupId)).status).toBe(404);
      expect((await (await list.GET(new Request(url("")), {})).json()).data).toEqual([]);
    }
    signInAs(outsiderId);
    expect((await join.POST(new Request(url("/join"), { method: "POST", body: JSON.stringify({ token }) }), {})).status).toBe(404);
  });

  it("TC-117: a plain member or outsider cannot delete the group", async () => {
    signInAs(memberId);
    expect((await del(groupId)).status).toBe(403);
    signInAs(outsiderId);
    expect((await del(groupId)).status).toBe(404);
    expect((await testDb.group.findUniqueOrThrow({ where: { id: groupId } })).deletedAt).toBeNull();
  });
});

describe("handing over the admin role (FR5.5)", () => {
  it("TC-118: the admin hands the role to another member and becomes a plain member", async () => {
    signInAs(adminId);
    expect((await transfer(groupId, memberId)).status).toBe(204);
    expect(await roleOf(groupId, memberId)).toBe(GroupMemberRole.ADMIN);
    expect(await roleOf(groupId, adminId)).toBe(GroupMemberRole.MEMBER);
    expect(await testDb.groupMember.count({ where: { groupId, role: GroupMemberRole.ADMIN } })).toBe(1);

    // The new admin can manage the group; the old one can now leave but not manage
    signInAs(adminId);
    expect((await invite.POST(new Request(url(`/${groupId}/invite`), { method: "POST" }), ctx(groupId))).status).toBe(403);
    expect((await leaveRoute.POST(new Request(url(`/${groupId}/leave`), { method: "POST" }), ctx(groupId))).status).toBe(204);
    signInAs(memberId);
    expect((await invite.POST(new Request(url(`/${groupId}/invite`), { method: "POST" }), ctx(groupId))).status).toBe(201);
  });

  it("TC-119: refuses a hand-over to yourself, to an outsider, or by a non-admin", async () => {
    signInAs(adminId);
    expect((await transfer(groupId, adminId)).status).toBe(400);
    expect((await transfer(groupId, outsiderId)).status).toBe(404);
    expect((await transfer(groupId, "not-an-id")).status).toBe(400);
    expect(await roleOf(groupId, adminId)).toBe(GroupMemberRole.ADMIN);

    signInAs(memberId);
    expect((await transfer(groupId, memberId)).status).toBe(403);
    signInAs(outsiderId);
    expect((await transfer(groupId, outsiderId)).status).toBe(404);
    expect(await testDb.groupMember.count({ where: { groupId, role: GroupMemberRole.ADMIN } })).toBe(1);
  });

  it("keeps the admin when the hand-over fails half way", async () => {
    signInAs(adminId);
    await transfer(groupId, outsiderId);
    expect(await roleOf(groupId, adminId)).toBe(GroupMemberRole.ADMIN);
  });
});

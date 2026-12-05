import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const memberRoute = await import("@/app/api/v1/groups/[id]/members/[userId]/route");
const leaveRoute = await import("@/app/api/v1/groups/[id]/leave/route");
const detail = await import("@/app/api/v1/groups/[id]/route");
const invite = await import("@/app/api/v1/groups/[id]/invite/route");
const join = await import("@/app/api/v1/groups/join/route");

const adminId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000001";
const memberId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000002";
const otherMemberId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000003";
const outsiderId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000004";

const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const ctx = (id: string, userId?: string) => ({ params: Promise.resolve({ id, userId }) }) as never;
const url = (path: string) => `http://localhost/api/v1/groups${path}`;
const remove = (groupId: string, userId: string) =>
  memberRoute.DELETE(new Request(url(`/${groupId}/members/${userId}`), { method: "DELETE" }), ctx(groupId, userId));
const leave = (groupId: string) => leaveRoute.POST(new Request(url(`/${groupId}/leave`), { method: "POST" }), ctx(groupId));
const open = (groupId: string) => detail.GET(new Request(url(`/${groupId}`)), ctx(groupId));
const memberCount = () => testDb.groupMember.count({ where: { groupId } });

let groupId: string;
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  for (const [id, name] of [[adminId, "Admin"], [memberId, "Member One"], [otherMemberId, "Member Two"], [outsiderId, "Outsider"]]) {
    await makeUser({ id, email: `${id}@khi.iba.edu.pk`, name });
  }
  const group = await testDb.group.create({
    data: {
      name: "Study Circle",
      type: GroupType.STUDY,
      members: {
        create: [{ userId: adminId, role: GroupMemberRole.ADMIN }, { userId: memberId }, { userId: otherMemberId }],
      },
    },
  });
  groupId = group.id;
});
afterAll(() => testDb.$disconnect());

describe("removing members (FR5.4)", () => {
  it("TC-112: the admin removes a member, who then loses access", async () => {
    signInAs(adminId);
    expect((await remove(groupId, memberId)).status).toBe(204);
    expect(await memberCount()).toBe(2);
    signInAs(memberId);
    expect((await open(groupId)).status).toBe(404);
    signInAs(otherMemberId);
    expect((await open(groupId)).status).toBe(200);
  });

  it("TC-113: only the admin can remove, and not themselves or someone outside the group", async () => {
    signInAs(memberId);
    expect((await remove(groupId, otherMemberId)).status).toBe(403);
    signInAs(outsiderId);
    expect((await remove(groupId, otherMemberId)).status).toBe(404);
    signInAs(adminId);
    expect((await remove(groupId, adminId)).status).toBe(400);
    expect((await remove(groupId, outsiderId)).status).toBe(404);
    expect((await remove(groupId, "not-an-id")).status).toBe(404);
    expect(await memberCount()).toBe(3);
  });

  it("a removed member needs a new link to come back", async () => {
    signInAs(adminId);
    const made = await invite.POST(new Request(url(`/${groupId}/invite`), { method: "POST" }), ctx(groupId));
    const token = (await made.json()).data.url.split("/").pop();
    await remove(groupId, memberId);
    signInAs(memberId);
    expect((await open(groupId)).status).toBe(404);
    const back = await join.POST(new Request(url("/join"), { method: "POST", body: JSON.stringify({ token }) }), {});
    expect(back.status).toBe(200);
    expect((await open(groupId)).status).toBe(200);
  });
});

describe("leaving a group (FR5.4, FR5.5)", () => {
  it("TC-114: a member leaves and loses access", async () => {
    signInAs(memberId);
    expect((await leave(groupId)).status).toBe(204);
    expect(await memberCount()).toBe(2);
    expect((await open(groupId)).status).toBe(404);
    // Leaving again is refused: they are no longer in the group
    expect((await leave(groupId)).status).toBe(404);
  });

  it("TC-115: the admin cannot leave, so the group is never left without an admin", async () => {
    signInAs(adminId);
    const res = await leave(groupId);
    expect(res.status).toBe(409);
    expect((await res.json()).error.message).toMatch(/Hand the admin role/);
    expect(await testDb.groupMember.count({ where: { groupId, role: GroupMemberRole.ADMIN } })).toBe(1);
  });

  it("a signed-out visitor or an outsider cannot leave", async () => {
    signInAs(null);
    expect((await leave(groupId)).status).toBe(401);
    signInAs(outsiderId);
    expect((await leave(groupId)).status).toBe(404);
  });
});

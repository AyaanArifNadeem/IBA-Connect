import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const groups = await import("@/app/api/v1/groups/route");
const groupById = await import("@/app/api/v1/groups/[id]/route");
const directory = await import("@/app/api/v1/members/route");

const adminId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000001";
const memberId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000002";
const outsiderId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000003";
const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const getGroup = (id: string) => groupById.GET(new Request(`http://localhost/api/v1/groups/${id}`), ctx(id));

let groupId: string;
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  await makeUser({ id: adminId, email: `${adminId}@khi.iba.edu.pk`, name: "Admin Person" });
  await makeUser({ id: memberId, email: `${memberId}@khi.iba.edu.pk`, name: "Plain Member" });
  await makeUser({ id: outsiderId, email: `${outsiderId}@khi.iba.edu.pk`, name: "Outsider" });
  const group = await testDb.group.create({
    data: {
      name: "Secret Study Circle",
      type: GroupType.STUDY,
      members: { create: [{ userId: adminId, role: GroupMemberRole.ADMIN }, { userId: memberId }] },
    },
  });
  groupId = group.id;
});
afterAll(() => testDb.$disconnect());

describe("GET /api/v1/groups (FR5.1, US5.1)", () => {
  it("TC-099: lists only the groups the member is in", async () => {
    await testDb.group.create({
      data: { name: "Other Circle", type: GroupType.PROJECT, members: { create: { userId: outsiderId, role: GroupMemberRole.ADMIN } } },
    });
    signInAs(memberId);
    const body = (await (await groups.GET(new Request("http://localhost/api/v1/groups"), {})).json()).data;
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ id: groupId, name: "Secret Study Circle", role: "MEMBER", memberCount: 2 });

    signInAs(outsiderId);
    const mine = (await (await groups.GET(new Request("http://localhost/api/v1/groups"), {})).json()).data;
    expect(mine.map((g: { name: string }) => g.name)).toEqual(["Other Circle"]);
  });

  it("does not list a deleted group", async () => {
    await testDb.group.update({ where: { id: groupId }, data: { deletedAt: new Date() } });
    signInAs(memberId);
    expect((await (await groups.GET(new Request("http://localhost/api/v1/groups"), {})).json()).data).toEqual([]);
  });
});

describe("GET /api/v1/groups/{id} (FR5.3, US5.4)", () => {
  it("TC-101: a member sees the group and its members", async () => {
    signInAs(memberId);
    const res = await getGroup(groupId);
    expect(res.status).toBe(200);
    const body = (await res.json()).data;
    expect(body).toMatchObject({ id: groupId, name: "Secret Study Circle", role: "MEMBER" });
    expect(body.members.map((m: { name: string; role: string }) => [m.name, m.role])).toEqual([
      ["Admin Person", "ADMIN"],
      ["Plain Member", "MEMBER"],
    ]);
    expect(JSON.stringify(body)).not.toContain("@");
  });

  it("TC-102: a non-member is refused, the same as for a group that does not exist", async () => {
    signInAs(outsiderId);
    const refused = await getGroup(groupId);
    expect(refused.status).toBe(404);
    const missing = await getGroup("8a1f7c2e-5b3d-4e6f-9a0b-0000000000ff");
    expect(missing.status).toBe(404);
    expect(await refused.json()).toEqual(await missing.json());
    expect((await getGroup("not-a-uuid")).status).toBe(404);

    signInAs(null);
    expect((await getGroup(groupId)).status).toBe(401);
  });

  it("refuses everyone once the group is deleted", async () => {
    await testDb.group.update({ where: { id: groupId }, data: { deletedAt: new Date() } });
    signInAs(adminId);
    expect((await getGroup(groupId)).status).toBe(404);
  });
});

describe("groups stay out of the directory (US5.4)", () => {
  it("TC-103: searching for a group's name finds no group", async () => {
    signInAs(outsiderId);
    const res = await directory.GET(new Request("http://localhost/api/v1/members?q=Secret%20Study%20Circle"), {});
    const body = (await res.json()).data;
    expect(body.total).toBe(0);
    expect(JSON.stringify(body)).not.toContain("Secret Study Circle");
  });
});

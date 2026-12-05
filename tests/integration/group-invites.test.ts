import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType, UserStatus } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const invite = await import("@/app/api/v1/groups/[id]/invite/route");
const join = await import("@/app/api/v1/groups/join/route");
const members = await import("@/app/api/v1/groups/[id]/members/route");
const candidates = await import("@/app/api/v1/groups/[id]/candidates/route");
const detail = await import("@/app/api/v1/groups/[id]/route");

const adminId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000001";
const memberId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000002";
const joinerId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000003";
const otherId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000004";

type As = string | null | { id: string; verified: false };
const signInAs = (who: As) => {
  if (who === null) return auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
  const id = typeof who === "string" ? who : who.id;
  const verified = typeof who === "string";
  auth.getUser.mockResolvedValue({
    data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: verified ? "2026-11-01T00:00:00Z" : null } },
    error: null,
  });
};
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const url = (path: string) => `http://localhost/api/v1/groups${path}`;
const makeLink = (groupId: string) => invite.POST(new Request(url(`/${groupId}/invite`), { method: "POST" }), ctx(groupId));
const revokeLink = (groupId: string) => invite.DELETE(new Request(url(`/${groupId}/invite`), { method: "DELETE" }), ctx(groupId));
const joinWith = (token: string) => join.POST(new Request(url("/join"), { method: "POST", body: JSON.stringify({ token }) }), {});
const tokenOf = (link: string) => link.split("/").pop()!;
const linkFor = async (groupId: string) => {
  signInAs(adminId);
  const res = await makeLink(groupId);
  expect(res.status).toBe(201);
  return (await res.json()).data as { url: string; expiresAt: string };
};
const addDirect = (groupId: string, userId: string) =>
  members.POST(new Request(url(`/${groupId}/members`), { method: "POST", body: JSON.stringify({ userId }) }), ctx(groupId));
const search = (groupId: string, q: string) => candidates.GET(new Request(url(`/${groupId}/candidates?q=${encodeURIComponent(q)}`)), ctx(groupId));

let groupId: string;
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  await makeUser({ id: adminId, email: `${adminId}@khi.iba.edu.pk`, name: "Admin Person" });
  await makeUser({ id: memberId, email: `${memberId}@khi.iba.edu.pk`, name: "Plain Member" });
  await makeUser({ id: joinerId, email: `${joinerId}@khi.iba.edu.pk`, name: "Joiner Person" });
  await makeUser({ id: otherId, email: `${otherId}@khi.iba.edu.pk`, name: "Other Person" });
  const group = await testDb.group.create({
    data: {
      name: "Study Circle",
      type: GroupType.STUDY,
      members: { create: [{ userId: adminId, role: GroupMemberRole.ADMIN }, { userId: memberId }] },
    },
  });
  groupId = group.id;
});
afterAll(() => testDb.$disconnect());

describe("invite links (FR5.2, US5.2, US5.3)", () => {
  it("TC-104: the admin makes a link and a signed-in member joins with it", async () => {
    const { url: link, expiresAt } = await linkFor(groupId);
    expect(link).toMatch(/\/groups\/join\/[\w-]{40,}$/);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect((await testDb.group.findUniqueOrThrow({ where: { id: groupId } })).inviteToken).toBe(tokenOf(link));

    signInAs(joinerId);
    const res = await joinWith(tokenOf(link));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ groupId, joined: true });
    expect(await testDb.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: joinerId } } })).toMatchObject({ role: "MEMBER" });

    // Joining again changes nothing
    expect((await (await joinWith(tokenOf(link))).json()).data.joined).toBe(false);
    expect(await testDb.groupMember.count({ where: { groupId } })).toBe(3);
  });

  it("TC-105: a made-up link is refused", async () => {
    signInAs(joinerId);
    const res = await joinWith("x".repeat(43));
    expect(res.status).toBe(404);
    expect((await res.json()).error.message).toMatch(/not valid/);
    expect(await testDb.groupMember.count({ where: { groupId } })).toBe(2);
  });

  it("TC-106: a new link stops the old one", async () => {
    const first = await linkFor(groupId);
    const second = await linkFor(groupId);
    expect(tokenOf(second.url)).not.toBe(tokenOf(first.url));

    signInAs(joinerId);
    expect((await joinWith(tokenOf(first.url))).status).toBe(404);
    expect((await joinWith(tokenOf(second.url))).status).toBe(200);
  });

  it("TC-107: a turned-off link is refused", async () => {
    const { url: link } = await linkFor(groupId);
    signInAs(adminId);
    expect((await revokeLink(groupId)).status).toBe(204);
    expect(await testDb.group.findUniqueOrThrow({ where: { id: groupId } })).toMatchObject({ inviteToken: null, inviteExpiresAt: null });

    signInAs(joinerId);
    expect((await joinWith(tokenOf(link))).status).toBe(404);
  });

  it("refuses an expired link and a link to a deleted group", async () => {
    const { url: link } = await linkFor(groupId);
    await testDb.group.update({ where: { id: groupId }, data: { inviteExpiresAt: new Date(Date.now() - 1000) } });
    signInAs(joinerId);
    expect((await joinWith(tokenOf(link))).status).toBe(404);

    await testDb.group.update({ where: { id: groupId }, data: { inviteExpiresAt: new Date(Date.now() + 60_000), deletedAt: new Date() } });
    expect((await joinWith(tokenOf(link))).status).toBe(404);
  });

  it("TC-108: only a signed-in, verified member can join", async () => {
    const { url: link } = await linkFor(groupId);
    signInAs(null);
    expect((await joinWith(tokenOf(link))).status).toBe(401);
    signInAs({ id: joinerId, verified: false });
    expect((await joinWith(tokenOf(link))).status).toBe(403);
    await testDb.user.update({ where: { id: joinerId }, data: { status: UserStatus.SUSPENDED } });
    signInAs(joinerId);
    expect((await joinWith(tokenOf(link))).status).toBe(403);
    expect(await testDb.groupMember.count({ where: { groupId } })).toBe(2);
  });

  it("TC-109: only the group admin can make or turn off a link", async () => {
    signInAs(memberId);
    expect((await makeLink(groupId)).status).toBe(403);
    expect((await revokeLink(groupId)).status).toBe(403);
    signInAs(joinerId);
    expect((await makeLink(groupId)).status).toBe(404);
    expect((await testDb.group.findUniqueOrThrow({ where: { id: groupId } })).inviteToken).toBeNull();
  });

  it("TC-133: the admin can see the same link again any time, and members never see it", async () => {
    const { url: link } = await linkFor(groupId);
    const get = () => detail.GET(new Request(url(`/${groupId}`)), ctx(groupId));
    signInAs(adminId);
    expect((await (await get()).json()).data.invite).toMatchObject({ active: true, url: link });
    expect((await (await get()).json()).data.invite.url).toBe(link);
    signInAs(memberId);
    const asMember = await (await get()).text();
    expect(JSON.parse(asMember).data.invite).toBeUndefined();
    expect(asMember).not.toContain(tokenOf(link));

    // Regenerate changes the link the admin sees; Revoke removes it
    signInAs(adminId);
    const next = await linkFor(groupId);
    expect((await (await get()).json()).data.invite.url).toBe(next.url);
    expect(next.url).not.toBe(link);
    await revokeLink(groupId);
    expect((await (await get()).json()).data.invite).toEqual({ active: false, url: null, expiresAt: null });
  });
});

describe("adding members directly (FR5.2, US5.2)", () => {
  it("TC-110: the admin finds a member by name and adds them", async () => {
    signInAs(adminId);
    const found = (await (await search(groupId, "Joiner")).json()).data;
    expect(found).toEqual([expect.objectContaining({ id: joinerId, name: "Joiner Person" })]);
    // People already in the group are not offered
    expect((await (await search(groupId, "Plain")).json()).data).toEqual([]);

    const res = await addDirect(groupId, joinerId);
    expect(res.status).toBe(201);
    expect(await testDb.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: joinerId } } })).toMatchObject({ role: "MEMBER" });
  });

  it("TC-111: refuses people who cannot be added", async () => {
    signInAs(adminId);
    expect((await addDirect(groupId, memberId)).status).toBe(409);
    expect((await addDirect(groupId, "8a1f7c2e-5b3d-4e6f-9a0b-0000000000ff")).status).toBe(404);
    expect((await addDirect(groupId, "not-an-id")).status).toBe(400);

    await testDb.user.update({ where: { id: joinerId }, data: { status: UserStatus.SUSPENDED } });
    expect((await addDirect(groupId, joinerId)).status).toBe(404);
    await testDb.user.update({ where: { id: otherId }, data: { profileCompletedAt: null } });
    expect((await addDirect(groupId, otherId)).status).toBe(404);
    expect(await testDb.groupMember.count({ where: { groupId } })).toBe(2);
  });

  it("does not add someone who blocked the admin, or whom the admin blocked", async () => {
    await testDb.block.create({ data: { blockerId: joinerId, blockedId: adminId } });
    await testDb.block.create({ data: { blockerId: adminId, blockedId: otherId } });
    signInAs(adminId);
    expect((await addDirect(groupId, joinerId)).status).toBe(404);
    expect((await addDirect(groupId, otherId)).status).toBe(404);
    expect((await (await search(groupId, "Person")).json()).data).toEqual([]);
  });

  it("only the group admin can add or search", async () => {
    signInAs(memberId);
    expect((await addDirect(groupId, joinerId)).status).toBe(403);
    expect((await search(groupId, "Joiner")).status).toBe(403);
    signInAs(otherId);
    expect((await addDirect(groupId, joinerId)).status).toBe(404);
    expect((await search(groupId, "Joiner")).status).toBe(404);
  });

  it("asks for at least two letters when searching", async () => {
    signInAs(adminId);
    expect((await search(groupId, "J")).status).toBe(400);
  });
});

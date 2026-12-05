import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role, UserStatus } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const reinstateRoute = await import("@/app/api/v1/admin/members/[id]/reinstate/route");
const listRoute = await import("@/app/api/v1/admin/suspended-members/route");
const auditRoute = await import("@/app/api/v1/admin/audit-log/route");
const groupsRoute = await import("@/app/api/v1/groups/route");

const adminId = "7d1f7c2e-0000-4000-8000-000000000001";
const suspendedId = "7d1f7c2e-0000-4000-8000-000000000002";
const activeId = "7d1f7c2e-0000-4000-8000-000000000003";
const studentId = "7d1f7c2e-0000-4000-8000-000000000004";

const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const reinstate = (id: string) => reinstateRoute.POST(new Request("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id }) } as never);
const suspended = async () => (await (await listRoute.GET(new Request("http://localhost/x"), {})).json()).data as { id: string; name: string }[];
const status = async (id: string) => (await testDb.user.findUniqueOrThrow({ where: { id } })).status;

beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  await makeUser({ id: adminId, email: `${adminId}@khi.iba.edu.pk`, name: "Admin Person", role: Role.ADMIN });
  await makeUser({ id: suspendedId, email: `${suspendedId}@khi.iba.edu.pk`, name: "Suspended Person", status: UserStatus.SUSPENDED });
  await makeUser({ id: activeId, email: `${activeId}@khi.iba.edu.pk`, name: "Active Person" });
  await makeUser({ id: studentId, email: `${studentId}@khi.iba.edu.pk`, name: "Student Person" });
  signInAs(adminId);
});
afterAll(() => testDb.$disconnect());

describe("reinstating a suspended member (FR8.2, US8.2, FR8.4)", () => {
  it("TC-154: the admin sees suspended members and reinstates one, who can use the app again; the action is audited", async () => {
    expect((await suspended()).map((m) => m.name)).toEqual(["Suspended Person"]);

    // Suspended: refused everywhere
    signInAs(suspendedId);
    expect((await groupsRoute.GET(new Request("http://localhost/x"), {})).status).toBe(403);

    signInAs(adminId);
    expect((await reinstate(suspendedId)).status).toBe(204);
    expect(await status(suspendedId)).toBe(UserStatus.ACTIVE);
    expect(await suspended()).toEqual([]);

    signInAs(suspendedId);
    expect((await groupsRoute.GET(new Request("http://localhost/x"), {})).status).toBe(200);

    signInAs(adminId);
    const log = (await (await auditRoute.GET(new Request("http://localhost/x"), {})).json()).data;
    expect(log.actions[0]).toMatchObject({ action: "member.reinstate", admin: "Admin Person", targetType: "user", targetId: suspendedId });
  });

  it("TC-155: refuses a member who is not suspended, an unknown member, and a bad ID; nothing is recorded", async () => {
    expect((await reinstate(activeId)).status).toBe(409);
    expect((await reinstate("7d1f7c2e-0000-4000-8000-0000000000ff")).status).toBe(404);
    expect((await reinstate("not-an-id")).status).toBe(404);
    await testDb.user.update({ where: { id: suspendedId }, data: { deletedAt: new Date() } });
    expect((await reinstate(suspendedId)).status).toBe(404);
    expect(await testDb.adminAction.count()).toBe(0);
    // A second click on the same member does nothing more
    await testDb.user.update({ where: { id: suspendedId }, data: { deletedAt: null } });
    expect((await reinstate(suspendedId)).status).toBe(204);
    expect((await reinstate(suspendedId)).status).toBe(409);
    expect(await testDb.adminAction.count({ where: { action: "member.reinstate" } })).toBe(1);
  });

  it("TC-156: only admins can reinstate or list suspended members", async () => {
    signInAs(studentId);
    expect((await reinstate(suspendedId)).status).toBe(403);
    expect((await listRoute.GET(new Request("http://localhost/x"), {})).status).toBe(403);
    signInAs(suspendedId);
    expect((await reinstate(suspendedId)).status).toBe(403);
    signInAs(null);
    expect((await reinstate(suspendedId)).status).toBe(401);
    expect(await status(suspendedId)).toBe(UserStatus.SUSPENDED);
    expect(await testDb.adminAction.count()).toBe(0);
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const { POST } = await import("@/app/api/v1/groups/route");
const memberId = "8a1f7c2e-5b3d-4e6f-9a0b-1c2d3e4f5a6b";
const signIn = () =>
  auth.getUser.mockResolvedValue({
    data: { user: { id: memberId, email: "m@khi.iba.edu.pk", email_confirmed_at: "2026-11-01T00:00:00Z" } },
    error: null,
  });
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/v1/groups", { method: "POST", body: JSON.stringify(body) }), {});

beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  await makeUser({ id: memberId, email: "m@khi.iba.edu.pk" });
  signIn();
});
afterAll(() => testDb.$disconnect());

describe("POST /api/v1/groups (FR5.1, US5.1)", () => {
  it("creates either type without a prior connection or shared course and makes the creator admin", async () => {
    const res = await post({ name: "Database Study Circle", type: "STUDY", description: "Weekly review" });
    expect(res.status).toBe(201);
    const body = (await res.json()).data;
    expect(body).toMatchObject({ name: "Database Study Circle", type: GroupType.STUDY, description: "Weekly review", role: GroupMemberRole.ADMIN });

    const saved = await testDb.group.findUniqueOrThrow({ where: { id: body.id }, include: { members: true } });
    expect(saved.members).toHaveLength(1);
    expect(saved.members[0]).toMatchObject({ userId: memberId, role: GroupMemberRole.ADMIN });
    expect(await testDb.connection.count()).toBe(0);
    expect(await testDb.userCourse.count()).toBe(0);
  });

  it("accepts a project label and trims the group name", async () => {
    const res = await post({ name: "  Capstone Team  ", type: "PROJECT" });
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({ name: "Capstone Team", type: GroupType.PROJECT, description: null });
  });

  it("rejects empty names and unsupported type labels", async () => {
    const emptyName = await post({ name: "  ", type: "STUDY" });
    expect(emptyName.status).toBe(400);
    expect((await emptyName.json()).error.details[0].path).toBe("name");

    const invalidType = await post({ name: "Group", type: "COURSE" });
    expect(invalidType.status).toBe(400);
    expect((await invalidType.json()).error.details[0].path).toBe("type");
  });

  it("requires a signed-in verified member", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await post({ name: "Group", type: "STUDY" })).status).toBe(401);
  });
});

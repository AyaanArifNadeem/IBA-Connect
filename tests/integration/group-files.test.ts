import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole, GroupType } from "@/lib/generated/prisma/enums";
import { FILE_MAX_BYTES } from "@/lib/storage/file-check";
import { docx, exe, makeZip, pdf, png } from "../support/files";
import { makeUser, resetDatabase, testDb } from "./helpers";

const auth = { getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

// Storage is replaced by a map: "uploading" is putting bytes in the map under the path the server chose.
const objects = new Map<string, Uint8Array>();
const removed: string[] = [];
vi.mock("@/lib/storage/group-files", () => ({
  GROUP_FILE_BUCKET: "group-files",
  createUploadTarget: async () => ({ token: "upload-token" }),
  readObject: async (path: string) => objects.get(path) ?? null,
  removeObject: async (path: string) => {
    removed.push(path);
    objects.delete(path);
  },
  createDownloadLink: async (path: string, name: string) => `https://storage.test/signed/${path}?download=${encodeURIComponent(name)}&token=t`,
}));

const filesRoute = await import("@/app/api/v1/groups/[id]/files/route");
const completeRoute = await import("@/app/api/v1/groups/[id]/files/[fileId]/complete/route");
const downloadRoute = await import("@/app/api/v1/groups/[id]/files/[fileId]/download/route");
const fileRoute = await import("@/app/api/v1/groups/[id]/files/[fileId]/route");

const adminId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000001";
const memberId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000002";
const otherId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000003";
const outsiderId = "8a1f7c2e-5b3d-4e6f-9a0b-000000000004";

const signInAs = (id: string | null) =>
  auth.getUser.mockResolvedValue(
    id ? { data: { user: { id, email: `${id}@khi.iba.edu.pk`, email_confirmed_at: "2026-11-01T00:00:00Z" } }, error: null } : { data: { user: null }, error: null },
  );
const ctx = (id: string, fileId?: string) => ({ params: Promise.resolve({ id, fileId }) }) as never;
const base = (g: string) => `http://localhost/api/v1/groups/${g}/files`;
const start = (g: string, body: unknown) => filesRoute.POST(new Request(base(g), { method: "POST", body: JSON.stringify(body) }), ctx(g));
const list = (g: string) => filesRoute.GET(new Request(base(g)), ctx(g));
const complete = (g: string, f: string) => completeRoute.POST(new Request(`${base(g)}/${f}/complete`, { method: "POST" }), ctx(g, f));
const download = (g: string, f: string) => downloadRoute.GET(new Request(`${base(g)}/${f}/download`), ctx(g, f));
const del = (g: string, f: string) => fileRoute.DELETE(new Request(`${base(g)}/${f}`, { method: "DELETE" }), ctx(g, f));

/** The whole upload as a browser does it: start, put the bytes in storage, complete. */
async function upload(g: string, name: string, bytes: Uint8Array) {
  const started = await start(g, { name, size: bytes.length });
  if (started.status !== 201) return { started };
  const target = (await started.json()).data as { id: string; path: string };
  objects.set(target.path, bytes);
  return { started, target, done: await complete(g, target.id) };
}

let groupId: string;
beforeEach(async () => {
  await resetDatabase();
  auth.getUser.mockReset();
  objects.clear();
  removed.length = 0;
  for (const [id, name] of [[adminId, "Admin"], [memberId, "Member One"], [otherId, "Member Two"], [outsiderId, "Outsider"]]) {
    await makeUser({ id, email: `${id}@khi.iba.edu.pk`, name });
  }
  const group = await testDb.group.create({
    data: { name: "Study Circle", type: GroupType.STUDY, members: { create: [{ userId: adminId, role: GroupMemberRole.ADMIN }, { userId: memberId }, { userId: otherId }] } },
  });
  groupId = group.id;
});
afterAll(() => testDb.$disconnect());

describe("uploading files (FR6.1, US6.1, US6.2)", () => {
  it("TC-122: a member uploads a PDF, DOCX and image, and they appear with uploader and date", async () => {
    signInAs(memberId);
    for (const [name, bytes] of [["notes.pdf", pdf()], ["slides.docx", docx()], ["diagram.PNG", png()]] as const) {
      const { done } = await upload(groupId, name, bytes);
      expect(done!.status).toBe(200);
    }
    const files = (await (await list(groupId)).json()).data;
    expect(files).toHaveLength(3);
    expect(files[0]).toMatchObject({ uploadedBy: "Member One", canDelete: true });
    expect(files.map((f: { name: string }) => f.name).sort()).toEqual(["diagram.PNG", "notes.pdf", "slides.docx"]);
    expect(Date.parse(files[0].createdAt)).not.toBeNaN();
  });

  it("TC-123: refuses a file whose name or size is not allowed, before any upload", async () => {
    signInAs(memberId);
    for (const name of ["setup.exe", "archive.zip", "script.js", "noextension"]) {
      const res = await start(groupId, { name, size: 1000 });
      expect(res.status).toBe(400);
      expect((await res.json()).error.message).toMatch(/PDF, DOCX, PPTX/);
    }
    const tooBig = await start(groupId, { name: "huge.pdf", size: FILE_MAX_BYTES + 1 });
    expect(tooBig.status).toBe(400);
    expect(JSON.stringify(await tooBig.json())).toMatch(/25 MB/);
    expect((await start(groupId, { name: "empty.pdf", size: 0 })).status).toBe(400);
    expect(await testDb.groupFile.count()).toBe(0);
  });

  it("TC-124: refuses and deletes a renamed program or archive, by its real content", async () => {
    signInAs(memberId);
    const renamedExe = await upload(groupId, "homework.pdf", exe());
    expect(renamedExe.done!.status).toBe(400);
    expect((await renamedExe.done!.json()).error.message).toMatch(/not a real PDF/);
    expect(removed).toContain(renamedExe.target!.path);

    const zipAsDocx = await upload(groupId, "report.docx", makeZip(["a.txt", "b.txt"]));
    expect(zipAsDocx.done!.status).toBe(400);
    const pdfAsDocx = await upload(groupId, "wrong.docx", pdf());
    expect(pdfAsDocx.done!.status).toBe(400);
    const macro = await upload(groupId, "macro.docx", makeZip(["[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"]));
    expect(macro.done!.status).toBe(400);

    expect(await testDb.groupFile.count()).toBe(0);
    expect(objects.size).toBe(0);
    expect((await (await list(groupId)).json()).data).toEqual([]);
  });

  it("refuses an upload that was never sent, and a file that grew past the limit", async () => {
    signInAs(memberId);
    const started = await start(groupId, { name: "notes.pdf", size: 100 });
    const id = (await started.json()).data.id;
    const missing = await complete(groupId, id);
    expect(missing.status).toBe(400);
    expect(await testDb.groupFile.count()).toBe(0);

    const big = new Uint8Array(FILE_MAX_BYTES + 1);
    big.set(pdf());
    // Announced as small, but really too big
    const s2 = await start(groupId, { name: "liar.pdf", size: 100 });
    const t2 = (await s2.json()).data;
    objects.set(t2.path, big);
    expect((await complete(groupId, t2.id)).status).toBe(400);
  });

  it("does not list a file until its content has been checked", async () => {
    signInAs(memberId);
    await start(groupId, { name: "pending.pdf", size: 100 });
    expect((await (await list(groupId)).json()).data).toEqual([]);
  });

  it("only the person who started an upload can complete it", async () => {
    signInAs(memberId);
    const started = await start(groupId, { name: "notes.pdf", size: 100 });
    const target = (await started.json()).data;
    objects.set(target.path, pdf());
    signInAs(otherId);
    expect((await complete(groupId, target.id)).status).toBe(404);
    signInAs(memberId);
    expect((await complete(groupId, target.id)).status).toBe(200);
  });
});

describe("only members reach the files (FR5.3, FR6.2, US5.4, US6.3)", () => {
  it("TC-125: a member lists and downloads through a short-lived signed link", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());
    signInAs(otherId);
    const res = await download(groupId, target!.id);
    expect(res.status).toBe(200);
    const data = (await res.json()).data;
    expect(data.url).toContain("https://storage.test/signed/");
    expect(data.url).toContain("download=notes.pdf");
    expect(data.expiresInSeconds).toBe(60);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("TC-126: a non-member, a removed member and a signed-out visitor are refused", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());

    signInAs(outsiderId);
    for (const res of [await list(groupId), await download(groupId, target!.id), await start(groupId, { name: "a.pdf", size: 10 }), await complete(groupId, target!.id), await del(groupId, target!.id)]) {
      expect(res.status).toBe(404);
    }
    signInAs(null);
    expect((await list(groupId)).status).toBe(401);
    expect((await download(groupId, target!.id)).status).toBe(401);

    await testDb.groupMember.delete({ where: { groupId_userId: { groupId, userId: memberId } } });
    signInAs(memberId);
    expect((await download(groupId, target!.id)).status).toBe(404);
    expect(await testDb.groupFile.count({ where: { deletedAt: null } })).toBe(1);
  });

  it("a file of another group is not found under this group's ID", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());
    const other = await testDb.group.create({ data: { name: "Other", type: GroupType.PROJECT, members: { create: { userId: memberId, role: GroupMemberRole.ADMIN } } } });
    expect((await download(other.id, target!.id)).status).toBe(404);
    expect((await del(other.id, target!.id)).status).toBe(404);
    expect((await download(groupId, "not-an-id")).status).toBe(404);
  });

  it("refuses everything once the group is deleted", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());
    await testDb.group.update({ where: { id: groupId }, data: { deletedAt: new Date() } });
    expect((await list(groupId)).status).toBe(404);
    expect((await download(groupId, target!.id)).status).toBe(404);
  });
});

describe("deleting files (FR6.3, US6.4)", () => {
  it("TC-127: the uploader deletes their file; it is soft deleted and no longer listed or downloadable", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());
    expect((await del(groupId, target!.id)).status).toBe(204);
    const saved = await testDb.groupFile.findUniqueOrThrow({ where: { id: target!.id } });
    expect(saved.deletedAt).not.toBeNull();
    expect((await (await list(groupId)).json()).data).toEqual([]);
    expect((await download(groupId, target!.id)).status).toBe(404);
  });

  it("TC-128: the group admin can delete anyone's file", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());
    signInAs(adminId);
    const files = (await (await list(groupId)).json()).data;
    expect(files[0].canDelete).toBe(true);
    expect((await del(groupId, target!.id)).status).toBe(204);
  });

  it("TC-129: another member cannot delete the file", async () => {
    signInAs(memberId);
    const { target } = await upload(groupId, "notes.pdf", pdf());
    signInAs(otherId);
    expect((await (await list(groupId)).json()).data[0].canDelete).toBe(false);
    const res = await del(groupId, target!.id);
    expect(res.status).toBe(403);
    expect((await testDb.groupFile.findUniqueOrThrow({ where: { id: target!.id } })).deletedAt).toBeNull();
  });
});

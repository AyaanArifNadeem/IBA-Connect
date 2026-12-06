/* eslint-disable @typescript-eslint/no-explicit-any -- API responses are read loosely in these end-to-end checks */
/**
 * The Sprint 2 test cases (groups, files, reporting, admin actions) run against the real backend:
 * real database, real Supabase Storage (private "group-files" bucket) and the real sign-in route.
 * Throwaway accounts only; everything this file creates is removed in afterAll.
 * Each test title starts with the case IDs it covers; the "actual" annotation is what happened.
 */
import { type APIRequestContext, expect, request, test } from "@playwright/test";
import { actual, fresh, json } from "./api";
import { BASE_URL, DEMO, PASSWORD, TEMP, emailOf, freshIp, q, supabaseAdmin, type Login } from "./helpers";

test.describe.configure({ mode: "serial" });

const ids: Record<string, string> = {};
const created = { groups: [] as string[], reports: [] as string[] };
const state: Record<string, any> = {};
const startedAt = new Date();
const BUCKET = "group-files";

/** Sign in for this file (the earlier suite signs some accounts out, so saved sessions are not reused). */
const sessions = new Map<string, APIRequestContext>();
async function as(who: Login | "anon"): Promise<APIRequestContext> {
  const existing = sessions.get(who);
  if (existing) return existing;
  const ctx = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "x-forwarded-for": freshIp() } });
  if (who !== "anon") {
    const res = await ctx.post("/api/v1/auth/sign-in", { data: { email: emailOf(who), password: PASSWORD } });
    if (!res.ok()) throw new Error(`Sign-in failed for ${who}: ${res.status()}`);
  }
  sessions.set(who, ctx);
  return ctx;
}

const pdfBytes = () => Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
const exeBytes = () => Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

test.beforeAll(async () => {
  for (const [k, email] of Object.entries({ ...DEMO, ...TEMP })) {
    const [m] = await q(`select id from "User" where email = $1`, [email]);
    if (m) ids[k] = m.id;
  }
  // The earlier suite suspends this account; start from a normal, active member
  await q(`update "User" set status = 'ACTIVE', "deletedAt" = null where id = $1`, [ids.suspended]);
  await q(`delete from "Warning" where "userId" = $1`, [ids.suspended]);
});

test.afterAll(async () => {
  for (const ctx of sessions.values()) await ctx.dispose();
  sessions.clear();
  // Remove everything this file created, including its audit log entries and stored files
  for (const groupId of created.groups) {
    const files = await supabaseAdmin.storage.from(BUCKET).list(groupId);
    if (files.data?.length) await supabaseAdmin.storage.from(BUCKET).remove(files.data.map((f) => `${groupId}/${f.name}`));
  }
  await q(`delete from "AdminAction" where "createdAt" >= ($1::timestamptz at time zone 'UTC') and (("targetType" = 'report' and "targetId" = any($2::text[])) or ("targetType" = 'user' and "targetId" = $3))`, [
    startedAt.toISOString(),
    created.reports,
    ids.suspended ?? "",
  ]);
  await q(`delete from "Report" where id = any($1::uuid[])`, [created.reports]);
  await q(`delete from "Warning" where "userId" = $1`, [ids.suspended]);
  await q(`delete from "Group" where id = any($1::uuid[])`, [created.groups]);
});

// ---------------------------------------------------------------- F5 groups

test("TC-099 TC-101 TC-102 TC-103 create a group; only members see it; it is not in the directory", async () => {
  const tester = await as("tester");
  const res = await tester.post("/api/v1/groups", { data: { name: "E2E Secret Circle", type: "STUDY", description: "Real backend run" } });
  const body = await json(res);
  expect(res.status()).toBe(201);
  expect(body.data.role).toBe("ADMIN");
  state.groupId = body.data.id;
  created.groups.push(state.groupId);

  const mine = await json(await tester.get("/api/v1/groups"));
  expect(mine.data.map((g: any) => g.id)).toContain(state.groupId);

  const outsider = await as("third");
  const refused = await outsider.get(`/api/v1/groups/${state.groupId}`);
  const missing = await outsider.get(`/api/v1/groups/00000000-0000-4000-8000-000000000000`);
  expect(refused.status()).toBe(404);
  expect(missing.status()).toBe(404);
  const dir = await json(await outsider.get("/api/v1/members?q=Secret%20Circle"));
  expect(JSON.stringify(dir.data)).not.toContain("E2E Secret Circle");
  expect((await (await as("anon")).get(`/api/v1/groups/${state.groupId}`)).status()).toBe(401);
  actual(test.info(), `Group created (201, creator ADMIN). Listed for the creator; outsider got 404 (same as a missing group); signed out got 401; directory search for the group name returned no group.`);
});

test("TC-104 TC-106 TC-107 TC-108 TC-109 TC-133 invite link: join, regenerate, revoke, admin-only", async () => {
  const tester = await as("tester");
  const peer = await as("peer");
  const third = await as("third");

  expect((await peer.post(`/api/v1/groups/${state.groupId}/invite`)).status()).toBe(404);
  const first = await json(await tester.post(`/api/v1/groups/${state.groupId}/invite`));
  const token1 = String(first.data.url).split("/").pop()!;
  const joined = await json(await peer.post("/api/v1/groups/join", { data: { token: token1 } }));
  expect(joined.data).toEqual({ groupId: state.groupId, joined: true });
  expect((await json(await peer.post("/api/v1/groups/join", { data: { token: token1 } }))).data.joined).toBe(false);

  const detail = await json(await tester.get(`/api/v1/groups/${state.groupId}`));
  expect(detail.data.invite.url).toBe(first.data.url);
  const asPeer = await (await peer.get(`/api/v1/groups/${state.groupId}`)).text();
  expect(asPeer).not.toContain(token1);
  expect((await peer.post(`/api/v1/groups/${state.groupId}/invite`)).status()).toBe(403);

  const second = await json(await tester.post(`/api/v1/groups/${state.groupId}/invite`));
  const token2 = String(second.data.url).split("/").pop()!;
  expect(token2).not.toBe(token1);
  expect((await third.post("/api/v1/groups/join", { data: { token: token1 } })).status()).toBe(404);
  expect((await tester.delete(`/api/v1/groups/${state.groupId}/invite`)).status()).toBe(204);
  expect((await third.post("/api/v1/groups/join", { data: { token: token2 } })).status()).toBe(404);
  expect((await third.post("/api/v1/groups/join", { data: { token: "x".repeat(43) } })).status()).toBe(404);
  expect((await (await as("anon")).post("/api/v1/groups/join", { data: { token: token2 } })).status()).toBe(401);
  const members = await q(`select count(*)::int as n from "GroupMember" where "groupId" = $1`, [state.groupId]);
  expect(members[0].n).toBe(2);
  actual(test.info(), "Admin made a link; the peer joined (and joining twice changed nothing). Admin saw the same link again; the peer never got it. A new link killed the old one; a turned-off link, a made-up link and a signed-out join were all refused. Group has 2 members.");
});

// --------------------------------------------------------------- F6 files

test("TC-122 TC-125 a real PDF goes to private storage, is checked, listed and downloaded by a member only", async () => {
  const tester = await as("tester");
  const peer = await as("peer");
  const third = await as("third");
  const bytes = pdfBytes();

  const started = await json(await tester.post(`/api/v1/groups/${state.groupId}/files`, { data: { name: "real-notes.pdf", size: bytes.length } }));
  expect(started.data.bucket).toBe(BUCKET);
  state.fileId = started.data.id;
  const sent = await supabaseAdmin.storage.from(started.data.bucket).uploadToSignedUrl(started.data.path, started.data.token, bytes, { contentType: started.data.contentType });
  expect(sent.error).toBeNull();
  expect((await json(await peer.get(`/api/v1/groups/${state.groupId}/files`))).data).toEqual([]); // not listed until checked
  const done = await tester.post(`/api/v1/groups/${state.groupId}/files/${state.fileId}/complete`);
  expect(done.status()).toBe(200);

  const files = (await json(await peer.get(`/api/v1/groups/${state.groupId}/files`))).data;
  expect(files).toHaveLength(1);
  expect(files[0]).toMatchObject({ name: "real-notes.pdf", sizeBytes: bytes.length, mimeType: "application/pdf", canDelete: false });

  const link = await json(await peer.get(`/api/v1/groups/${state.groupId}/files/${state.fileId}/download`));
  expect(link.data.expiresInSeconds).toBe(60);
  const real = await fetch(link.data.url);
  expect(real.status).toBe(200);
  expect(Buffer.from(await real.arrayBuffer()).equals(bytes)).toBe(true);
  expect(real.headers.get("content-disposition") ?? "").toContain("real-notes.pdf");
  // The bucket is private: the plain object address does not work without the signed token
  const plain = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${started.data.path}`);
  expect(plain.status).toBeGreaterThanOrEqual(400);

  for (const res of [await third.get(`/api/v1/groups/${state.groupId}/files`), await third.get(`/api/v1/groups/${state.groupId}/files/${state.fileId}/download`)]) expect(res.status()).toBe(404);
  actual(test.info(), `Upload token used against the real bucket; file listed only after the check; peer downloaded the identical ${bytes.length} bytes through a 60 second signed link (Content-Disposition named the file); the public address of the private bucket was refused (${plain.status}); outsider got 404.`);
});

test("TC-123 TC-124 a renamed program and a too-big announcement are refused; the bad file is removed from storage", async () => {
  const tester = await as("tester");
  const refusedName = await tester.post(`/api/v1/groups/${state.groupId}/files`, { data: { name: "setup.exe", size: 100 } });
  expect(refusedName.status()).toBe(400);
  expect((await tester.post(`/api/v1/groups/${state.groupId}/files`, { data: { name: "huge.pdf", size: 25 * 1024 * 1024 + 1 } })).status()).toBe(400);

  const bytes = exeBytes();
  const started = await json(await tester.post(`/api/v1/groups/${state.groupId}/files`, { data: { name: "homework.pdf", size: bytes.length } }));
  const sent = await supabaseAdmin.storage.from(BUCKET).uploadToSignedUrl(started.data.path, started.data.token, bytes, { contentType: "application/pdf" });
  expect(sent.error).toBeNull();
  const done = await tester.post(`/api/v1/groups/${state.groupId}/files/${started.data.id}/complete`);
  const body = await json(done);
  expect(done.status()).toBe(400);
  expect(body.error?.message).toMatch(/not a real PDF/);
  // The bucket listing is the authority (a download can be served from a cache for a short while)
  const left = await supabaseAdmin.storage.from(BUCKET).list(state.groupId);
  expect((left.data ?? []).map((f) => `${state.groupId}/${f.name}`)).not.toContain(started.data.path);
  const rows = await q(`select count(*)::int as n from "GroupFile" where id = $1`, [started.data.id]);
  expect(rows[0].n).toBe(0);
  actual(test.info(), `setup.exe and a 25 MB + 1 announcement were refused before upload (400). A program renamed homework.pdf was uploaded to the real bucket, then refused (400 "${body.error?.message}"); the object was removed from storage and no database row is left.`);
});

test("TC-127 TC-129 only the uploader or the admin deletes; a deleted file cannot be downloaded", async () => {
  const tester = await as("tester");
  const peer = await as("peer");
  expect((await peer.delete(`/api/v1/groups/${state.groupId}/files/${state.fileId}`)).status()).toBe(403);
  expect((await tester.delete(`/api/v1/groups/${state.groupId}/files/${state.fileId}`)).status()).toBe(204);
  expect((await json(await peer.get(`/api/v1/groups/${state.groupId}/files`))).data).toEqual([]);
  expect((await peer.get(`/api/v1/groups/${state.groupId}/files/${state.fileId}/download`)).status()).toBe(404);
  const [row] = await q(`select "deletedAt" from "GroupFile" where id = $1`, [state.fileId]);
  expect(row.deletedAt).not.toBeNull();
  actual(test.info(), "Another member got 403; the uploader's delete returned 204; the file left the list, its download answered 404, and the row kept a deletedAt time (soft delete).");
});

// ------------------------------------------------------------ F5 group chat (US5.5)

test("TC-158 TC-159 TC-160 group chat: members talk, limits and unread count hold, outsiders are refused", async () => {
  const tester = await as("tester");
  const peer = await as("peer");
  const third = await as("third");
  const url = `/api/v1/groups/${state.groupId}/messages`;

  expect((await tester.post(url, { data: { body: "  Hello team from the real backend  " } })).status()).toBe(201);
  expect((await tester.post(url, { data: { body: "   " } })).status()).toBe(400);
  const tooLong = await tester.post(url, { data: { body: "x".repeat(2001) } });
  expect(tooLong.status()).toBe(400);
  expect((await tester.post(url, { data: { body: "x".repeat(2000) } })).status()).toBe(201);

  // The peer has two unread messages on My groups, then none after opening the chat
  const unread = async () => ((await json(await peer.get("/api/v1/groups"))).data as any[]).find((g) => g.id === state.groupId)?.unread;
  expect(await unread()).toBe(2);
  const list = (await json(await peer.get(url))).data as any[];
  expect(list.map((m) => m.senderName)).toEqual(["E2E Tester", "E2E Tester"]);
  expect(list[0]).toMatchObject({ body: "Hello team from the real backend", mine: false, hidden: false });
  expect(await unread()).toBe(0);

  // Polling returns only newer messages
  const after = encodeURIComponent(list[1].sentAt);
  expect((await json(await peer.get(`${url}?after=${after}`))).data).toEqual([]);
  expect((await peer.post(url, { data: { body: "Thanks, glad to be here" } })).status()).toBe(201);
  const polled = (await json(await tester.get(`${url}?after=${after}`))).data as any[];
  expect(polled.map((m) => m.body)).toEqual(["Thanks, glad to be here"]);

  // Not a member: 404, the same as a group that does not exist; signed out: 401
  expect((await third.get(url)).status()).toBe(404);
  expect((await third.post(url, { data: { body: "let me in" } })).status()).toBe(404);
  expect((await (await as("anon")).get(url)).status()).toBe(401);
  const stored = await q(`select count(*)::int as n from "GroupMessage" where "groupId" = $1`, [state.groupId]);
  expect(stored[0].n).toBe(3);
  actual(test.info(), "Messages sent and read in order with sender names; blank and 2,001-character messages refused (400), exactly 2,000 accepted. The peer's unread count was 2, then 0 after opening the chat. Polling with `after` returned only the newer message. A non-member got 404 and signed out 401. 3 messages stored.");
});

test("TC-161 TC-162 report a group message, the admin hides it, members see the notice, it is audited", async () => {
  const peer = await as("peer");
  const tester = await as("tester");
  const admin = await as("admin");
  const url = `/api/v1/groups/${state.groupId}/messages`;
  const bad = ((await json(await tester.get(url))).data as any[])[0];

  expect((await tester.post("/api/v1/reports", { data: { targetType: "GROUP_MESSAGE", targetId: bad.id, reason: "own" } })).status()).toBe(400); // own message
  expect((await (await as("third")).post("/api/v1/reports", { data: { targetType: "GROUP_MESSAGE", targetId: bad.id, reason: "snoop" } })).status()).toBe(404); // not in the group
  const sent = await peer.post("/api/v1/reports", { data: { targetType: "GROUP_MESSAGE", targetId: bad.id, reason: "E2E run: a group message to review" } });
  expect(sent.status()).toBe(201);
  expect((await peer.post("/api/v1/reports", { data: { targetType: "GROUP_MESSAGE", targetId: bad.id, reason: "again" } })).status()).toBe(409);
  const [report] = await q<{ id: string }>(`select id::text from "Report" where "targetId" = $1 and "reporterId" = $2`, [bad.id, ids.peer]);
  created.reports.push(report.id);

  const queue = await json(await admin.get("/api/v1/admin/reports"));
  const item = (queue.data.reports as any[]).find((r) => r.id === report.id);
  expect(item).toMatchObject({ targetType: "GROUP_MESSAGE", canHide: true, snapshot: "Hello team from the real backend" });
  expect((await admin.post(`/api/v1/admin/reports/${report.id}/actions`, { data: { action: "HIDE" } })).status()).toBe(204);

  for (const who of [peer, tester]) {
    const seen = ((await json(await who.get(url))).data as any[]).find((m) => m.id === bad.id);
    expect(seen).toMatchObject({ hidden: true, body: "Message hidden by an admin" });
  }
  const log = await json(await admin.get("/api/v1/admin/audit-log"));
  const entry = (log.data.actions as any[]).find((a) => a.targetId === report.id && a.action === "report.hide");
  expect(entry?.details).toMatchObject({ targetType: "GROUP_MESSAGE", targetId: bad.id });
  actual(test.info(), "Reporting your own message gave 400, a non-member 404, a repeat 409; the peer's report (201) reached the admin queue as GROUP_MESSAGE with the text kept. After Hide (204), both members read 'Message hidden by an admin' instead of the text, and the audit log has a report.hide entry for it.");
});

// ------------------------------------------------- F8 reporting and admin actions

test("TC-134 TC-135 TC-137 members report a profile, a file and a group; the admin sees them", async () => {
  const tester = await as("tester");
  const peer = await as("peer");
  // A new file to report (uploaded for real)
  const bytes = pdfBytes();
  const started = await json(await tester.post(`/api/v1/groups/${state.groupId}/files`, { data: { name: "reportable.pdf", size: bytes.length } }));
  await supabaseAdmin.storage.from(BUCKET).uploadToSignedUrl(started.data.path, started.data.token, bytes, { contentType: "application/pdf" });
  expect((await tester.post(`/api/v1/groups/${state.groupId}/files/${started.data.id}/complete`)).status()).toBe(200);
  state.reportFileId = started.data.id;

  const reasonless = await peer.post("/api/v1/reports", { data: { targetType: "PROFILE", targetId: ids.suspended, reason: "  " } });
  expect(reasonless.status()).toBe(400);
  expect((await peer.post("/api/v1/reports", { data: { targetType: "PROFILE", targetId: ids.peer, reason: "me" } })).status()).toBe(404);
  const targets = { PROFILE: ids.suspended, FILE: state.reportFileId, GROUP: state.groupId } as const;
  for (const [targetType, targetId] of Object.entries(targets)) {
    const res = await peer.post("/api/v1/reports", { data: { targetType, targetId, reason: "E2E run: please review" } });
    expect(res.status(), targetType).toBe(201);
  }
  expect((await peer.post("/api/v1/reports", { data: { targetType: "FILE", targetId: state.reportFileId, reason: "again" } })).status()).toBe(409);
  expect((await (await as("third")).post("/api/v1/reports", { data: { targetType: "GROUP", targetId: state.groupId, reason: "snooping" } })).status()).toBe(404);

  const rows = await q<{ id: string; targetType: string }>(`select id::text, "targetType" from "Report" where "reporterId" = $1 and "targetType" <> 'GROUP_MESSAGE'`, [ids.peer]);
  expect(rows).toHaveLength(3);
  created.reports.push(...rows.map((r) => r.id));
  state.reportBy = Object.fromEntries(rows.map((r) => [r.targetType, r.id]));

  const queue = await json(await (await as("admin")).get("/api/v1/admin/reports"));
  const mine = (queue.data.reports as any[]).filter((r) => created.reports.includes(r.id));
  expect(mine).toHaveLength(3);
  expect(mine.every((r) => r.reporter.name && r.reason === "E2E run: please review" && r.snapshot)).toBe(true);
  expect((await (await as("student")).get("/api/v1/admin/reports")).status()).toBe(403);
  actual(test.info(), "Blank reason and own-profile report refused; PROFILE, FILE and GROUP reports created (201); a repeat gave 409 and an outsider 404. The admin queue listed all 3 with reporter, reason and snapshot; a student got 403.");
});

test("TC-143 TC-142 TC-141 warn, hide and dismiss; a warned member sees the warning at the next sign-in", async () => {
  const admin = await as("admin");
  const act = (report: string, data: unknown) => admin.post(`/api/v1/admin/reports/${report}/actions`, { data });

  expect((await act(state.reportBy.PROFILE, { action: "HIDE" })).status()).toBe(400);
  expect((await act(state.reportBy.PROFILE, { action: "WARN", message: " " })).status()).toBe(400);
  expect((await act(state.reportBy.PROFILE, { action: "WARN", message: "E2E run: please keep it respectful." })).status()).toBe(204);

  const signIn = async () => json(await (await fresh()).post("/api/v1/auth/sign-in", { data: { email: TEMP.suspended, password: PASSWORD } }));
  expect((await signIn()).data.next).toBe("/warnings");
  const suspendedClient = await fresh();
  const login = await suspendedClient.post("/api/v1/auth/sign-in", { data: { email: TEMP.suspended, password: PASSWORD } });
  expect(login.status()).toBe(200);
  expect((await suspendedClient.post("/api/v1/warnings/ack")).status()).toBe(204);
  expect((await signIn()).data.next).toBe("/dashboard");

  expect((await act(state.reportBy.FILE, { action: "HIDE" })).status()).toBe(204);
  const peerFiles = await json(await (await as("peer")).get(`/api/v1/groups/${state.groupId}/files`));
  expect(peerFiles.data).toEqual([]);
  expect((await act(state.reportBy.GROUP, { action: "DISMISS" })).status()).toBe(204);
  expect((await act(state.reportBy.GROUP, { action: "SUSPEND" })).status()).toBe(409);
  actual(test.info(), "Hide on a profile and a blank warning were refused (400). A warning was sent; the member's next sign-in went to /warnings, and after confirming to /dashboard. Hiding the file removed it from the group list; the group report was dismissed and could not be acted on again (409).");
});

test("TC-144 TC-145 TC-154 TC-155 TC-156 suspend, refuse sign-in, reinstate, and audit it", async () => {
  const admin = await as("admin");
  const student = await as("student");
  expect((await student.post(`/api/v1/admin/members/${ids.suspended}/reinstate`)).status()).toBe(403);
  expect((await admin.post(`/api/v1/admin/members/${ids.admin}/reinstate`)).status()).toBe(409); // not suspended

  // The report on the profile is already acted on (warned); suspending is another action on it
  expect((await admin.post(`/api/v1/admin/reports/${state.reportBy.PROFILE}/actions`, { data: { action: "SUSPEND" } })).status()).toBe(204);
  const refused = await (await fresh()).post("/api/v1/auth/sign-in", { data: { email: TEMP.suspended, password: PASSWORD } });
  const refusedBody = await json(refused);
  expect(refused.status()).toBe(403);
  expect(refusedBody.error?.code).toBe("suspended");
  const listed = await json(await admin.get("/api/v1/admin/suspended-members"));
  expect((listed.data as any[]).map((m) => m.id)).toContain(ids.suspended);

  // The admin cannot suspend themselves (the other rule, no suspending of other admins, needs a second admin account)
  const adminReport = await q<{ id: string }>(
    `insert into "Report" (id, "reporterId", "subjectId", "targetType", "targetId", reason, snapshot) values (gen_random_uuid(), $1, $2, 'PROFILE', $2, 'E2E', 'E2E') returning id::text`,
    [ids.peer, ids.admin],
  );
  created.reports.push(adminReport[0].id);
  expect((await admin.post(`/api/v1/admin/reports/${adminReport[0].id}/actions`, { data: { action: "SUSPEND" } })).status()).toBe(400);

  expect((await admin.post(`/api/v1/admin/members/${ids.suspended}/reinstate`)).status()).toBe(204);
  expect((await admin.post(`/api/v1/admin/members/${ids.suspended}/reinstate`)).status()).toBe(409);
  const back = await (await fresh()).post("/api/v1/auth/sign-in", { data: { email: TEMP.suspended, password: PASSWORD } });
  expect(back.status()).toBe(200);

  const log = await json(await admin.get("/api/v1/admin/audit-log"));
  const actions = (log.data.actions as any[]).filter((a) => ["report.warn", "report.hide", "report.dismiss", "report.suspend", "member.reinstate"].includes(a.action) && Date.parse(a.createdAt) >= startedAt.getTime());
  expect(actions.map((a) => a.action).sort()).toEqual(["member.reinstate", "report.dismiss", "report.hide", "report.hide", "report.suspend", "report.warn"]); // two hides: the post/file one and the group chat message
  expect(actions.every((a) => a.admin === "Admin" || a.admin)).toBe(true);
  actual(test.info(), "A student got 403 on reinstate; reinstating an active member gave 409. Suspending the member made sign-in fail with 403 suspended, and they showed in the suspended list. The admin could not suspend themselves (400). Reinstate returned 204 (a second one 409) and the member signed in again. The audit log held warn, hide, dismiss, suspend and reinstate entries from this run.");
});

// Last on purpose: it removes the peer from the group
test("TC-159 a removed member loses the chat at once, and a deleted group hides its messages", async () => {
  const tester = await as("tester");
  const peer = await as("peer");
  const url = `/api/v1/groups/${state.groupId}/messages`;
  expect((await peer.get(url)).status()).toBe(200);
  expect((await tester.delete(`/api/v1/groups/${state.groupId}/members/${ids.peer}`)).status()).toBe(204);
  expect((await peer.get(url)).status()).toBe(404);
  expect((await peer.post(url, { data: { body: "still here?" } })).status()).toBe(404);

  // A short-lived group: its messages are hidden once it is deleted
  const g = await json(await tester.post("/api/v1/groups", { data: { name: "E2E Chat Delete", type: "PROJECT" } }));
  created.groups.push(g.data.id);
  expect((await tester.post(`/api/v1/groups/${g.data.id}/messages`, { data: { body: "will disappear" } })).status()).toBe(201);
  expect((await tester.delete(`/api/v1/groups/${g.data.id}`)).status()).toBe(204);
  expect((await tester.get(`/api/v1/groups/${g.data.id}/messages`)).status()).toBe(404);
  actual(test.info(), "The peer read the chat (200), was removed by the admin (204), and then got 404 on reading and sending. In a second group, a message was sent (201), the group was deleted (204) and the chat then answered 404.");
});

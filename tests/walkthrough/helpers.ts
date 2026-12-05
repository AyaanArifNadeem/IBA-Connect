/* eslint-disable @typescript-eslint/no-explicit-any -- rows are read loosely in these end-to-end checks */
/**
 * Shared helpers for the walkthrough tests (tests/walkthrough).
 * Direct SQL is used because the generated Prisma client is ESM-only and does not load in Playwright's runner.
 */
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.local", quiet: true });

export const PASSWORD = process.env.DEMO_ACCOUNT_PASSWORD ?? "";
export const TEST_DB = process.env.TEST_DATABASE_URL ?? "";

/** The throwaway database must be local and must not be the real one. Refuse to run otherwise. */
export function assertSafeDatabase() {
  const real = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
  if (!TEST_DB) throw new Error("TEST_DATABASE_URL is not set.");
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(TEST_DB)) throw new Error("TEST_DATABASE_URL must point at a local database.");
  if (real && TEST_DB === real) throw new Error("TEST_DATABASE_URL is the same as the real database. Refusing to run.");
}

export const pool = new pg.Pool({ connectionString: TEST_DB, max: 3 });
export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(text, params)).rows as T[];
}

export const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export const ROLES = ["student", "peer", "third", "admin", "newbie", "unverified"] as const;
export type Role = (typeof ROLES)[number];
export const PROJECTS = ["desktop", "phone"] as const;

/** One set of throwaway accounts per project, so the desktop and phone runs never share state. */
export const emailOf = (role: Role, project: string) => `e2e.walk.${role}.${project}@khi.iba.edu.pk`;
export const nameOf = (role: Role, project: string) => `Walk ${role[0].toUpperCase()}${role.slice(1)} ${project === "phone" ? "Phone" : "Desk"}`;
export const tempId = (email: string) => {
  const h = createHash("sha256").update(`iba-connect-walk:${email}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

export async function removeAccount(id: string) {
  await q(`delete from "User" where id = $1`, [id]);
  await supabaseAdmin.auth.admin.deleteUser(id).catch(() => {});
}

/** Stored files left behind by a run (group files go to the private bucket). */
export async function removeStoredFiles() {
  const groups = await q<{ id: string }>(`select distinct "groupId"::text as id from "GroupFile"`).catch(() => []);
  for (const { id } of groups) {
    const list = await supabaseAdmin.storage.from("group-files").list(id);
    if (list.data?.length) await supabaseAdmin.storage.from("group-files").remove(list.data.map((f) => `${id}/${f.name}`));
  }
}

/** Remove every account and every row the walkthroughs made. */
export async function cleanAll() {
  await removeStoredFiles();
  // Supabase Auth holds the throwaway sign-in accounts: find them through the admin API (the local test database has no auth schema)
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data.users.length) break;
    for (const u of data.users) if (u.email?.startsWith("e2e.walk.")) await removeAccount(u.id);
    if (data.users.length < 200) break;
  }
  // Local test database only: everything the walkthroughs created hangs off their accounts
  await q(`delete from "User" where email like 'e2e.walk.%'`);
  await q(`delete from "Group" where name like 'Walk %'`);
  await q(`delete from "Post" where title like 'Walk %'`);
  await q(`delete from "Course" where code like 'WLK%'`);
  await q(`delete from "AlumniRecord" where name like 'Walk %'`).catch(() => {});
  await q(`delete from "RateLimitHit"`);
}

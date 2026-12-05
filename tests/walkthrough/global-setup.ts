import { execSync } from "node:child_process";
import { PASSWORD, PROJECTS, ROLES, TEST_DB, assertSafeDatabase, cleanAll, emailOf, nameOf, q, supabaseAdmin, tempId, type Role } from "./helpers";

async function createAccount(role: Role, project: string) {
  const email = emailOf(role, project);
  const id = tempId(email);
  const { error } = await supabaseAdmin.auth.admin.createUser({ id, email, password: PASSWORD, email_confirm: role !== "unverified", user_metadata: { name: nameOf(role, project) } });
  if (error) throw new Error(`Could not create ${email}: ${error.message}`);
  if (role === "newbie" || role === "unverified") return; // the app creates their member row at first sign-in
  await q(
    `insert into "User" (id, email, name, role, "verificationMethod", batch, programme, department, semester, bio, "profileCompletedAt", "updatedAt")
     values ($1, $2, $3, $4::"Role", 'EMAIL', 2023, 'BS Computer Science', 'Computer Science', 5, 'Account created for an automated walkthrough.', now(), now())`,
    [id, email, nameOf(role, project), role === "admin" ? "ADMIN" : "STUDENT"],
  );
  await q(`insert into "UserCourse" ("userId", "courseId") select $1, id from "Course" where code = 'CSE341'`, [id]);
}

export default async function globalSetup() {
  if (!PASSWORD) throw new Error("Set DEMO_ACCOUNT_PASSWORD in .env.local.");
  assertSafeDatabase();
  // The throwaway database needs the courses and demo members the directory shows
  const [{ n }] = await q<{ n: string }>(`select count(*) as n from "Course"`);
  const [{ m }] = await q<{ m: string }>(`select count(*) as m from "User" where email like '%@demo.iba-connect.test'`);
  if (Number(n) === 0 || Number(m) < 25) {
    execSync("npx prisma db seed", { stdio: "inherit", env: { ...process.env, DATABASE_URL: TEST_DB, DIRECT_URL: TEST_DB, SEED_MEMBER_COUNT: "40" } });
  }
  await cleanAll();
  for (const project of PROJECTS) for (const role of ROLES) await createAccount(role, project);
  // The connection pool stays open: the teardown uses it and then closes it
}

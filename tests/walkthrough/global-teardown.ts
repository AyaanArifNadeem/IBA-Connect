import { cleanAll, pool } from "./helpers";

/** Delete the throwaway accounts (Supabase Auth and the test database) and the files they uploaded. */
export default async function globalTeardown() {
  await cleanAll();
  await pool.end().catch(() => {});
}

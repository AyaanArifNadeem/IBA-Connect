import { connection } from "next/server";
import { ok, route } from "@/lib/api/handler";
import pkg from "../../../../package.json";

/** Liveness check for monitoring and the e2e tests. The version comes from package.json, so it is right on every host. */
export const GET = route(async () => {
  await connection(); // always answer at request time, never from the build
  return ok({ status: "ok", version: pkg.version, time: new Date().toISOString() });
});

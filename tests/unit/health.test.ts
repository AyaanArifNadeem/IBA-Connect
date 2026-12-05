import { describe, expect, it, vi } from "vitest";
import pkg from "../../package.json";

// connection() only works inside a Next.js request
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
const { GET } = await import("@/app/api/v1/health/route");

describe("GET /api/v1/health", () => {
  it("reports the version from package.json, not from the host's environment", async () => {
    vi.stubEnv("npm_package_version", "");
    const res = await GET(new Request("http://localhost/api/v1/health"), {});
    const body = await res.json();
    expect(body.data.status).toBe("ok");
    expect(body.data.version).toBe(pkg.version);
    vi.unstubAllEnvs();
  });
});

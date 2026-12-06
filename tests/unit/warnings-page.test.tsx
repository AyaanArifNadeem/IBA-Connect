import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WarningsPage from "@/app/(app)/warnings/page";

vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/auth/session", () => ({ getCurrentMember: async () => ({ id: "m1" }) }));
vi.mock("@/lib/services/reports", () => ({
  unseenWarnings: async () => [{ id: "w1", message: "Please stop.", createdAt: "2026-12-05T10:00:00.000Z" }],
}));

describe("Warnings page (BUG-7)", () => {
  it("TC-190: links the community rules page, opening in a new tab", async () => {
    render(await WarningsPage());
    const link = screen.getByRole("link", { name: "community rules" });
    expect(link).toHaveAttribute("href", "/rules");
    expect(link).toHaveAttribute("target", "_blank");
  });
});

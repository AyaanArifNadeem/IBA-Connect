import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/auth/pages", () => ({ requireCompletedProfile: async () => ({ id: "m1" }) }));
vi.mock("@/lib/services/groups", () => ({
  listMyGroups: async () => [
    { id: "g1", name: "Database Circle", type: "STUDY", description: "Weekly review", createdAt: "2026-12-01T00:00:00Z", role: "ADMIN", memberCount: 3, unread: 4 },
    { id: "g2", name: "Capstone Team", type: "PROJECT", description: null, createdAt: "2026-12-02T00:00:00Z", role: "MEMBER", memberCount: 2, unread: 0 },
  ],
}));
const { default: GroupsPage } = await import("@/app/(app)/groups/page");

describe("My groups page", () => {
  it("keeps each card's stretched link inside its own card, so Create a group stays clickable", async () => {
    render(await GroupsPage());
    const cards = document.querySelectorAll('[data-slot="card"]');
    expect(cards).toHaveLength(2);
    // The link uses after:inset-0, which covers the nearest positioned ancestor: that must be the card
    for (const card of cards) expect(card.className).toMatch(/(^|\s)relative(\s|$)/);
    expect(screen.getByRole("link", { name: /Create a group/ })).toHaveAttribute("href", "/groups/new");
    expect(screen.getByRole("link", { name: "Database Circle" })).toHaveAttribute("href", "/groups/g1");
  });

  it("TC-168: shows the unread message count on a group, and nothing when there are none", async () => {
    render(await GroupsPage());
    expect(screen.getByLabelText("4 unread messages")).toHaveTextContent("4");
    expect(screen.queryByLabelText(/0 unread/)).not.toBeInTheDocument();
    expect(screen.getAllByLabelText(/unread message/)).toHaveLength(1);
  });
});

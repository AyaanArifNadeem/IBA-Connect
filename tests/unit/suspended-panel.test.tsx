import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SuspendedPanel } from "@/components/admin/suspended-panel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const fetchMock = vi.fn();
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const members = [{ id: "u1", name: "Sara Khan", batch: 2025, department: "Finance" }];

describe("SuspendedPanel (US8.2)", () => {
  it("TC-157: asks before it reinstates, and sends nothing if the admin cancels", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(204));
    render(<SuspendedPanel members={members} />);
    await user.click(screen.getByRole("button", { name: "Reinstate Sara Khan" }));
    expect(screen.getByText("Reinstate Sara Khan?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Reinstate Sara Khan" }));
    const buttons = screen.getAllByRole("button", { name: "Reinstate" });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/members/u1/reinstate", expect.objectContaining({ method: "POST" }));
  });

  it("shows the server's message when it cannot reinstate", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(409, { error: { code: "conflict", message: "This member is not suspended." } }));
    render(<SuspendedPanel members={members} />);
    await user.click(screen.getByRole("button", { name: "Reinstate Sara Khan" }));
    const buttons = screen.getAllByRole("button", { name: "Reinstate" });
    await user.click(buttons[buttons.length - 1]);
    expect(await screen.findByText("This member is not suspended.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says so when nobody is suspended", () => {
    render(<SuspendedPanel members={[]} />);
    expect(screen.getByText("No members are suspended.")).toBeInTheDocument();
  });
});

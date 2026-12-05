import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddMemberPanel } from "@/components/groups/add-member-panel";
import { InvitePanel } from "@/components/groups/invite-panel";
import { JoinButton } from "@/components/groups/join-button";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const fetchMock = vi.fn();
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("InvitePanel (US5.2, FR5.4)", () => {
  it("makes a link and shows it once", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(201, { data: { url: "http://localhost:3000/groups/join/abc", expiresAt: "2026-12-30T00:00:00Z" } }));
    render(<InvitePanel groupId="g1" initial={{ active: false, expiresAt: null }} />);
    expect(screen.getByText(/no working link/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn off link" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make an invite link" }));
    expect(await screen.findByLabelText("Invite link")).toHaveValue("http://localhost:3000/groups/join/abc");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/invite", expect.objectContaining({ method: "POST" }));
    expect(screen.getByRole("button", { name: "Make a new link" })).toBeInTheDocument();
  });

  it("turns the link off", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(204));
    render(<InvitePanel groupId="g1" initial={{ active: true, expiresAt: "2026-12-30T00:00:00Z" }} />);
    await user.click(screen.getByRole("button", { name: "Turn off link" }));
    await waitFor(() => expect(screen.getByText(/no working link/)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/invite", expect.objectContaining({ method: "DELETE" }));
  });
});

describe("AddMemberPanel (US5.2)", () => {
  it("asks for two letters before searching", async () => {
    const user = userEvent.setup();
    render(<AddMemberPanel groupId="g1" />);
    await user.type(screen.getByLabelText("Search by name"), "S");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByText("Type at least 2 letters of the name")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("finds a member and adds them", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(json(200, { data: [{ id: "u1", name: "Sara Khan", batch: 2025, department: "Computer Science" }] }))
      .mockResolvedValueOnce(json(201, { data: { userId: "u1" } }));
    render(<AddMemberPanel groupId="g1" />);
    await user.type(screen.getByLabelText("Search by name"), "Sara");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(await screen.findByRole("button", { name: "Add Sara Khan" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ userId: "u1" });
    expect(screen.queryByRole("button", { name: "Add Sara Khan" })).not.toBeInTheDocument();
  });
});

describe("JoinButton (US5.3)", () => {
  it("joins and opens the group", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { data: { groupId: "g9", joined: true } }));
    render(<JoinButton token="secret-token" />);
    await user.click(screen.getByRole("button", { name: "Join group" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/groups/g9"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: "secret-token" });
  });

  it("shows the refusal for a link that no longer works", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(404, { error: { code: "not_found", message: "This invite link is not valid." } }));
    render(<JoinButton token="old" />);
    await user.click(screen.getByRole("button", { name: "Join group" }));
    expect(await screen.findByText("This invite link is not valid.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddMemberPanel } from "@/components/groups/add-member-panel";
import { InvitePanel } from "@/components/groups/invite-panel";
import { JoinButton } from "@/components/groups/join-button";
import { JoinByLink } from "@/components/groups/join-by-link";
import { inviteTokenFromInput } from "@/lib/groups";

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
    render(<InvitePanel groupId="g1" initial={{ active: false, url: null, expiresAt: null }} />);
    expect(screen.getByText(/no working link/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make an invite link" }));
    expect(await screen.findByLabelText("Invite link")).toHaveValue("http://localhost:3000/groups/join/abc");
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/invite", expect.objectContaining({ method: "POST" }));
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeInTheDocument();
  });

  it("shows the working link again when the page is opened, and copies it", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<InvitePanel groupId="g1" initial={{ active: true, url: "http://localhost:3000/groups/join/abc", expiresAt: "2026-12-30T00:00:00Z" }} />);
    expect(screen.getByLabelText("Invite link")).toHaveValue("http://localhost:3000/groups/join/abc");
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("http://localhost:3000/groups/join/abc");
  });

  it("turns the link off", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(204));
    render(<InvitePanel groupId="g1" initial={{ active: true, url: "http://localhost:3000/groups/join/abc", expiresAt: "2026-12-30T00:00:00Z" }} />);
    await user.click(screen.getByRole("button", { name: "Revoke" }));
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
  it("goes back to My groups on No thanks, without joining", async () => {
    const user = userEvent.setup();
    render(<JoinButton token="secret-token" />);
    await user.click(screen.getByRole("button", { name: "No thanks" }));
    expect(push).toHaveBeenCalledWith("/groups");
    expect(fetchMock).not.toHaveBeenCalled();
  });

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

describe("JoinByLink (US5.3, P13)", () => {
  const link = "http://localhost:3000/groups/join/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";
  it("joins with a pasted link", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { data: { groupId: "g7", joined: true } }));
    render(<JoinByLink />);
    await user.type(screen.getByLabelText("Paste an invite link"), link);
    await user.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/groups/g7"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde" });
  });

  it("asks for a real link and shows the server's refusal", async () => {
    const user = userEvent.setup();
    render(<JoinByLink />);
    await user.type(screen.getByLabelText("Paste an invite link"), "hello");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(screen.getByText("Paste the whole invite link you were sent.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(json(404, { error: { code: "not_found", message: "This invite link is not valid." } }));
    await user.clear(screen.getByLabelText("Paste an invite link"));
    await user.type(screen.getByLabelText("Paste an invite link"), link);
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByText("This invite link is not valid.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("inviteTokenFromInput", () => {
  it("takes the secret from a link or from the secret alone, and nothing else", () => {
    const token = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";
    expect(inviteTokenFromInput(`https://app.example/groups/join/${token}`)).toBe(token);
    expect(inviteTokenFromInput(`  https://app.example/groups/join/${token}?x=1 `)).toBe(token);
    expect(inviteTokenFromInput(token)).toBe(token);
    expect(inviteTokenFromInput("hello")).toBeNull();
    expect(inviteTokenFromInput("https://app.example/groups/join/short")).toBeNull();
  });
});

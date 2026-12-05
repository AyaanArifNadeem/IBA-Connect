import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportsPanel, type ReportView } from "@/components/admin/reports-panel";
import { AcknowledgeButton } from "@/components/reports/acknowledge-button";
import { ReportButton } from "@/components/reports/report-button";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }), redirect: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const getCurrentMember = vi.fn();
vi.mock("@/lib/auth/session", () => ({ getCurrentMember: () => getCurrentMember() }));
const unseenWarnings = vi.fn();
vi.mock("@/lib/services/reports", () => ({ unseenWarnings: (id: string) => unseenWarnings(id) }));

const fetchMock = vi.fn();
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("ReportButton (FR8.1, US8.1)", () => {
  it("TC-151: needs a reason, then sends the report", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(201, { data: { id: "r1" } }));
    render(<ReportButton targetType="POST" targetId="p1" what="this post" />);
    await user.click(screen.getByRole("button", { name: "Report this post" }));
    await user.click(screen.getByRole("button", { name: "Send report" }));
    expect(screen.getByText("Give a reason")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Reason"), "It is spam");
    await user.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ targetType: "POST", targetId: "p1", reason: "It is spam" });
    await waitFor(() => expect(screen.queryByLabelText("Reason")).not.toBeInTheDocument());
  });

  it("shows the server's refusal and keeps the dialog open", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(409, { error: { code: "conflict", message: "You have already reported this. The team will review it." } }));
    render(<ReportButton targetType="GROUP" targetId="g1" what="this group" />);
    await user.click(screen.getByRole("button", { name: "Report this group" }));
    await user.type(screen.getByLabelText("Reason"), "Bad");
    await user.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByText(/already reported this/)).toBeInTheDocument();
  });
});

const report = (over: Partial<ReportView> = {}): ReportView => ({
  id: "r1",
  targetType: "MESSAGE",
  reason: "Rude",
  snapshot: "Something unkind",
  status: "OPEN",
  createdAt: "2026-12-01T10:00:00Z",
  handledAt: null,
  handledBy: null,
  reporter: { id: "u1", name: "Reporter" },
  subject: { id: "u2", name: "Subject", suspended: false, isAdmin: false },
  canHide: true,
  ...over,
});

describe("ReportsPanel (FR8.2, US8.2, US8.3)", () => {
  it("shows target, reporter, reason and the item text", () => {
    render(<ReportsPanel reports={[report()]} />);
    expect(screen.getByText("About Subject")).toBeInTheDocument();
    expect(screen.getByText(/Reporter ·/)).toBeInTheDocument();
    expect(screen.getByText("Rude")).toBeInTheDocument();
    expect(screen.getByText("Something unkind")).toBeInTheDocument();
  });

  it("TC-152: a warning needs text, and each action asks first", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(204));
    render(<ReportsPanel reports={[report()]} />);
    await user.click(screen.getByRole("button", { name: "Warn" }));
    await user.click(screen.getByRole("button", { name: "Send warning" }));
    expect(screen.getByText("Write the warning")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Warning for Subject"), "Please be kind");
    await user.click(screen.getByRole("button", { name: "Send warning" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/admin/reports/r1/actions");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: "WARN", message: "Please be kind" });
  });

  it("asks before suspending and sends only after confirming", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(204));
    render(<ReportsPanel reports={[report()]} />);
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    expect(fetchMock).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole("button", { name: "Suspend" });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: "SUSPEND" });
  });

  it("offers no Hide for a profile, and no Suspend for an admin or an already suspended member", () => {
    const { unmount } = render(<ReportsPanel reports={[report({ targetType: "PROFILE", canHide: false })]} />);
    expect(screen.queryByRole("button", { name: /Hide/ })).not.toBeInTheDocument();
    unmount();
    const { unmount: again } = render(<ReportsPanel reports={[report({ subject: { id: "a", name: "An Admin", suspended: false, isAdmin: true } })]} />);
    expect(screen.getByRole("button", { name: "Suspend" })).toBeDisabled();
    again();
    render(<ReportsPanel reports={[report({ subject: { id: "s", name: "Gone", suspended: true, isAdmin: false } })]} />);
    expect(screen.getByRole("button", { name: "Suspend" })).toBeDisabled();
  });

  it("shows handled reports without action buttons", () => {
    render(<ReportsPanel reports={[report({ status: "ACTIONED", handledBy: "Admin Person", handledAt: "2026-12-02T10:00:00Z" })]} />);
    expect(screen.getByText(/Action taken by Admin Person on 2 Dec 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Warn" })).not.toBeInTheDocument();
  });
});

describe("warnings page (FR8.3)", () => {
  it("TC-153: lists the warning, and I understand goes to the dashboard", async () => {
    const user = userEvent.setup();
    getCurrentMember.mockResolvedValue({ id: "u2" });
    unseenWarnings.mockResolvedValue([{ id: "w1", message: "Please keep chats respectful.", createdAt: "2026-12-02T10:00:00Z" }]);
    fetchMock.mockResolvedValue(json(204));
    const { default: WarningsPage } = await import("@/app/(app)/warnings/page");
    render(await WarningsPage());
    expect(screen.getByText("Please keep chats respectful.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "I understand" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/warnings/ack", expect.objectContaining({ method: "POST" }));
  });

  it("shows the server's error if confirming fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(500, { error: { code: "internal_error", message: "Something went wrong. Please try again." } }));
    render(<AcknowledgeButton />);
    await user.click(screen.getByRole("button", { name: "I understand" }));
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

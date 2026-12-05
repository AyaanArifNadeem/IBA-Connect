import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteGroupButton } from "@/components/groups/delete-group-button";
import { LeaveButton } from "@/components/groups/leave-button";
import { TransferAdminPanel } from "@/components/groups/transfer-admin-panel";
import { MemberList, type GroupMemberView } from "@/components/groups/member-list";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const members: GroupMemberView[] = [
  { id: "a1", name: "Ali Admin", batch: 2024, department: "Computer Science", role: "ADMIN" },
  { id: "m1", name: "Sara Khan", batch: 2025, department: "Finance", role: "MEMBER" },
];

describe("MemberList (FR5.4)", () => {
  it("shows Remove buttons to the admin only, and never for themselves", () => {
    const { unmount } = render(<MemberList groupId="g1" members={members} isAdmin viewerId="a1" />);
    expect(screen.getByRole("button", { name: "Remove Sara Khan" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Ali Admin" })).not.toBeInTheDocument();
    unmount();
    render(<MemberList groupId="g1" members={members} isAdmin={false} viewerId="m1" />);
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
  });

  it("asks first, then removes the member", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    render(<MemberList groupId="g1" members={members} isAdmin viewerId="a1" />);
    await user.click(screen.getByRole("button", { name: "Remove Sara Khan" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/members/m1", expect.objectContaining({ method: "DELETE" }));
  });
});

describe("LeaveButton (FR5.4)", () => {
  it("leaves after confirming and goes to My groups", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    render(<LeaveButton groupId="g1" groupName="Study Circle" />);
    await user.click(screen.getByRole("button", { name: "Leave group" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/groups"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/leave", expect.objectContaining({ method: "POST" }));
  });

  it("does nothing when the member cancels", async () => {
    const user = userEvent.setup();
    render(<LeaveButton groupId="g1" groupName="Study Circle" />);
    await user.click(screen.getByRole("button", { name: "Leave group" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("delete the group (FR5.5)", () => {
  it("deletes the group after confirming and goes to My groups", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    render(<DeleteGroupButton groupId="g1" groupName="Study Circle" />);
    await user.click(screen.getByRole("button", { name: "Delete group" }));
    expect(fetchMock).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole("button", { name: "Delete group" });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/groups"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1", expect.objectContaining({ method: "DELETE" }));
  });
});

describe("TransferAdminPanel (FR5.5, P15)", () => {
  const others = [{ id: "m1", name: "Sara Khan" }, { id: "m2", name: "Bilal Ahmed" }];

  it("keeps Transfer off until a member is chosen, then asks before handing over", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    render(<TransferAdminPanel groupId="g1" others={others} />);
    expect(screen.getByRole("button", { name: "Transfer" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Transfer admin to…"), "m1");
    await user.click(screen.getByRole("button", { name: "Transfer" }));
    expect(fetchMock).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole("button", { name: "Transfer" });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ userId: "m1" });
  });

  it("explains when there is nobody to hand over to", () => {
    render(<TransferAdminPanel groupId="g1" others={[]} />);
    expect(screen.getByText(/Add another member/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Transfer" })).not.toBeInTheDocument();
  });
});

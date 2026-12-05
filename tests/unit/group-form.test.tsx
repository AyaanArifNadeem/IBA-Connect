import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupForm } from "@/components/groups/group-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("GroupForm (US5.1, P13)", () => {
  it("TC-100: lists what is missing and does not create the group", async () => {
    const user = userEvent.setup();
    render(<GroupForm />);
    await user.click(screen.getByRole("button", { name: "Create group" }));
    expect(screen.getByText("Enter a group name")).toBeInTheDocument();
    expect(screen.getByText("Choose study or project")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a study group and opens it", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { id: "g1" } }), { status: 201 }));
    render(<GroupForm />);
    await user.type(screen.getByLabelText("Group name"), "Database study circle");
    await user.click(screen.getByLabelText("Study group"));
    await user.type(screen.getByLabelText("Description (optional)"), "Weekly review");
    await user.click(screen.getByRole("button", { name: "Create group" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/groups/g1"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: "Database study circle",
      type: "STUDY",
      description: "Weekly review",
    });
  });

  it("creates a project group too", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { id: "g2" } }), { status: 201 }));
    render(<GroupForm />);
    await user.type(screen.getByLabelText("Group name"), "Capstone team");
    await user.click(screen.getByLabelText("Project group"));
    await user.click(screen.getByRole("button", { name: "Create group" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/groups/g2"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ type: "PROJECT" });
  });

  it("shows the server's message for a bad field", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "validation_failed", message: "x", details: [{ path: "name", message: "Group names can be at most 100 characters" }] } }), { status: 400 }),
    );
    render(<GroupForm />);
    await user.type(screen.getByLabelText("Group name"), "A");
    await user.click(screen.getByLabelText("Study group"));
    await user.click(screen.getByRole("button", { name: "Create group" }));
    expect(await screen.findByText("Group names can be at most 100 characters")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

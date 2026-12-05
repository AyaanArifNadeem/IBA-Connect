import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupChat, mergeGroupMessages } from "@/components/groups/group-chat";
import { GroupHeader } from "@/components/groups/group-header";
import type { GroupChatMessage } from "@/lib/services/group-messages";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const fetchMock = vi.fn();
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const msg = (over: Partial<GroupChatMessage> = {}): GroupChatMessage => ({
  id: "m1",
  body: "Hello group",
  hidden: false,
  sentAt: "2026-12-05T10:00:00.000Z",
  senderId: "u2",
  senderName: "Sara Khan",
  mine: false,
  ...over,
});

describe("GroupChat (US5.5)", () => {
  it("TC-164: shows the sender's name, the message and the time, with the newest at the bottom", () => {
    render(
      <GroupChat
        groupId="g1"
        groupName="Study Circle"
        initialMessages={[msg({ id: "a", body: "First", senderName: "Sara Khan" }), msg({ id: "b", body: "Second", senderName: "Bilal Ahmed", sentAt: "2026-12-05T10:05:00.000Z" }), msg({ id: "c", body: "Mine", mine: true, sentAt: "2026-12-05T10:06:00.000Z" })]}
      />,
    );
    const log = screen.getByRole("log", { name: "Messages" });
    expect(log.textContent?.indexOf("First")).toBeLessThan(log.textContent?.indexOf("Second") ?? 0);
    expect(log.textContent?.indexOf("Second")).toBeLessThan(log.textContent?.indexOf("Mine") ?? 0);
    expect(screen.getByText("Sara Khan")).toBeInTheDocument();
    expect(screen.getByText("Bilal Ahmed")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(document.querySelectorAll("time")).toHaveLength(3);
  });

  it("sends a message and shows it at once", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(201, { data: msg({ id: "n1", body: "Let's meet at 5", mine: true, senderName: "Me", sentAt: "2026-12-05T11:00:00.000Z" }) }));
    render(<GroupChat groupId="g1" groupName="Study Circle" initialMessages={[]} />);
    expect(screen.getByText(/No messages yet/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Message"), "Let's meet at 5");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Let's meet at 5")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/messages", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ body: "Let's meet at 5" });
    expect(screen.getByLabelText("Message")).toHaveValue("");
  });

  it("TC-165: refuses a message over 2,000 characters before sending, and shows the server's refusal", async () => {
    const user = userEvent.setup();
    render(<GroupChat groupId="g1" groupName="Study Circle" initialMessages={[]} />);
    await user.click(screen.getByLabelText("Message"));
    await user.paste("x".repeat(2001));
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(screen.getByRole("alert")).toHaveTextContent("at most 2,000 characters");
    expect(fetchMock).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Message"));
    await user.type(screen.getByLabelText("Message"), "hello");
    fetchMock.mockResolvedValue(json(404, { error: { code: "not_found", message: "This group could not be found." } }));
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("This group could not be found.")).toBeInTheDocument();
  });

  it("TC-166: polls for newer messages and adds them without repeating old ones", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchMock.mockResolvedValue(json(200, { data: [msg({ id: "new", body: "Fresh news", senderName: "Bilal Ahmed", sentAt: "2026-12-05T10:10:00.000Z" })] }));
    render(<GroupChat groupId="g1" groupName="Study Circle" initialMessages={[msg()]} pollMs={1000} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    await waitFor(() => expect(screen.getByText("Fresh news")).toBeInTheDocument());
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/v1/groups/g1/messages?after=${encodeURIComponent("2026-12-05T10:00:00.000Z")}`);
    expect(screen.getAllByText("Hello group")).toHaveLength(1);
  });

  it("TC-167: shows a hidden message as a notice, and offers Report only on other people's visible messages", () => {
    render(
      <GroupChat
        groupId="g1"
        groupName="Study Circle"
        initialMessages={[
          msg({ id: "a", body: "Visible from Sara" }),
          msg({ id: "b", body: "Message hidden by an admin", hidden: true, senderName: "Bilal Ahmed" }),
          msg({ id: "c", body: "My own", mine: true }),
        ]}
      />,
    );
    expect(screen.getByText("Message hidden by an admin")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Report this message$/ })).toHaveLength(1);
  });

  it("merges by id and keeps time order, replacing a message that was hidden", () => {
    const merged = mergeGroupMessages([msg({ id: "a", sentAt: "2026-12-05T10:00:00.000Z" }), msg({ id: "b", sentAt: "2026-12-05T10:01:00.000Z", body: "secret" })], [
      msg({ id: "b", sentAt: "2026-12-05T10:01:00.000Z", body: "Message hidden by an admin", hidden: true }),
      msg({ id: "c", sentAt: "2026-12-05T10:02:00.000Z" }),
    ]);
    expect(merged.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(merged[1]).toMatchObject({ hidden: true, body: "Message hidden by an admin" });
  });
});

describe("GroupHeader tabs", () => {
  it("shows Files, Chat and Members & settings, and marks the current one", () => {
    render(<GroupHeader group={{ id: "g1", name: "Study Circle", type: "STUDY", description: null }} isAdmin={false} active="chat" />);
    const nav = screen.getByRole("navigation", { name: "Group" });
    expect(Array.from(nav.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Files", "/groups/g1"],
      ["Chat", "/groups/g1/chat"],
      ["Members & settings", "/groups/g1/members"],
    ]);
    expect(screen.getByRole("link", { name: "Chat" })).toHaveAttribute("aria-current", "page");
  });
});

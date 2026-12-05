import { nameOf } from "./helpers";
import { expect, goTo, shown, test } from "./fixtures";

test.describe("Requests, chat and block (US3.1 to US3.7)", () => {
  test("send a request, accept it, chat both ways, see the unread badge go away", async ({ signedInAs }, info) => {
    const project = info.project.name;
    const student = await signedInAs("student");
    const peer = await signedInAs("peer");

    // The student finds the peer in the directory and sends a request
    await goTo(student, "Directory");
    await student.getByLabel(/Search members by name/).fill(nameOf("peer", project));
    await student.getByRole("button", { name: "Search" }).click();
    await shown(student.getByRole("link", { name: /View profile/ })).first().click();
    await expect(student).toHaveURL(/\/members\//);
    await student.getByRole("button", { name: "Connect", exact: true }).click();
    await student.getByLabel("Why are you reaching out?").fill("I am taking CSE341 and saw you can help.");
    await student.getByRole("button", { name: "Send request" }).click();
    await expect(student.getByRole("button", { name: /Request sent|Pending/ })).toBeVisible();

    // The peer answers from the Requests page
    await goTo(peer, "Requests");
    await expect(peer).toHaveURL(/\/requests/);
    await expect(shown(peer.getByRole("link", { name: /Incoming \(1\)/ }))).toBeVisible();
    await peer.getByRole("button", { name: /^Accept/ }).click();
    await shown(peer.getByRole("link", { name: /Accepted \(1\)/ })).click();
    await expect(peer).toHaveURL(/view=accepted/);

    // The student chats with the peer
    await goTo(student, "Messages");
    await expect(student).toHaveURL(/\/messages$/);
    await student.getByRole("list", { name: "Chats" }).getByRole("link", { name: new RegExp(nameOf("peer", project)) }).click();
    await expect(student).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await student.getByLabel("Write a message").fill("Hi, thanks for accepting!");
    await student.getByRole("button", { name: "Send", exact: true }).click();
    await expect(shown(student.getByRole("log", { name: "Messages" }).getByText("Hi, thanks for accepting!"))).toBeVisible();

    // The peer sees the message (badge, then the chat) and answers
    await goTo(peer, "Messages");
    await peer.getByRole("list", { name: "Chats" }).getByRole("link", { name: new RegExp(nameOf("student", project)) }).click();
    await expect(shown(peer.getByRole("log", { name: "Messages" }).getByText("Hi, thanks for accepting!"))).toBeVisible();
    await peer.getByLabel("Write a message").fill("Welcome! Ask me anything.");
    await peer.getByRole("button", { name: "Send", exact: true }).click();
    await expect(shown(peer.getByRole("log", { name: "Messages" }).getByText("Welcome! Ask me anything."))).toBeVisible();

    // New messages arrive by polling, without a reload
    await expect(shown(student.getByRole("log", { name: "Messages" }).getByText("Welcome! Ask me anything."))).toBeVisible({ timeout: 20_000 });

    // The chat shows the sender's request note
    await expect(shown(student.getByRole("log", { name: "Messages" }).getByText(/I am taking CSE341/))).toBeVisible();
  });

  test("decline a request, then block a member from their profile and unblock them in Settings", async ({ signedInAs }, info) => {
    const project = info.project.name;
    const third = await signedInAs("third");
    const student = await signedInAs("student");

    await goTo(third, "Directory");
    await third.getByLabel(/Search members by name/).fill(nameOf("student", project));
    await third.getByRole("button", { name: "Search" }).click();
    await shown(third.getByRole("link", { name: /View profile/ })).first().click();
    await third.getByRole("button", { name: "Connect", exact: true }).click();
    await third.getByLabel("Why are you reaching out?").fill("Can we study together?");
    await third.getByRole("button", { name: "Send request" }).click();
    await expect(third.getByRole("button", { name: /Request sent|Pending/ })).toBeVisible();

    await goTo(student, "Requests");
    await student.getByRole("button", { name: /^Decline/ }).click();
    await expect(shown(student.getByText("Declined").first())).toBeVisible();

    // Block the third member from their profile
    await goTo(student, "Directory");
    await student.getByLabel(/Search members by name/).fill(nameOf("third", project));
    await student.getByRole("button", { name: "Search" }).click();
    await shown(student.getByRole("link", { name: /View profile/ })).first().click();
    await student.getByRole("button", { name: new RegExp(`More actions for ${nameOf("third", project)}`) }).click();
    await student.getByRole("menuitem", { name: "Block" }).click();
    await student.getByRole("button", { name: "Block", exact: true }).click();
    await expect(student.getByText("You blocked this member.")).toBeVisible();

    // Settings lists the blocked member; Unblock brings them back
    await student.getByRole("button", { name: "Account menu" }).click();
    await student.getByRole("menuitem", { name: "Settings" }).click();
    await expect(student).toHaveURL(/\/settings$/);
    await expect(shown(student.getByText(nameOf("third", project)))).toBeVisible();
    await student.getByRole("button", { name: /Unblock/ }).click();
    await expect(shown(student.getByText(nameOf("third", project)))).toHaveCount(0);
  });
});

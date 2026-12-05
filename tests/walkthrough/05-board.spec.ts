import { expect, goTo, shown, test } from "./fixtures";

test.describe("Need Board (US4.1 to US4.5)", () => {
  test("post a need, find it on the board, respond from another account, edit it and close it", async ({ signedInAs }, info) => {
    const project = info.project.name;
    const title = `Walk study buddy ${project}`;
    const student = await signedInAs("student");
    // The responder has never been connected to the author (the student and the peer chat in the earlier walkthrough)
    const peer = await signedInAs("admin");

    // Post a need
    await goTo(student, "Need Board");
    await expect(student).toHaveURL(/\/board$/);
    await shown(student.getByRole("link", { name: /Post a need/ })).first().click();
    await expect(student).toHaveURL(/\/board\/new$/);
    await student.getByRole("button", { name: "Publish" }).click(); // nothing filled in
    await expect(student.getByText("Choose the kind of help you need")).toBeVisible();
    await shown(student.getByLabel("Study partner")).check();
    await student.getByLabel("Title").fill(title);
    await student.getByLabel("Details").fill("Looking for someone to revise databases with before mids.");
    await student.getByRole("button", { name: "Publish" }).click();
    await expect(student).toHaveURL(/\/board\/my-posts\/[0-9a-f-]{36}$/);
    await expect(shown(student.getByRole("heading", { name: title }))).toBeVisible();

    // Another member finds it on the board and responds
    await goTo(peer, "Need Board");
    await expect(shown(peer.getByText(title))).toBeVisible();
    await shown(peer.getByRole("button", { name: `Respond to ${title}` })).click();
    await peer.getByLabel("Your reply").fill("I can join you, I did that course last year.");
    await peer.getByRole("button", { name: "Send", exact: true }).click();
    await expect(shown(peer.getByText("Responded").first())).toBeVisible();

    // The author sees the response, edits the post, and closes it
    await student.reload();
    await expect(shown(student.getByText(/I can join you/))).toBeVisible();
    await student.getByRole("link", { name: "Edit", exact: true }).click();
    await expect(student).toHaveURL(/\/edit$/);
    await student.getByLabel("Details").fill("Looking for someone to revise databases with. Evenings are best.");
    await student.getByRole("button", { name: "Save" }).click();
    await expect(student).toHaveURL(/\/board\/my-posts\/[0-9a-f-]{36}$/);
    await expect(shown(student.getByText(/Evenings are best/))).toBeVisible();

    await student.getByRole("button", { name: "Close post" }).click();
    await student.getByRole("alertdialog", { name: "Close this post?" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(shown(student.getByText("Closed").first())).toBeVisible();

    // The My posts tab (a list with the newest post open) shows it as closed, and it has left the open board
    await goTo(student, "Need Board");
    await expect(shown(student.getByRole("link", { name: "Open posts" }))).toHaveAttribute("aria-current", "page"); // the board has loaded
    await shown(student.getByRole("link", { name: "My posts" })).click();
    await expect(student).toHaveURL(/\/board\/my-posts/);
    await expect(shown(student.getByText(title)).first()).toBeVisible();
    await goTo(peer, "Need Board");
    await expect(shown(peer.getByRole("heading", { name: "Need Board", level: 1 }))).toBeVisible();
    await expect(shown(peer.getByText(title))).toHaveCount(0);
  });

  // BUG-1 (found by this sweep, fixed): a member who is already connected to the author used to get
  // "You are already connected." and the reply was lost. The board now offers a Message link to their chat.
  test("a post by a member you are already connected to offers a Message link to their chat", async ({ signedInAs }, info) => {
    const project = info.project.name;
    const title = `Walk connected post ${project}`;
    const student = await signedInAs("student");
    const peer = await signedInAs("peer"); // already connected to the student (see the connections walkthrough)
    await goTo(student, "Need Board");
    await shown(student.getByRole("link", { name: /Post a need/ })).first().click();
    await shown(student.getByLabel("Course advice")).check();
    await student.getByLabel("Title").fill(title);
    await student.getByLabel("Details").fill("A post for a member who is already my connection.");
    await student.getByRole("button", { name: "Publish" }).click();
    await expect(student).toHaveURL(/\/board\/my-posts\/[0-9a-f-]{36}$/);

    await goTo(peer, "Need Board");
    await expect(shown(peer.getByRole("button", { name: `Respond to ${title}` }))).toHaveCount(0); // no new request for a connection
    await shown(peer.getByRole("link", { name: new RegExp(`Message .* about ${title}`) })).click();
    await expect(peer).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await peer.getByLabel("Write a message").fill("I can help with this.");
    await peer.getByRole("button", { name: "Send", exact: true }).click();
    await expect(shown(peer.getByRole("log", { name: "Messages" }).getByText("I can help with this."))).toBeVisible();
  });
});

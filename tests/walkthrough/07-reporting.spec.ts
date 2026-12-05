import { emailOf, nameOf, q } from "./helpers";
import { expect, goTo, sendReport, shown, test } from "./fixtures";

test.describe("Reporting (US8.1)", () => {
  test("report a profile, a Need Board post and a chat message, each with a reason", async ({ signedInAs, allowErrors }, info) => {
    const project = info.project.name;
    const student = await signedInAs("student");
    const peer = await signedInAs("peer");
    allowErrors(/HTTP 409: POST .*\/api\/v1\/reports/, /Failed to load resource.*409/);

    // A post to report: the student posts a need
    await goTo(student, "Need Board");
    await shown(student.getByRole("link", { name: /Post a need/ })).first().click();
    await shown(student.getByLabel("Course advice")).check();
    await student.getByLabel("Title").fill(`Walk report post ${project}`);
    await student.getByLabel("Details").fill("Something the team should look at.");
    await student.getByRole("button", { name: "Publish" }).click();
    await expect(student).toHaveURL(/\/board\/my-posts\/[0-9a-f-]{36}$/);

    // 1. The peer reports the post from the board
    await goTo(peer, "Need Board");
    await expect(shown(peer.getByText(`Walk report post ${project}`))).toBeVisible();
    await shown(peer.getByRole("button", { name: "Report this post" })).first().click();
    await peer.getByRole("button", { name: "Send report" }).click(); // no reason yet
    await expect(peer.getByText("Give a reason")).toBeVisible();
    await sendReport(peer, "Walk run: a post to review");

    // Reporting the same post again is refused with a clear message
    await shown(peer.getByRole("button", { name: "Report this post" })).first().click();
    await peer.getByRole("textbox", { name: "Reason" }).fill("Walk run: again");
    await peer.getByRole("button", { name: "Send report" }).click();
    await expect(peer.getByText(/already reported this/)).toBeVisible();
    await peer.getByRole("button", { name: "Cancel" }).click();

    // 2. The peer reports the third member's profile
    await goTo(peer, "Directory");
    await peer.getByLabel(/Search members by name/).fill(nameOf("third", project));
    await peer.getByRole("button", { name: "Search" }).click();
    await shown(peer.getByRole("link", { name: /View profile/ })).first().click();
    await expect(shown(peer.getByRole("heading", { name: nameOf("third", project), level: 1 }))).toBeVisible();
    await peer.getByRole("button", { name: new RegExp(`Report ${nameOf("third", project)}.s profile`) }).click();
    await sendReport(peer, "Walk run: a profile to review");

    // 3. The peer reports a message in the private chat with the student
    await goTo(peer, "Messages");
    await peer.getByRole("list", { name: "Chats" }).getByRole("link", { name: new RegExp(nameOf("student", project)) }).click();
    await expect(shown(peer.getByRole("log", { name: "Messages" }).getByText("Hi, thanks for accepting!"))).toBeVisible();
    await shown(peer.getByRole("button", { name: "Report this message" })).first().click();
    await sendReport(peer, "Walk run: a chat message to review");

    // All three reports reached the queue (a toast from an earlier report could hide a failed one)
    const sent = await q<{ targetType: string }>(`select r."targetType" from "Report" r join "User" u on u.id = r."reporterId" where u.email = $1 order by r."createdAt"`, [emailOf("peer", project)]);
    expect(sent.map((r) => r.targetType).sort()).toEqual(expect.arrayContaining(["MESSAGE", "POST", "PROFILE"]));

    // Nobody is offered a Report button on their own content
    await expect(student.getByRole("button", { name: /^Report/ })).toHaveCount(0);
  });
});

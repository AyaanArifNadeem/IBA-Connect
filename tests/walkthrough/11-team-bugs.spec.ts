import { nameOf } from "./helpers";
import { expect, goTo, shown, test } from "./fixtures";

// Bugs found by the team in manual testing on 6 Dec 2026 (BUG-5 to BUG-9)
test.describe("Fixes from team testing (BUG-5 to BUG-9)", () => {
  test("BUG-5: the unread badge goes down after the chat is read, without a reload", async ({ signedInAs }, info) => {
    const project = info.project.name;
    // "third" reads, "peer" writes. No other walkthrough uses this pair, so no unread message is left over.
    const reader = await signedInAs("third");
    const writer = await signedInAs("peer");

    // Connect the two members (skipped when an earlier try of this test already did it)
    await goTo(reader, "Directory");
    await reader.getByLabel(/Search members by name/).fill(nameOf("peer", project));
    await reader.getByRole("button", { name: "Search" }).click();
    await shown(reader.getByRole("link", { name: /View profile/ })).first().click();
    await expect(shown(reader.getByRole("heading", { level: 1, name: nameOf("peer", project) }))).toBeVisible();
    if (await reader.getByRole("button", { name: "Connect", exact: true }).count()) {
      await reader.getByRole("button", { name: "Connect", exact: true }).click();
      await reader.getByLabel("Why are you reaching out?").fill("Can we study together?");
      await reader.getByRole("button", { name: "Send request" }).click();
      await expect(reader.getByRole("button", { name: /Request sent|Pending/ })).toBeVisible();
      await goTo(writer, "Requests");
      await writer.getByRole("button", { name: /^Accept/ }).click();
      await shown(writer.getByRole("link", { name: /Accepted \(1\)/ })).click();
    }

    // Nothing unread yet: no badge
    await goTo(reader, "Dashboard");
    await expect(shown(reader.getByLabel(/unread messages/))).toHaveCount(0);

    // The writer writes to the reader
    await goTo(writer, "Messages");
    await writer.getByRole("list", { name: "Chats" }).getByRole("link", { name: new RegExp(nameOf("third", project)) }).click();
    await writer.getByLabel("Write a message").fill("Are you free tomorrow?");
    await writer.getByRole("button", { name: "Send", exact: true }).click();
    await expect(shown(writer.getByRole("log", { name: "Messages" }).getByText("Are you free tomorrow?")).last()).toBeVisible();

    // The reader reloads and sees one unread message on the Messages item, opens the chat, then goes back
    await reader.reload();
    await expect(shown(reader.getByLabel("1 unread messages"))).toBeVisible();
    await goTo(reader, "Messages");
    await reader.getByRole("list", { name: "Chats" }).getByRole("link", { name: new RegExp(nameOf("peer", project)) }).click();
    await expect(shown(reader.getByRole("log", { name: "Messages" }).getByText("Are you free tomorrow?")).last()).toBeVisible();
    await goTo(reader, "Dashboard");
    await expect(shown(reader.getByLabel(/unread messages/))).toHaveCount(0);
    await goTo(reader, "Messages");
    await expect(shown(reader.getByLabel(/unread messages/))).toHaveCount(0);
  });

  test("BUG-6: Edit profile is a button on your own profile and an item in the account menu, and not on other profiles", async ({ signedInAs }, info) => {
    const project = info.project.name;
    const student = await signedInAs("student");

    // The account menu
    await student.getByRole("button", { name: "Account menu" }).click();
    await student.getByRole("menuitem", { name: /Edit profile/ }).click();
    await expect(student).toHaveURL(/\/profile\/edit$/);
    await expect(student.getByRole("heading", { name: "Edit profile" })).toBeVisible();

    // The button next to the name on your own profile
    await student.getByRole("button", { name: "Account menu" }).click();
    await student.getByRole("menuitem", { name: /My profile/ }).click();
    await expect(student).toHaveURL(/\/members\/[0-9a-f-]{36}$/);
    await expect(shown(student.getByRole("heading", { level: 1, name: nameOf("student", project) }))).toBeVisible();
    await shown(student.getByRole("link", { name: "Edit profile", exact: true })).click();
    await expect(student).toHaveURL(/\/profile\/edit$/);

    // Another member's profile has no such button
    await goTo(student, "Directory");
    await student.getByLabel(/Search members by name/).fill(nameOf("peer", project));
    await student.getByRole("button", { name: "Search" }).click();
    await shown(student.getByRole("link", { name: /View profile/ })).first().click();
    await expect(shown(student.getByRole("heading", { level: 1, name: nameOf("peer", project) }))).toBeVisible();
    await expect(shown(student.getByRole("link", { name: "Edit profile", exact: true }))).toHaveCount(0);
  });

  test("BUG-7: Register links to the community rules page, which opens in a new tab and keeps the form", async ({ visitor }) => {
    const page = await visitor();
    await page.goto("/register");
    await page.getByPlaceholder("Ahsan Haris").fill("Sara Raza");

    const [rules] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("link", { name: "community rules" }).click()]);
    await expect(rules).toHaveURL(/\/rules$/);
    await expect(rules.getByRole("heading", { name: "Community rules" })).toBeVisible();
    await expect(rules.getByRole("listitem")).toHaveCount(7);
    await expect(rules.getByText("Be respectful.")).toBeVisible();
    await expect(rules.getByText("Admins review every report.")).toBeVisible();
    await rules.close();

    // The form is still there and the checkbox still works from its words
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByPlaceholder("Ahsan Haris")).toHaveValue("Sara Raza");
    await page.getByText("I agree to the").click({ position: { x: 5, y: 5 } }); // the words, not the link
    await expect(page.getByRole("checkbox", { name: /community rules/ })).toBeChecked();
  });

  test("BUG-7: the rules page also opens when signed in", async ({ signedInAs }) => {
    const student = await signedInAs("student");
    await student.goto("/rules");
    await expect(student.getByRole("heading", { name: "Community rules" })).toBeVisible();
    await expect(student.getByRole("listitem")).toHaveCount(7);
  });

  test("BUG-8: an expired or wrong password reset link opens Forgot password with a clear message", async ({ visitor }) => {
    const page = await visitor();
    await page.goto("/auth/confirm?token_hash=not-a-real-token&type=recovery");
    await expect(page).toHaveURL(/\/forgot-password\?error=(expired|invalid)$/);
    await expect(page.getByText(/This reset link (has expired|is not valid)\. Enter your email to get a new one\./)).toBeVisible();
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
    await expect(page.getByText("Verification links")).toHaveCount(0);

    // A sign-up link keeps the old behaviour
    await page.goto("/auth/confirm?token_hash=not-a-real-token&type=signup");
    await expect(page).toHaveURL(/\/verify\?error=(expired|invalid)$/);
    await expect(page.getByRole("heading", { name: /This link (has expired|is not valid)/ })).toBeVisible();
  });

  test("BUG-9: the password rules are shown from the start and each is ticked when met", async ({ visitor }) => {
    const page = await visitor();
    await page.goto("/register");
    const rules = page.getByRole("list", { name: "Password rules" });
    const met = (rule: string) => rules.locator(`[data-rule="${rule}"]`);
    const password = page.locator('input[type="password"]').first();

    // Before typing, nothing is ticked
    await expect(rules.getByRole("listitem")).toHaveCount(6);
    for (const rule of ["length", "upper", "lower", "number", "special", "spaces"]) await expect(met(rule)).toHaveAttribute("data-met", "false");

    await password.fill("abc");
    await expect(met("lower")).toHaveAttribute("data-met", "true");
    await expect(met("length")).toHaveAttribute("data-met", "false");
    await expect(met("upper")).toHaveAttribute("data-met", "false");

    await password.fill("Abcdef1!");
    for (const rule of ["length", "upper", "lower", "number", "special", "spaces"]) await expect(met(rule)).toHaveAttribute("data-met", "true");

    await password.fill("Abcdef1! x");
    await expect(met("spaces")).toHaveAttribute("data-met", "false");
  });

  test("BUG-9: Settings shows the same password rules under the new password", async ({ signedInAs }) => {
    const student = await signedInAs("student");
    await student.getByRole("button", { name: "Account menu" }).click();
    await student.getByRole("menuitem", { name: /Settings/ }).click();
    await expect(student).toHaveURL(/\/settings$/);
    const rules = shown(student.getByRole("list", { name: "Password rules" }));
    await expect(rules.getByRole("listitem")).toHaveCount(6);
    await student.getByLabel("New password", { exact: true }).fill("Newpass1!");
    await expect(rules.locator('[data-rule="special"]')).toHaveAttribute("data-met", "true");
  });
});

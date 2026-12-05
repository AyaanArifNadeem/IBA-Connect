import { type Page } from "@playwright/test";
import { PASSWORD, emailOf, nameOf } from "./helpers";
import { expect, shown, test } from "./fixtures";

const tabs = (page: Page) => page.getByRole("navigation", { name: "Admin sections" });
const reportCard = (page: Page, reason: string) => shown(page.getByRole("listitem").filter({ hasText: reason }));
const confirmIn = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });

test.describe("Admin panel (US8.2, US8.3, FR8.4, FR1.9, FR1.10)", () => {
  test("review reports: warn, hide, dismiss, suspend and reinstate, then the audit log", async ({ signedInAs, visitor, allowErrors }, info) => {
    const project = info.project.name;
    // A suspended member's sign-in is refused with 403 on purpose
    allowErrors(/HTTP 403: POST .*\/api\/v1\/auth\/sign-in/, /Failed to load resource.*403/);
    const admin = await signedInAs("admin");

    // The admin panel is reached from the account menu, and lands on the report queue
    await admin.getByRole("button", { name: "Account menu" }).click();
    await admin.getByRole("menuitem", { name: "Admin panel" }).click();
    await expect(admin).toHaveURL(/\/admin\/reports$/);
    await expect(shown(admin.getByRole("heading", { name: "Admin", level: 1 }))).toBeVisible();
    for (const label of ["Reports", "Suspended members", "Alumni codes & list", "Courses", "Audit log"]) {
      await expect(tabs(admin).getByRole("link", { name: label })).toBeVisible();
    }
    await expect(shown(admin.getByText(/5 open reports/))).toBeVisible();

    // Warn the member whose profile was reported
    const profile = reportCard(admin, "a profile to review");
    await expect(profile).toContainText(nameOf("third", project));
    await profile.getByRole("button", { name: "Warn" }).click();
    await page_warn(admin, "Please keep your profile respectful.");
    await expect(admin.getByText("Done. The action is in the audit log.")).toBeVisible();

    // Hide the reported post and the reported group message, dismiss the private chat message
    await reportCard(admin, "a post to review").getByRole("button", { name: "Hide / remove" }).click();
    await confirmIn(admin, "Hide or remove").click();
    await expect(reportCard(admin, "a post to review")).toHaveCount(0);
    await reportCard(admin, "a group message to review").getByRole("button", { name: "Hide / remove" }).click();
    await confirmIn(admin, "Hide or remove").click();
    await expect(reportCard(admin, "a group message to review")).toHaveCount(0);
    await reportCard(admin, "a chat message to review").getByRole("button", { name: "Dismiss" }).click();
    await confirmIn(admin, "Dismiss").click();
    await expect(reportCard(admin, "a chat message to review")).toHaveCount(0);

    // Suspend the member responsible for the reported group
    const group = reportCard(admin, "a group to review");
    await expect(group).toContainText(nameOf("student", project));
    await group.getByRole("button", { name: "Suspend" }).click();
    await confirmIn(admin, "Suspend").click();
    await expect(reportCard(admin, "a group to review")).toHaveCount(0);

    // Handled list
    await shown(admin.getByRole("link", { name: "Handled" })).click();
    await expect(admin).toHaveURL(/status=handled/);
    await expect(shown(admin.getByText(/Action taken by/).first())).toBeVisible();
    await expect(shown(admin.getByText(/Dismissed by/).first())).toBeVisible();

    // The suspended member cannot sign in, and appears under Suspended members
    const suspended = await visitor();
    await suspended.goto("/sign-in");
    await suspended.getByPlaceholder("name@khi.iba.edu.pk").fill(emailOf("student", project));
    await suspended.getByPlaceholder("••••••••").fill(PASSWORD);
    await suspended.getByRole("button", { name: "Sign in with Email" }).click();
    await expect(suspended.getByText(/account is suspended/i)).toBeVisible();
    await expect(suspended).toHaveURL(/\/sign-in/);

    await tabs(admin).getByRole("link", { name: "Suspended members" }).click();
    await expect(admin).toHaveURL(/\/admin\/suspended$/);
    await admin.getByRole("button", { name: `Reinstate ${nameOf("student", project)}` }).click();
    await confirmIn(admin, "Reinstate").click();
    await expect(shown(admin.getByText("No members are suspended."))).toBeVisible();

    // The reinstated member signs in again
    await suspended.getByRole("button", { name: "Sign in with Email" }).click();
    await expect(suspended).toHaveURL(/\/dashboard$/);

    // The warned member sees the warning right after signing in, and continues
    const warned = await visitor();
    await warned.goto("/sign-in");
    await warned.getByPlaceholder("name@khi.iba.edu.pk").fill(emailOf("third", project));
    await warned.getByPlaceholder("••••••••").fill(PASSWORD);
    await warned.getByRole("button", { name: "Sign in with Email" }).click();
    await expect(warned).toHaveURL(/\/warnings$/);
    await expect(warned.getByText("Please keep your profile respectful.")).toBeVisible();
    await warned.getByRole("button", { name: "I understand" }).click();
    await expect(warned).toHaveURL(/\/dashboard$/);

    // Audit log
    await tabs(admin).getByRole("link", { name: "Audit log" }).click();
    await expect(admin).toHaveURL(/\/admin\/audit$/);
    for (const text of ["Warned a member", "Hid or removed reported content", "Dismissed a report", "Suspended a member", "Reinstated a suspended member"]) {
      await expect(shown(admin.getByRole("cell", { name: text }).first())).toBeVisible();
    }
  });

  test("alumni codes, the alumni list and the course list", async ({ signedInAs }, info) => {
    const project = info.project.name;
    const admin = await signedInAs("admin");
    await admin.getByRole("button", { name: "Account menu" }).click();
    await admin.getByRole("menuitem", { name: "Admin panel" }).click();

    await tabs(admin).getByRole("link", { name: "Alumni codes & list" }).click();
    await expect(admin).toHaveURL(/\/admin\/alumni$/);
    await expect(shown(admin.getByText("Alumni codes").first())).toBeVisible();
    await expect(shown(admin.getByText("Alumni list").first())).toBeVisible();
    await admin.getByLabel("For (optional)").fill(`Walk code ${project}`);
    await admin.getByRole("button", { name: "New code" }).click();
    await expect(shown(admin.getByText(/IBA-[A-Z0-9]{4}-[A-Z0-9]{4}/).first())).toBeVisible();
    await shown(admin.getByRole("button", { name: "Revoke" })).first().click();
    await expect(shown(admin.getByText("revoked").first())).toBeVisible();

    await tabs(admin).getByRole("link", { name: "Courses" }).click();
    await expect(admin).toHaveURL(/\/admin\/courses$/);
    const code = project === "phone" ? "WLK102" : "WLK101";
    await admin.getByLabel("Code").fill(code);
    await admin.getByLabel("Title").fill(`Walkthrough course ${project}`);
    await admin.getByLabel("Department").selectOption({ index: 1 });
    await admin.getByRole("button", { name: "Add course" }).click();
    await expect(shown(admin.getByText(code).first())).toBeVisible();
    await admin.getByLabel("Filter courses").fill(code);
    await shown(admin.getByRole("button", { name: "Retire" })).first().click();
    await expect(shown(admin.getByRole("button", { name: "Restore" })).first()).toBeVisible();
  });
});

/** The warning dialog: write the message and send it. */
async function page_warn(admin: Page, text: string) {
  await admin.getByRole("textbox", { name: /Warning for/ }).fill(text);
  await admin.getByRole("button", { name: "Send warning" }).click();
}

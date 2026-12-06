import { type Page } from "@playwright/test";
import { PASSWORD, emailOf, nameOf } from "./helpers";
import { expect, goTo, groupTabs, shown, test } from "./fixtures";

async function fits(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
  expect(wide.page, `${where} is wider than the screen (${wide.page}px on a ${wide.screen}px screen)`).toBeLessThanOrEqual(wide.screen + 1);
}

test.describe("Sign up, verify, dashboard, directory paging, settings and 404 pages", () => {
  test("register: the form asks for what is missing, then a valid sign-up shows the check-your-email step", async ({ visitor }) => {
    const page = await visitor();
    // The server is not called: a real sign-up would send a real email
    await page.route("**/api/v1/auth/register", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ data: { message: "ok" } }) }));
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Register here" }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();

    await shown(page.getByRole("button", { name: "Create account" })).click();
    await expect(page.getByText("Please fill out all required fields")).toBeVisible();

    await shown(page.getByPlaceholder("Ahsan Haris")).fill("Walk Signup");
    await shown(page.getByPlaceholder("name@khi.iba.edu.pk")).first().fill("someone@gmail.com");
    await shown(page.getByPlaceholder("••••••••")).first().fill("Str0ng!Pass");
    await shown(page.getByPlaceholder("••••••••")).last().fill("Str0ng!Pass");
    await shown(page.getByLabel("I agree to the community rules")).check(); // BUG-3: the checkbox is now tied to its words
    await shown(page.getByRole("button", { name: "Create account" })).click();
    await expect(page.getByText("Only @khi.iba.edu.pk accounts can join").first()).toBeVisible();

    await shown(page.getByPlaceholder("name@khi.iba.edu.pk")).first().fill("e2e.walk.signup@khi.iba.edu.pk");
    await shown(page.getByPlaceholder("••••••••")).first().fill("weak");
    await shown(page.getByPlaceholder("••••••••")).last().fill("weak");
    await shown(page.getByRole("button", { name: "Create account" })).click();
    await expect(page.getByText(/Password must be at least 8 characters/)).toBeVisible();

    await shown(page.getByPlaceholder("••••••••")).first().fill("Str0ng!Pass");
    await shown(page.getByPlaceholder("••••••••")).last().fill("Str0ng!Pass");
    await shown(page.getByRole("button", { name: "Create account" })).click();
    await expect(page.getByText(/check your email|verification/i).first()).toBeVisible();
  });

  test("an account whose email is not verified yet is sent to the verify page, with a way back", async ({ visitor, allowErrors }, info) => {
    allowErrors(/HTTP 403: POST .*\/api\/v1\/auth\/sign-in/, /Failed to load resource.*403/); // the server refuses an unverified sign-in
    const page = await visitor();
    await page.goto("/sign-in");
    await page.getByPlaceholder("name@khi.iba.edu.pk").fill(emailOf("unverified", info.project.name));
    await page.getByPlaceholder("••••••••").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in with Email" }).click();
    await expect(page).toHaveURL(/\/verify\?error=unverified$/);
    await expect(page.getByRole("heading", { name: "Verify your email first" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send a new link" })).toBeVisible();
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("dashboard: the tiles and shortcuts lead to their pages", async ({ signedInAs }) => {
    const page = await signedInAs("student");
    for (const [tile, url] of [["Pending requests", /\/requests$/], ["Unread messages", /\/messages$/], ["My open posts", /\/board\/my-posts/], ["Connections", /\/requests\?view=accepted/]] as const) {
      await goTo(page, "Dashboard");
      await shown(page.getByRole("link", { name: new RegExp(tile) })).first().click();
      await expect(page).toHaveURL(url);
    }
    await goTo(page, "Dashboard");
    await page.getByRole("link", { name: "Find people" }).click();
    await expect(page).toHaveURL(/\/directory$/);
    await goTo(page, "Dashboard");
    await shown(page.getByRole("link", { name: "Post a need" })).first().click();
    await expect(page).toHaveURL(/\/board\/new$/);
  });

  test("directory: the pager moves to page 2 and back", async ({ signedInAs }) => {
    const page = await signedInAs("student");
    await goTo(page, "Directory");
    await page.getByRole("link", { name: /Next/ }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(shown(page.getByRole("heading", { level: 2 })).first()).toBeVisible();
    await page.getByRole("link", { name: /Prev/ }).click();
    await expect(page).not.toHaveURL(/page=2/);
  });

  test("settings: change password asks for what is missing; deactivate and delete ask first and can be cancelled", async ({ signedInAs, allowErrors }) => {
    allowErrors(/HTTP 400: POST .*\/api\/v1\/auth\/change-password/, /Failed to load resource.*400/);
    const page = await signedInAs("student");
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.locator("[id$='-error'], [role='alert']:not(#__next-route-announcer__)").first()).toBeVisible();

    await page.getByRole("button", { name: "Deactivate", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Deactivate your account?" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Delete account" }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Delete your account?" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a page that does not exist, and a group you are not in, show a proper not-found page with a way out", async ({ signedInAs, allowErrors }) => {
    // BUG-2 (low): a missing member, group, chat or post shows the 404 page, but the browser console logs
    // "Minified React error #419" and the HTTP status is 200 (the page was already streaming). Not visible to members.
    allowErrors(/HTTP 404/, /Failed to load resource.*404/, /Minified React error #419/);
    const page = await signedInAs("student");
    await page.goto("/this-page-does-not-exist");
    await expect(page.getByText(/not found|could not be found|404/i).first()).toBeVisible();
    await page.goto("/groups/00000000-0000-4000-8000-000000000000");
    await expect(page.getByText(/not found|could not be found|404/i).first()).toBeVisible();
    // Whatever the page offers, the menu still works from here
    await goTo(page, "Dashboard");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("group pages and profile pages fit the screen", async ({ signedInAs }, info) => {
    const page = await signedInAs("student");
    const project = info.project.name;
    await goTo(page, "Groups");
    await shown(page.getByRole("link", { name: /Create a group/ })).first().click();
    await page.getByLabel("Group name").fill(`Walk Fit ${project}`);
    await page.getByLabel("Study group").check();
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
    await fits(page, "Group: Files");
    const tabs = groupTabs(page);
    await tabs.getByRole("link", { name: "Chat" }).click();
    await fits(page, "Group: Chat");
    await tabs.getByRole("link", { name: "Members & settings" }).click();
    await page.getByRole("button", { name: "Make an invite link" }).click();
    await expect(page.getByRole("textbox", { name: "Invite link" })).toBeVisible();
    await fits(page, "Group: Members & settings");
    await page.getByRole("link", { name: /My groups/ }).first().click();
    await fits(page, "My groups with a group");
    await goTo(page, "Directory");
    await page.getByLabel(/Search members by name/).fill(nameOf("peer", project));
    await page.getByRole("button", { name: "Search" }).click();
    await shown(page.getByRole("link", { name: /View profile/ })).first().click();
    await fits(page, "A member profile");
  });
});

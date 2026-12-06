import { emailOf } from "./helpers";
import { expect, test } from "./fixtures";

test.describe("Sign in, Microsoft page, forgot password, register", () => {
  test("the sign-in page: Microsoft button opens the info page and Back to sign in returns", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await page.getByRole("button", { name: "Sign in with Microsoft (IBA)" }).click();
    await expect(page).toHaveURL(/\/sign-in\/microsoft$/);
    await expect(page.getByRole("heading", { name: "Microsoft sign-in is not available yet." })).toBeVisible();
    await expect(page.getByText(/insufficient privileges/)).toBeVisible();
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("a wrong password is refused with a clear message, then the right one signs in and the member can sign out", async ({ page, allowErrors }, info) => {
    allowErrors(/HTTP 401: POST .*\/api\/v1\/auth\/sign-in/, /Failed to load resource.*401/);
    await page.goto("/sign-in");
    await page.getByPlaceholder("name@khi.iba.edu.pk").fill(emailOf("student", info.project.name));
    await page.getByPlaceholder("••••••••").fill("Definitely-wrong-1!");
    await page.getByRole("button", { name: "Sign in with Email" }).click();
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in$/);

    await page.getByPlaceholder("••••••••").fill(process.env.DEMO_ACCOUNT_PASSWORD!);
    await page.getByRole("button", { name: "Sign in with Email" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: /Sign out/ }).click();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("Forgot password and Register here open their pages and the links lead back", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: /Forgot password/ }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole("button", { name: /reset|send/i }).first()).toBeVisible();
    await page.goBack();
    await page.getByRole("link", { name: "Register here" }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole("button", { name: /create|register|sign up/i }).first()).toBeVisible();
    await page.goBack();
    await page.getByRole("link", { name: "Verify your status" }).click();
    await expect(page).toHaveURL(/\/verify-alumni$/);
  });
});

import { expect, test } from "./fixtures";

test.describe("Profile setup and editing (US1.5, US1.6, US2.7)", () => {
  test("a new member finishes profile setup with a gender, then edits the profile and changes it", async ({ signedInAs }) => {
    const page = await signedInAs("newbie");
    await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();

    // Finishing with nothing filled in says what is missing and stays on the page
    await page.getByRole("button", { name: "Finish setup" }).click();
    await expect(page).toHaveURL(/\/profile\/setup$/);
    await expect(page.getByText("Choose your batch")).toBeVisible();

    await page.getByLabel("Gender (optional)").selectOption({ label: "Female" });
    await page.getByLabel("Batch (year of intake)").selectOption("2023");
    await page.getByLabel("Current semester").selectOption("4");
    await page.getByLabel("Programme").selectOption({ index: 1 });
    await page.getByLabel("Department").selectOption({ index: 1 });
    await page.getByLabel("Short bio").fill("Second year student who likes databases.");
    await page.getByLabel("Skills").fill("Python");
    await page.getByLabel("Skills").press("Enter");
    await expect(page.getByRole("list", { name: "Your skills" })).toContainText("Python");
    await page.getByRole("button", { name: "Finish setup" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Profile page, from the account menu
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: /My profile/ }).click();
    await expect(page).toHaveURL(/\/members\/[0-9a-f-]{36}$/); // My profile opens the member's own page
    await expect(page.getByText(/Batch 2023 · Semester 4 · Female/)).toBeVisible();
    await page.getByRole("link", { name: "Edit your profile" }).click();
    await expect(page).toHaveURL(/\/profile\/edit$/);
    await expect(page.getByLabel("Gender (optional)")).toHaveValue("FEMALE");

    await page.getByLabel("Gender (optional)").selectOption({ label: "N/A" });
    await page.getByLabel("Short bio").fill("Second year student. Changed my bio.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(/\/members\/[0-9a-f-]{36}$/); // My profile opens the member's own page
    await expect(page.getByRole("link", { name: "Edit your profile" })).toBeVisible(); // the new page has loaded
    await expect(page.getByText(/Batch 2023 · Semester 4 · N\/A/)).toBeVisible();
    // The previous page can stay in the DOM, hidden, so look only at what is shown
    await expect(page.getByText("Changed my bio.").filter({ visible: true })).toBeVisible();
  });
});

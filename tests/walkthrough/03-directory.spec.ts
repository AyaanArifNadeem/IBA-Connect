import { nameOf } from "./helpers";
import { expect, goTo, shown, test } from "./fixtures";

test.describe("Directory search and filters (US2.1 to US2.7)", () => {
  test("search by name, open a profile and come back; use the filters, see the chips, clear them", async ({ signedInAs }, info) => {
    const page = await signedInAs("student");
    const project = info.project.name;
    const peer = nameOf("peer", project);

    await goTo(page, "Directory");
    await expect(page).toHaveURL(/\/directory$/);
    await expect(page.getByRole("heading", { name: "Directory", level: 1 })).toBeVisible();
    await expect(shown(page.getByRole("heading", { level: 2 })).first()).toBeVisible();

    // Search
    await page.getByRole("searchbox", { name: /Search members/ }).or(page.getByLabel(/Search members by name/)).fill(peer);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/q=/);
    await expect(shown(page.getByRole("heading", { name: peer, level: 2 }))).toBeVisible();

    // Open the profile, then use the link back to the directory
    await shown(page.getByRole("link", { name: new RegExp(`View profile.*${peer}`) })).click();
    await expect(page).toHaveURL(/\/members\/[0-9a-f-]{36}$/);
    await expect(shown(page.getByRole("heading", { name: peer, level: 1 }))).toBeVisible();
    await page.getByRole("link", { name: /Back to the directory/ }).click();
    await expect(page).toHaveURL(/\/directory/);

    // Filters: on a phone they sit behind a Filters button
    if (project === "phone") await page.getByRole("button", { name: /^Filters/ }).click();
    await shown(page.getByLabel("5 · Department")).selectOption({ label: "Computer Science" });
    await shown(page.getByRole("button", { name: "Apply filters" })).click();
    await expect(page).toHaveURL(/department=/);
    const chips = page.getByRole("list", { name: "Filters in use" });
    await expect(chips).toContainText("Computer Science");

    // Gender filter combines with the department filter; nobody in the throwaway data chose a gender
    if (project === "phone") await page.getByRole("button", { name: /^Filters/ }).click();
    await shown(page.getByLabel("6 · Gender")).selectOption({ label: "Female" });
    await shown(page.getByRole("button", { name: "Apply filters" })).click();
    await expect(page).toHaveURL(/gender=FEMALE/);
    await expect(chips).toContainText("Female");

    // Removing a chip (a link) removes that filter; the list updates
    await chips.getByRole("link", { name: /Female/ }).click();
    await expect(page).not.toHaveURL(/gender=/);
    await expect(page).toHaveURL(/department=/);
    await chips.getByRole("link", { name: /Computer Science/ }).click();
    await expect(page).not.toHaveURL(/department=/);
  });

  test("a search with no matches says so and offers to clear it", async ({ signedInAs }) => {
    const page = await signedInAs("student");
    await goTo(page, "Directory");
    await page.getByLabel(/Search members by name/).fill("zzzznomatchzzzz");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("No members found.")).toBeVisible();
    await page.getByRole("link", { name: "Clear the search and filters" }).click();
    await expect(page).toHaveURL(/\/directory$/);
  });
});

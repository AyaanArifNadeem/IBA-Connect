import { type Page } from "@playwright/test";
import { expect, goTo, shown, test } from "./fixtures";

/** A page that scrolls sideways at this width has content wider than the screen (NFR13). */
async function fits(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
  expect(wide.page, `${where} is wider than the screen (${wide.page}px on a ${wide.screen}px screen)`).toBeLessThanOrEqual(wide.screen + 1);
}

test.describe("Every main page fits the screen (NFR13)", () => {
  test("member pages", async ({ signedInAs }) => {
    const page = await signedInAs("student");
    await fits(page, "Dashboard");
    for (const [item, name] of [["Directory", "Directory"], ["Need Board", "Need Board"], ["Groups", "My groups"], ["Messages", "Messages"], ["Requests", "Requests"]] as const) {
      await goTo(page, item);
      await expect(shown(page.getByRole("heading", { name, level: 1 }).or(page.getByRole("heading", { level: 1 }))).first()).toBeVisible();
      await fits(page, item);
    }
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await fits(page, "Settings");
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "My profile" }).click();
    await fits(page, "My profile");
  });

  test("admin pages", async ({ signedInAs }) => {
    const page = await signedInAs("admin");
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Admin panel" }).click();
    const tabs = page.getByRole("navigation", { name: "Admin sections" });
    for (const label of ["Reports", "Suspended members", "Alumni codes & list", "Courses", "Audit log"]) {
      await tabs.getByRole("link", { name: label }).click();
      await fits(page, `Admin: ${label}`);
    }
  });
});

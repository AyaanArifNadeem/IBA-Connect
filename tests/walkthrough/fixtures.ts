/* eslint-disable react-hooks/rules-of-hooks -- Playwright's "use" callback is not a React hook */
import { type Browser, type BrowserContext, type Locator, type Page, expect, test as base } from "@playwright/test";
import { PASSWORD, emailOf, type Role } from "./helpers";

/** What went wrong in the browser while a page was used. */
const allowedByTest = new Map<string, RegExp[]>();

class Watch {
  problems: string[] = [];
  constructor(page: Page, label: string, private testId: string) {
    const add = (text: string) => this.problems.push(`[${label}] ${text}`);
    page.on("console", (m) => m.type() === "error" && add(`console error: ${m.text()}`));
    page.on("pageerror", (e) => add(`page error: ${e.message}`));
    page.on("requestfailed", (r) => {
      const why = r.failure()?.errorText ?? "";
      // A request that the browser cancelled itself (the page moved on) is not a failure
      if (!/ERR_ABORTED|NS_BINDING_ABORTED/.test(why)) add(`request failed: ${r.method()} ${r.url()} (${why})`);
    });
    page.on("response", (r) => r.status() >= 400 && add(`HTTP ${r.status()}: ${r.request().method()} ${r.url()}`));
  }
  unexpected() {
    const allowed = allowedByTest.get(this.testId) ?? [];
    return this.problems.filter((p) => !allowed.some((re) => re.test(p)));
  }
}

type Fixtures = {
  /** The default page, with browser errors watched. */
  page: Page;
  /** Allow expected browser errors on any page of this test. */
  allowErrors: (...patterns: RegExp[]) => void;
  /** Open a new browser window signed in as one of the throwaway accounts, through the sign-in page. */
  signedInAs: (role: Role) => Promise<Page>;
  /** Open a new browser window that is signed out. */
  visitor: () => Promise<Page>;
};

export const test = base.extend<Fixtures>({
  page: async ({ page }, use, info) => {
    const watch = new Watch(page, "main", info.testId);
    watches.set(info.testId, [...(watches.get(info.testId) ?? []), watch]);
    await use(page);
  },
  allowErrors: async ({}, use, info) => {
    // Failures a test expects (for example a refused password); they cover every window of the test, also ones opened later
    await use((...patterns) => allowedByTest.set(info.testId, [...(allowedByTest.get(info.testId) ?? []), ...patterns]));
  },
  signedInAs: async ({ browser }, use, info) => {
    const contexts: BrowserContext[] = [];
    await use(async (role) => {
      const { page, context } = await openWindow(browser, info.project.use.viewport ?? null, info.project.use.userAgent);
      contexts.push(context);
      const watch = new Watch(page, role, info.testId);
      watches.set(info.testId, [...(watches.get(info.testId) ?? []), watch]);
      await signIn(page, role, info.project.name);
      return page;
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
  visitor: async ({ browser }, use, info) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const { page, context } = await openWindow(browser, info.project.use.viewport ?? null, info.project.use.userAgent);
      contexts.push(context);
      watches.set(info.testId, [...(watches.get(info.testId) ?? []), new Watch(page, "visitor", info.testId)]);
      return page;
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
});

const watches = new Map<string, Watch[]>();

// After every test, fail it if any watched page logged an error that the test did not expect
test.afterEach(async ({}, info) => {
  const all = (watches.get(info.testId) ?? []).flatMap((w) => w.unexpected());
  watches.delete(info.testId);
  allowedByTest.delete(info.testId);
  expect(all, "browser console errors, page errors, failed requests or HTTP errors").toEqual([]);
});

/** A different client address for every window, so the app's per-address sign-in limit never mixes tests. */
const freshIp = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

async function openWindow(browser: Browser, viewport: { width: number; height: number } | null, userAgent?: string) {
  const context = await browser.newContext({ viewport: viewport ?? undefined, userAgent, extraHTTPHeaders: { "x-forwarded-for": freshIp() } });
  return { context, page: await context.newPage() };
}

/** Sign in the way a person does: from the sign-in page, with the email and password fields and the button. */
export async function signIn(page: Page, role: Role, project: string) {
  await page.goto("/sign-in");
  await page.getByPlaceholder("name@khi.iba.edu.pk").fill(emailOf(role, project));
  await page.getByPlaceholder("••••••••").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in with Email" }).click();
  await expect(page).toHaveURL(role === "newbie" ? /\/profile\/setup$/ : /\/dashboard$/);
}

/** Only what is on screen: Next keeps the previous page in the DOM, hidden, so plain text lookups can match twice. */
export const shown = (locator: Locator) => locator.filter({ visible: true });

/** The main menu: the top bar on a computer, the bottom bar on a phone (the other one is hidden). */
export const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** The phone bar uses short labels (wireframe P21). */
const PHONE_LABEL: Record<string, string> = { Dashboard: "Home", Directory: "People", "Need Board": "Board", Messages: "Chat" };
export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

/** Click a main menu item by the name a person sees on this screen size. */
export async function goTo(page: Page, item: "Dashboard" | "Directory" | "Need Board" | "Groups" | "Messages" | "Requests") {
  const name = isPhone(page) ? (PHONE_LABEL[item] ?? item) : item;
  await mainNav(page).getByRole("link", { name: new RegExp(`^${name}`) }).click();
  // Wait for the new page the way a person does: the address changes and the page stops loading
  await expect(page).toHaveURL(new RegExp(`/${PATH[item]}(?:[/?]|$)`));
  await page.waitForLoadState("networkidle");
}

const PATH: Record<string, string> = { Dashboard: "dashboard", Directory: "directory", "Need Board": "board", Groups: "groups", Messages: "messages", Requests: "requests" };

/**
 * Fill in the open Report dialog and send it, then check the server really accepted it (201).
 * The "Report sent" toast alone is not proof: a toast from an earlier report can still be on screen.
 */
export async function sendReport(page: Page, reason: string) {
  await page.getByRole("textbox", { name: "Reason" }).fill(reason);
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/v1/reports") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Send report" }).click(),
  ]);
  const body = await answer.text();
  expect(answer.status(), `report answer: ${body}`).toBe(201);
}

/** The Files / Chat / Members & settings tabs of the group that is on screen. */
export const groupTabs = (page: Page) => shown(page.getByRole("navigation", { name: "Group" }));

export { expect };

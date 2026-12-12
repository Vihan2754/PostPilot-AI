import { test, expect, type Page } from "@playwright/test";

const stamp = Date.now();
const user = { name: "E2E Tester", email: `e2e+${stamp}@example.com`, password: "E2e-Passw0rd!" };

async function registerWithBusiness(page: Page) {
  await page.goto("/register");
  await page.getByLabel("Name").fill(user.name);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/settings/);

  await page.getByLabel("Business name").fill("Slice Society");
  await page.getByLabel("Industry").fill("Pizzeria");
  await page.getByLabel("What does the business do?").fill("A neighbourhood pizzeria with a wood fired oven.");
  await page.getByLabel("Target audience").fill("Local families");
  await page.getByLabel("Brand voice").fill("Warm and playful");
  await page.getByLabel("Verified business facts").fill("Open Tuesday to Sunday");
  await page.getByRole("button", { name: "Create business" }).click();
  await expect(page).toHaveURL(/\/content-studio/);
}

async function createDraft(page: Page, title: string, caption: string) {
  await page.goto("/posts/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Caption").fill(caption);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

test.describe.serial("PostPilot main journey", () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => { page = await (await browser.newContext()).newPage(); await registerWithBusiness(page); });
  test.afterAll(async () => { await page.context().close(); });

  test("protected pages and APIs require a session", async ({ browser }) => {
    const anon = await browser.newContext();
    const res = await anon.request.get("/api/posts");
    expect(res.status()).toBe(401);
    const p = await anon.newPage();
    await p.goto("/dashboard");
    await expect(p).toHaveURL(/\/login/);
    await anon.close();
  });

  test("a draft cannot be published: no publish control until it is approved", async () => {
    await createDraft(page, "Draft only", "Fresh dough every morning.");
    await expect(page.getByRole("button", { name: "Publish now" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Submit for approval" })).toBeVisible();
  });

  test("create, approve and publish: the worker moves the job to Published (simulated)", async () => {
    await createDraft(page, "Friday special", "Fresh dough every morning, baked in our wood fired oven.");
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Publish now" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    // Needs the worker. The page polls every few seconds while the job is live.
    await expect(page.getByText("Published (simulated)").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
    await expect(page.getByText("Approval history")).toBeVisible();
  });

  test("an unsupported claim blocks approval until acknowledged", async () => {
    await createDraft(page, "Big sale", "Get 50% off every pizza this week!");
    await expect(page.getByText(/unsupported/i).first()).toBeVisible();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toBeDisabled();
    await page.getByRole("checkbox").check();
    await expect(approve).toBeEnabled();
  });

  test("dashboard and publishing activity show the published job from the database", async () => {
    await page.goto("/dashboard");
    await expect(page.getByText("Total posts")).toBeVisible();
    await page.goto("/publishing");
    await expect(page.getByText("Published (simulated)").first()).toBeVisible();
    await page.goto("/calendar");
    await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  });
});

# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: journey.spec.ts >> PostPilot main journey >> protected pages and APIs require a session
- Location: e2e\journey.spec.ts:37:3

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /\/settings/
Received string:  "http://localhost:3000/register"
Timeout: 20000ms

Call log:
  - Expect "toHaveURL" with timeout 20000ms
    42 × locator resolved to <html lang="en" class="__variable_855f89 light">…</html>
       - unexpected value "http://localhost:3000/register"

```

```yaml
- main:
  - heading "Create your account" [level=1]
  - text: Name
  - textbox "Name": E2E Tester
  - text: Email
  - textbox "Email": e2e+1797073156078@example.com
  - text: Password
  - textbox "Password At least 8 characters": E2e-Passw0rd!
  - text: At least 8 characters
  - button "Please wait…" [disabled]
  - paragraph:
    - text: Already registered?
    - link "Sign in":
      - /url: /login
- region "Notifications alt+T"
- alert
```

# Test source

```ts
  1  | import { test, expect, type Page } from "@playwright/test";
  2  | 
  3  | const stamp = Date.now();
  4  | const user = { name: "E2E Tester", email: `e2e+${stamp}@example.com`, password: "E2e-Passw0rd!" };
  5  | 
  6  | async function registerWithBusiness(page: Page) {
  7  |   await page.goto("/register");
  8  |   await page.getByLabel("Name").fill(user.name);
  9  |   await page.getByLabel("Email").fill(user.email);
  10 |   await page.getByLabel("Password").fill(user.password);
  11 |   await page.getByRole("button", { name: "Create account" }).click();
> 12 |   await expect(page).toHaveURL(/\/settings/);
     |                      ^ Error: expect(page).toHaveURL(expected) failed
  13 | 
  14 |   await page.getByLabel("Business name").fill("Slice Society");
  15 |   await page.getByLabel("Industry").fill("Pizzeria");
  16 |   await page.getByLabel("What does the business do?").fill("A neighbourhood pizzeria with a wood fired oven.");
  17 |   await page.getByLabel("Target audience").fill("Local families");
  18 |   await page.getByLabel("Brand voice").fill("Warm and playful");
  19 |   await page.getByLabel("Verified business facts").fill("Open Tuesday to Sunday");
  20 |   await page.getByRole("button", { name: "Create business" }).click();
  21 |   await expect(page).toHaveURL(/\/content-studio/);
  22 | }
  23 | 
  24 | async function createDraft(page: Page, title: string, caption: string) {
  25 |   await page.goto("/posts/new");
  26 |   await page.getByLabel("Title").fill(title);
  27 |   await page.getByLabel("Caption").fill(caption);
  28 |   await page.getByRole("button", { name: "Create draft" }).click();
  29 |   await expect(page.getByRole("heading", { name: title })).toBeVisible();
  30 | }
  31 | 
  32 | test.describe.serial("PostPilot main journey", () => {
  33 |   let page: Page;
  34 |   test.beforeAll(async ({ browser }) => { page = await (await browser.newContext()).newPage(); await registerWithBusiness(page); });
  35 |   test.afterAll(async () => { await page.context().close(); });
  36 | 
  37 |   test("protected pages and APIs require a session", async ({ browser }) => {
  38 |     const anon = await browser.newContext();
  39 |     const res = await anon.request.get("/api/posts");
  40 |     expect(res.status()).toBe(401);
  41 |     const p = await anon.newPage();
  42 |     await p.goto("/dashboard");
  43 |     await expect(p).toHaveURL(/\/login/);
  44 |     await anon.close();
  45 |   });
  46 | 
  47 |   test("a draft cannot be published: no publish control until it is approved", async () => {
  48 |     await createDraft(page, "Draft only", "Fresh dough every morning.");
  49 |     await expect(page.getByRole("button", { name: "Publish now" })).toHaveCount(0);
  50 |     await expect(page.getByRole("button", { name: "Submit for approval" })).toBeVisible();
  51 |   });
  52 | 
  53 |   test("create, approve and publish: the worker moves the job to Published (simulated)", async () => {
  54 |     await createDraft(page, "Friday special", "Fresh dough every morning, baked in our wood fired oven.");
  55 |     await page.getByRole("button", { name: "Submit for approval" }).click();
  56 |     await page.getByRole("button", { name: "Approve", exact: true }).click();
  57 |     await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  58 | 
  59 |     await page.getByRole("button", { name: "Publish now" }).click();
  60 |     await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  61 |     // Needs the worker. The page polls every few seconds while the job is live.
  62 |     await expect(page.getByText("Published (simulated)").first()).toBeVisible({ timeout: 30_000 });
  63 |     await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
  64 |     await expect(page.getByText("Approval history")).toBeVisible();
  65 |   });
  66 | 
  67 |   test("an unsupported claim blocks approval until acknowledged", async () => {
  68 |     await createDraft(page, "Big sale", "Get 50% off every pizza this week!");
  69 |     await expect(page.getByText(/unsupported/i).first()).toBeVisible();
  70 |     await page.getByRole("button", { name: "Submit for approval" }).click();
  71 |     const approve = page.getByRole("button", { name: "Approve", exact: true });
  72 |     await expect(approve).toBeDisabled();
  73 |     await page.getByRole("checkbox").check();
  74 |     await expect(approve).toBeEnabled();
  75 |   });
  76 | 
  77 |   test("dashboard and publishing activity show the published job from the database", async () => {
  78 |     await page.goto("/dashboard");
  79 |     await expect(page.getByText("Total posts")).toBeVisible();
  80 |     await page.goto("/publishing");
  81 |     await expect(page.getByText("Published (simulated)").first()).toBeVisible();
  82 |     await page.goto("/calendar");
  83 |     await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  84 |   });
  85 | });
  86 | 
```
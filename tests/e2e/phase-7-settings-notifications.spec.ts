import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import path from "node:path";
import { testEnvironment } from "./environment";

const db = new PrismaClient({ datasourceUrl: testEnvironment.DATABASE_URL });
const origin = testEnvironment.NEXTAUTH_URL;
const screenshotDir = process.env.E2E_SCREENSHOT_DIR || "test-results";

async function login(
  page: Page,
  email = "admin@apttrac.local",
  password = testEnvironment.SEED_ADMIN_PASSWORD,
) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "Open profile menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
}

async function post(page: Page, url: string, data: unknown) {
  return page.request.post(url, { data, headers: { Origin: origin } });
}

async function patch(page: Page, url: string, data: unknown) {
  return page.request.patch(url, { data, headers: { Origin: origin } });
}

async function put(page: Page, url: string, data: unknown) {
  return page.request.put(url, { data, headers: { Origin: origin } });
}

test.afterAll(async () => {
  await db.$disconnect();
});

test("company settings persist, propagate to public careers and block recruiters", async ({
  page,
}) => {
  await login(page, "admin@apttrac.local");
  const original = await db.company.findUniqueOrThrow({
    where: { id: "singleton" },
  });

  await page.goto("/settings/company");
  await expect(
    page.getByRole("heading", { name: /Company/i }).first(),
  ).toBeVisible();

  await page.getByLabel(/Company name/i).fill("Meridian Labs");
  await page
    .getByLabel(/Careers headline/i)
    .fill("Craft thoughtful software with us.");
  await page.getByLabel(/Contact email/i).fill("hello@meridianlabs.example");
  await page.getByRole("button", { name: /Save changes/i }).click();
  await expect(page.getByText(/saved|updated/i).first()).toBeVisible();

  await page.reload();
  await expect(page.getByLabel(/Company name/i)).toHaveValue("Meridian Labs");

  // Verify propagation to public careers
  await page.goto("/careers");
  await expect(page.getByText("Meridian Labs").first()).toBeVisible();
  await expect(
    page.getByText("Craft thoughtful software with us.").first(),
  ).toBeVisible();

  // Restore original company settings cleanly
  await page.goto("/settings/company");
  await page.getByLabel(/Company name/i).fill(original.name);
  await page
    .getByLabel(/Careers headline/i)
    .fill(original.careersHeadline ?? "");
  await page.getByLabel(/Contact email/i).fill(original.contactEmail ?? "");
  await page.getByRole("button", { name: /Save changes/i }).click();
  await expect(page.getByText(/saved|updated/i).first()).toBeVisible();

  // Recruiter sees Access restricted and gets 403 on PATCH
  await logout(page);
  await login(page, "recruiter@apttrac.local");
  await page.goto("/settings/company");
  await expect(
    page.getByRole("heading", { name: "Access restricted" }),
  ).toBeVisible();
  const current = await db.company.findUniqueOrThrow({
    where: { id: "singleton" },
  });
  expect(
    (
      await patch(page, "/api/settings/company", {
        expectedUpdatedAt: current.updatedAt.toISOString(),
        name: "Unauthorized",
        timezone: current.timezone,
        currency: current.currency,
      })
    ).status(),
  ).toBe(403);
});

test("default pipeline stages update, copy to new jobs and protect core stages", async ({
  page,
}) => {
  await login(page, "admin@apttrac.local");
  const initialStages = await db.pipelineStageTemplate.findMany({
    where: { companyId: "singleton" },
    orderBy: { position: "asc" },
  });
  const applied = initialStages.find((s) => s.kind === "APPLIED")!;
  const hired = initialStages.find((s) => s.kind === "HIRED")!;
  const rejected = initialStages.find((s) => s.kind === "REJECTED")!;

  // Removing core stages via API returns 400
  for (const core of [applied, hired, rejected]) {
    const res = await put(page, "/api/settings/pipeline-stages", {
      stages: initialStages
        .filter((s) => s.id !== core.id)
        .map((s, idx) => ({
          id: s.id,
          name: s.name,
          kind: s.kind,
          color: s.color,
          position: idx,
        })),
    });
    expect(res.status()).toBe(400);
  }

  // Add custom default stage via UI
  await page.goto("/settings/pipeline");
  await page.getByLabel("Stage name", { exact: true }).fill("Portfolio Review");
  await page.getByRole("button", { name: "Add stage", exact: true }).click();
  await page
    .getByRole("button", { name: "Move Portfolio Review up", exact: true })
    .click();
  const savePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/settings/pipeline-stages") &&
      res.request().method() === "PUT",
  );
  await page
    .getByRole("button", { name: "Save pipeline", exact: true })
    .click();
  expect((await savePromise).status()).toBe(200);

  // Creating a new job copies updated default stages (8 stages including Portfolio Review)
  const newJobRes = await post(page, "/api/jobs", {
    title: "Phase 7 Default Stages Job",
    department: "Design",
    location: "Remote",
    type: "FULL_TIME",
    status: "OPEN",
    salaryMin: "90000",
    salaryMax: "130000",
    salaryCurrency: "USD",
    salaryPeriod: "YEAR",
    description: "Verifies copied default pipeline stages.",
    requirements: "Design systems and prototyping.",
    matchKeywords: "Figma, design systems",
    memberIds: ["seed-user-manager-1"],
  });
  expect(newJobRes.status()).toBe(201);
  const { id: newJobId } = (await newJobRes.json()) as { id: string };
  const copiedStages = await db.stage.findMany({ where: { jobId: newJobId } });
  expect(copiedStages.length).toBe(initialStages.length + 1);
  expect(copiedStages.some((s) => s.name === "Portfolio Review")).toBe(true);

  // Restore original default pipeline stages cleanly
  const restoreRes = await put(page, "/api/settings/pipeline-stages", {
    stages: initialStages.map((s, idx) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      color: s.color,
      position: idx,
    })),
  });
  expect(restoreRes.status()).toBe(200);
});

test("tags CRUD works for recruiters and blocks hiring managers", async ({
  page,
}) => {
  await login(page, "recruiter@apttrac.local");

  // Recruiter cannot access /settings overview but CAN access /settings/tags
  await page.goto("/settings/tags");
  await expect(
    page.getByRole("heading", { name: /Tags/i }).first(),
  ).toBeVisible();

  await page.getByRole("button", { name: "New tag", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Tag name", { exact: true }).fill("Phase 7 Priority");
  await dialog.getByRole("button", { name: "Create tag", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Phase 7 Priority").first()).toBeVisible();

  // Edit tag
  await page
    .getByRole("button", { name: "Edit Phase 7 Priority", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Tag name", { exact: true }).fill("Phase 7 Top Pick");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Phase 7 Top Pick").first()).toBeVisible();

  // Delete tag via ConfirmDialog
  await page
    .getByRole("button", { name: "Delete Phase 7 Top Pick", exact: true })
    .click();
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(confirm).toContainText("Phase 7 Top Pick");
  await confirm.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Phase 7 Top Pick")).toHaveCount(0);

  // Hiring Manager sees Access restricted and gets 403
  await logout(page);
  await login(page, "manager@apttrac.local");
  await page.goto("/settings/tags");
  await expect(
    page.getByRole("heading", { name: "Access restricted" }),
  ).toBeVisible();
  expect((await page.request.get("/api/settings/tags")).status()).toBe(403);
});

test("user management protects last active admin and revokes sessions immediately on disable", async ({
  page,
  browser,
}) => {
  await login(page, "admin@apttrac.local");

  // Last active admin protection (seed-user-admin is the sole Admin)
  const admin = await db.user.findUniqueOrThrow({
    where: { id: "seed-user-admin" },
  });
  const demoteRes = await patch(page, `/api/admin/users/${admin.id}`, {
    expectedUpdatedAt: admin.updatedAt.toISOString(),
    role: "RECRUITER",
  });
  expect(demoteRes.status()).toBe(400);
  const disableSelfRes = await patch(page, `/api/admin/users/${admin.id}`, {
    expectedUpdatedAt: admin.updatedAt.toISOString(),
    isActive: false,
  });
  expect(disableSelfRes.status()).toBe(400);

  // Create new user via UI on /settings/users
  const tempEmail = "temp-phase7@apttrac.local";
  const tempPassword = "TempUserPhase7!2027";
  await page.goto("/settings/users");
  await page.getByRole("button", { name: "Add user", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog
    .getByLabel("Full name", { exact: true })
    .fill("Temp Phase Seven");
  await dialog.getByLabel("Email address", { exact: true }).fill(tempEmail);
  await dialog.getByLabel("Role", { exact: true }).selectOption("RECRUITER");
  await dialog.getByLabel("Password", { exact: true }).fill(tempPassword);
  await dialog
    .getByRole("button", { name: "Create user", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Temp Phase Seven").first()).toBeVisible();

  // Log in as new user in a second browser context
  const userContext = await browser.newContext();
  const userPage = await userContext.newPage();
  await login(userPage, tempEmail, tempPassword);
  expect((await userPage.request.get("/api/workspace/summary")).status()).toBe(
    200,
  );

  // Admin disables the user -> sessionVersion increments -> live session revoked immediately
  const tempUser = await db.user.findUniqueOrThrow({
    where: { email: tempEmail },
  });
  const disableRes = await patch(page, `/api/admin/users/${tempUser.id}`, {
    expectedUpdatedAt: tempUser.updatedAt.toISOString(),
    isActive: false,
  });
  expect(disableRes.status()).toBe(200);

  expect((await userPage.request.get("/api/workspace/summary")).status()).toBe(
    401,
  );
  await userPage.goto("/dashboard");
  await expect(userPage).toHaveURL(/\/login/);
  await userContext.close();
});

test("interactive notifications support mark read, mark all read and ownership isolation", async ({
  page,
}) => {
  await login(page, "admin@apttrac.local");

  // Ensure Admin cannot mutate another user's notification (404)
  const otherNotif = await db.notification.findFirstOrThrow({
    where: { userId: { not: "seed-user-admin" } },
  });
  const deniedPatch = await patch(page, `/api/notifications/${otherNotif.id}`, {
    read: true,
  });
  expect(deniedPatch.status()).toBe(404);

  // Admin has seeded unread notifications
  const unreadBefore = await db.notification.count({
    where: {
      userId: "seed-user-admin",
      readAt: null,
      deliverAt: { lte: new Date() },
    },
  });
  expect(unreadBefore).toBeGreaterThan(0);

  await page.getByRole("button", { name: /Notifications/i }).click();
  const markReadBtn = page
    .getByRole("button", { name: /Mark ".*" as read/i })
    .first();
  await expect(markReadBtn).toBeVisible();
  const patchPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/notifications/") &&
      res.request().method() === "PATCH",
  );
  await markReadBtn.click();
  expect((await patchPromise).status()).toBe(200);

  // Mark all as read
  const readAllPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/notifications/read-all") &&
      res.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Mark all as read" }).click();
  expect((await readAllPromise).status()).toBe(200);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Notifications, 0 unread" }),
  ).toBeVisible();
});

test("phase 7 settings pages and notifications render cleanly in light, dark and mobile viewports", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error" || /hydration/i.test(text)) {
      browserErrors.push(text);
    }
  });

  await login(page, "admin@apttrac.local");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "settings-overview-light.png"),
  });

  await page.goto("/settings/users");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    path: path.join(screenshotDir, "settings-users-dark.png"),
  });
  await page.getByRole("button", { name: "Switch to light mode" }).click();

  await page.goto("/settings/pipeline");
  await page.screenshot({
    path: path.join(screenshotDir, "settings-pipeline-light.png"),
  });

  await page.getByRole("button", { name: /Notifications/i }).click();
  await page.screenshot({
    path: path.join(screenshotDir, "notifications-dropdown-light.png"),
  });

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of [
    "/settings",
    "/settings/company",
    "/settings/pipeline",
    "/settings/tags",
    "/settings/users",
  ]) {
    await page.goto(route);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await page.goto("/settings/company");
  await page.screenshot({
    path: path.join(screenshotDir, "settings-company-mobile.png"),
    fullPage: true,
  });

  expect(browserErrors).toEqual([]);
});

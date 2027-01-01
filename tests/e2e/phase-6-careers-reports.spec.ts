import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { testEnvironment } from "./environment";

const db = new PrismaClient({ datasourceUrl: testEnvironment.DATABASE_URL });
const origin = testEnvironment.NEXTAUTH_URL;
const fixturesDir = path.join(__dirname, "fixtures");
const screenshotDir = process.env.E2E_SCREENSHOT_DIR || "test-results";
const fixturePath = (name: string) => path.join(fixturesDir, name);

async function login(page: Page, email = "recruiter@apttrac.local") {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(testEnvironment.SEED_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function post(page: Page, url: string, data: unknown) {
  return page.request.post(url, { data, headers: { Origin: origin } });
}

test.afterAll(async () => {
  await db.$disconnect();
});

test("public careers listing exposes only open unarchived jobs and enforces 404 on closed/draft roles", async ({
  page,
}) => {
  await page.goto("/careers");
  await expect(
    page.getByRole("heading", { name: /Build something that matters/i }),
  ).toBeVisible();

  // Open roles appear
  await expect(
    page.getByText("Senior Frontend Engineer", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Product Designer", { exact: true }).first(),
  ).toBeVisible();

  // Non-open roles MUST NOT appear
  await expect(page.getByText("Data Analyst Intern")).toHaveCount(0);
  await expect(page.getByText("People Operations Specialist")).toHaveCount(0);
  await expect(page.getByText("Backend Engineer")).toHaveCount(0);

  // Direct navigation to closed/draft slugs returns 404
  const closedRes = await page.goto("/careers/backend-engineer");
  expect(closedRes?.status()).toBe(404);
  const draftRes = await page.goto("/careers/data-analyst-intern");
  expect(draftRes?.status()).toBe(404);

  // Filter narrows open roles cleanly
  await page.goto("/careers");
  await page.locator("#careers-search").fill("Designer");
  await expect(
    page.getByText("Product Designer", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("Senior Frontend Engineer")).toHaveCount(0);
});

test("public application parses resume, notifies recruiters, blocks duplicates and preserves existing profiles", async ({
  page,
  request,
}) => {
  // Spoofed PDF rejected with 400 and inline alert
  await page.goto("/careers/senior-frontend-engineer/apply");
  await page.locator("#apply-name").fill("Careers Applicant");
  await page
    .locator("#apply-email")
    .fill("careers-applicant-phase6@example.com");
  await page.locator("#apply-phone").fill("+1 555 016 1000");
  await page.locator("#apply-resume").setInputFiles(fixturePath("spoofed.pdf"));
  await page.getByRole("button", { name: /Submit application/i }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();

  // Valid PDF application succeeds with confirmation card & zero leaked internals
  await page
    .locator("#apply-resume")
    .setInputFiles(fixturePath("resume-match.pdf"));
  await page
    .locator("#apply-cover-letter")
    .fill("Excited to build reliable, accessible interfaces with your team.");
  const applyResPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/public/applications") &&
      res.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Submit application/i }).click();
  const applyRes = await applyResPromise;
  expect(applyRes.status()).toBe(201);
  const applyBody = (await applyRes.json()) as {
    submitted: boolean;
    jobTitle: string;
    companyName: string;
    referenceId: string;
  };
  expect(applyBody.submitted).toBe(true);
  expect(applyBody.referenceId).toBeTruthy();
  expect(Object.keys(applyBody).sort()).toEqual([
    "companyName",
    "jobTitle",
    "referenceId",
    "submitted",
  ]);
  await expect(page.getByText(/Application received/i)).toBeVisible();
  await expect(
    page.locator('[data-testid="application-reference-id"]'),
  ).toContainText(applyBody.referenceId);

  // Verify DB records: CAREERS source, Applied stage, history v0, parsed resume + match score, notification
  const createdCandidate = await db.candidate.findUniqueOrThrow({
    where: { email: "careers-applicant-phase6@example.com" },
    include: {
      resume: true,
      applications: { include: { stage: true, stageHistory: true } },
    },
  });
  expect(createdCandidate.source).toBe("CAREERS");
  expect(createdCandidate.resume?.parseStatus).toBe("PARSED");
  const createdApp = createdCandidate.applications[0];
  expect(createdApp.source).toBe("CAREERS");
  expect(createdApp.stage.kind).toBe("APPLIED");
  expect(createdApp.stageHistory).toHaveLength(1);
  expect(createdApp.stageHistory[0].applicationVersion).toBe(0);
  expect(createdApp.matchScore).not.toBeNull();
  expect(
    await db.notification.count({
      where: { applicationId: createdApp.id, type: "NEW_APPLICANT" },
    }),
  ).toBeGreaterThan(0);

  // Duplicate application (same email + same job) returns 409 privacy-preserving error
  const duplicateRes = await request.post("/api/public/applications", {
    headers: { Origin: origin },
    multipart: {
      jobSlug: "senior-frontend-engineer",
      name: "Duplicate Attempt",
      email: "CAREERS-APPLICANT-PHASE6@example.com",
    },
  });
  expect(duplicateRes.status()).toBe(409);

  // Existing seeded candidate (aarav.mehta@example.com) applying to a different open job
  // MUST NOT overwrite original name, phone, or primary resumeId
  const aaravBefore = await db.candidate.findUniqueOrThrow({
    where: { email: "aarav.mehta@example.com" },
  });
  await login(page);
  const newJobRes = await post(page, "/api/jobs", {
    title: "Phase 6 Dedupe Role",
    department: "Engineering",
    location: "Remote",
    type: "FULL_TIME",
    status: "OPEN",
    salaryMin: "120000",
    salaryMax: "160000",
    salaryCurrency: "USD",
    salaryPeriod: "YEAR",
    description: "Role for verifying existing candidate non-overwrite rules.",
    requirements: "TypeScript and React.",
    matchKeywords: "TypeScript, React",
    memberIds: ["seed-user-manager-1"],
  });
  expect(newJobRes.status()).toBe(201);
  const newJob = await db.job.findUniqueOrThrow({
    where: { id: ((await newJobRes.json()) as { id: string }).id },
  });

  const existingEmailRes = await request.post("/api/public/applications", {
    headers: { Origin: origin },
    multipart: {
      jobSlug: newJob.slug,
      name: "OVERWRITE ATTEMPT NAME",
      email: "AARAV.MEHTA@example.com",
      phone: "+1 000 000 0000",
      resume: {
        name: "resume-match.pdf",
        mimeType: "application/pdf",
        buffer: readFileSync(fixturePath("resume-match.pdf")),
      },
    },
  });
  expect(existingEmailRes.status()).toBe(201);

  const aaravAfter = await db.candidate.findUniqueOrThrow({
    where: { id: aaravBefore.id },
  });
  expect(aaravAfter.name).toBe(aaravBefore.name);
  expect(aaravAfter.phone).toBe(aaravBefore.phone);
  expect(aaravAfter.resumeId).toBe(aaravBefore.resumeId);
  const newJobApp = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: { candidateId: aaravBefore.id, jobId: newJob.id },
    },
    include: { stage: true },
  });
  expect(newJobApp.stage.kind).toBe("APPLIED");
  expect(newJobApp.resumeId).not.toBeNull();
  expect(newJobApp.matchScore).toBe(100);

  // Recruiter sees NEW_APPLICANT notification in topbar bell
  await page.reload();
  await page.getByRole("button", { name: /Notifications/i }).click();
  await expect(page.getByText(/applied|applicant/i).first()).toBeVisible();
});

test("dashboard KPIs, reports analytics, CSV exports and hiring manager scoping", async ({
  page,
  request,
}) => {
  // Guests rejected from CSV exports (401)
  expect((await request.get("/api/exports/sources")).status()).toBe(401);

  await login(page);

  // Unknown report returns 404
  expect((await page.request.get("/api/exports/unknown-report")).status()).toBe(
    404,
  );

  // Dashboard shows all 5 KPIs + Hiring funnel
  await page.goto("/dashboard");
  for (const label of [
    "Open jobs",
    "Total candidates",
    "Interviews this week",
    "Offers pending",
    "Time-to-hire",
  ]) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText(/Hiring funnel/i).first()).toBeVisible();

  // Reports renders all 4 sections + CSV export checks
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Reports", exact: true }),
  ).toBeVisible();
  for (const heading of [
    /Funnel conversion/i,
    /Time in stage/i,
    /Source effectiveness/i,
    /Hires by month/i,
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  for (const report of [
    "funnel",
    "time-in-stage",
    "sources",
    "hires-by-month",
  ]) {
    const res = await page.request.get(`/api/exports/${report}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    expect(res.headers()["content-disposition"]).toContain("attachment");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["cache-control"]).toContain("no-store");
    expect((await res.text()).length).toBeGreaterThan(10);
  }

  // Hiring Manager scoping on dashboard, reports & export
  await page.getByRole("button", { name: "Open profile menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page, "manager@apttrac.local");

  await page.goto("/reports");
  await expect(page.getByText("Product Designer")).toHaveCount(0);
  const managerExport = await page.request.get(
    "/api/exports/sources?jobId=seed-job-2",
  );
  expect(managerExport.status()).toBe(200);
  expect(await managerExport.text()).not.toContain("Product Designer");
});

test("phase 6 public and analytics pages render cleanly in light, dark and mobile viewports without errors", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error" || /width\(-1\)|hydration/i.test(text)) {
      browserErrors.push(text);
    }
  });

  // Public careers desktop light/dark & mobile
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/careers");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "careers-desktop-light.png"),
  });

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    path: path.join(screenshotDir, "careers-desktop-dark.png"),
  });
  await page.getByRole("button", { name: "Switch to light mode" }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/careers/senior-frontend-engineer/apply");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "careers-apply-mobile.png"),
    fullPage: true,
  });

  // Authenticated dashboard & reports desktop light/dark & mobile
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto("/dashboard");
  await expect(page.getByText(/Hiring funnel/i).first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "dashboard-light.png"),
  });

  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Reports", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1000);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "reports-light.png"),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.waitForTimeout(1000);
  await page.screenshot({
    path: path.join(screenshotDir, "reports-dark.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Switch to light mode" }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reports");
  await page.waitForTimeout(1000);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "reports-mobile.png"),
    fullPage: true,
  });

  expect(browserErrors).toEqual([]);
});

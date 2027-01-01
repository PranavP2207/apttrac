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

async function patch(page: Page, url: string, data: unknown) {
  return page.request.patch(url, { data, headers: { Origin: origin } });
}

async function createOpenJob(
  page: Page,
  title: string,
  matchKeywords: string,
  memberIds: string[] = ["seed-user-manager-1"],
) {
  const response = await post(page, "/api/jobs", {
    title,
    department: "Engineering",
    location: "Remote",
    type: "FULL_TIME",
    status: "OPEN",
    salaryMin: "100000",
    salaryMax: "160000",
    salaryCurrency: "USD",
    salaryPeriod: "YEAR",
    description:
      "Synthetic Phase 4 E2E test job for pipeline and resume flows.",
    requirements:
      "Strong TypeScript, React, Next.js, SQL, C++, .NET, PostgreSQL, testing and Docker skills.",
    matchKeywords,
    memberIds,
  });
  expect(response.status()).toBe(201);
  return response.json() as Promise<{ id: string }>;
}

async function createCandidate(
  page: Page,
  name: string,
  email: string,
  jobId: string,
) {
  const response = await post(page, "/api/candidates", {
    name,
    email,
    phone: "+1 555 014 0000",
    linkedinUrl: "",
    source: "MANUAL",
    sourceDetails: "Phase 4 E2E",
    summary: "Synthetic candidate for Phase 4 verification.",
    rating: "4",
    tagIds: [],
    jobId,
  });
  expect(response.status()).toBe(201);
  return response.json() as Promise<{ id: string }>;
}

test.afterAll(async () => {
  await db.$disconnect();
});

test("pipeline board renders seeded stages and accessible move-to-stage persists history", async ({
  page,
}) => {
  await login(page);
  const job = await db.job.findFirstOrThrow({
    where: { title: "Senior Frontend Engineer" },
    include: {
      stages: { where: { archivedAt: null }, orderBy: { position: "asc" } },
    },
  });
  const appliedStage = job.stages.find((s) => s.kind === "APPLIED")!;
  const screeningStage = job.stages.find((s) => s.kind === "SCREENING")!;
  const application = await db.application.findFirstOrThrow({
    where: {
      jobId: job.id,
      stageId: appliedStage.id,
      candidate: { archivedAt: null },
    },
    include: { candidate: true },
  });
  const beforeVersion = application.version;
  const beforeHistory = await db.applicationStageHistory.count({
    where: { applicationId: application.id },
  });

  await page.goto(`/jobs/${job.id}`);
  await page.getByRole("link", { name: /Open pipeline/i }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${job.id}/pipeline$`));

  for (const stage of job.stages) {
    await expect(
      page.locator(`[data-pipeline-stage="${stage.id}"]`).first(),
    ).toBeVisible();
  }

  const card = page.locator(`[data-pipeline-card="${application.id}"]`);
  await expect(card).toContainText(application.candidate.name);

  await card
    .getByRole("button", {
      name: `Move ${application.candidate.name} to stage`,
      exact: true,
    })
    .click();
  const moveResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes(`/api/applications/${application.id}/stage`) &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("menuitem", { name: screeningStage.name, exact: true })
    .click();

  const moveResponse = await moveResponsePromise;
  expect(moveResponse.status()).toBe(200);

  await expect(
    page
      .locator(`[data-pipeline-stage="${screeningStage.id}"]`)
      .locator(`[data-pipeline-card="${application.id}"]`),
  ).toBeVisible();

  await page.reload();
  await expect(
    page
      .locator(`[data-pipeline-stage="${screeningStage.id}"]`)
      .locator(`[data-pipeline-card="${application.id}"]`),
  ).toBeVisible();

  const updated = await db.application.findUniqueOrThrow({
    where: { id: application.id },
  });
  expect(updated.stageId).toBe(screeningStage.id);
  expect(updated.version).toBe(beforeVersion + 1);

  const afterHistory = await db.applicationStageHistory.findMany({
    where: { applicationId: application.id },
    orderBy: { applicationVersion: "asc" },
  });
  expect(afterHistory.length).toBe(beforeHistory + 1);
  expect(afterHistory.at(-1)?.fromStageId).toBe(appliedStage.id);
  expect(afterHistory.at(-1)?.toStageId).toBe(screeningStage.id);

  const activities = await db.activity.count({
    where: {
      applicationId: application.id,
      action: "APPLICATION_STAGE_CHANGED",
    },
  });
  expect(activities).toBeGreaterThan(0);

  await page.goto(`/candidates/${application.candidateId}`);
  await expect(page.getByText(/Screening/i).first()).toBeVisible();
});

test("drag-and-drop moves cards and stale expectedVersion returns 409", async ({
  page,
}) => {
  await login(page);
  const createdJob = await createOpenJob(
    page,
    "Pipeline DnD Test Job",
    "TypeScript, React",
  );
  const candidateName = "DnD Candidate";
  const candidate = await createCandidate(
    page,
    candidateName,
    "dnd-phase4@example.com",
    createdJob.id,
  );
  const stages = await db.stage.findMany({
    where: { jobId: createdJob.id, archivedAt: null },
    orderBy: { position: "asc" },
  });
  const interviewStage = stages.find((s) => s.kind === "INTERVIEW")!;
  const screeningStage = stages.find((s) => s.kind === "SCREENING")!;
  const application = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: { candidateId: candidate.id, jobId: createdJob.id },
    },
  });

  await page.goto(`/jobs/${createdJob.id}/pipeline`);
  const card = page.locator(`[data-pipeline-card="${application.id}"]`);
  const dragHandle = card.getByRole("button", {
    name: `Drag ${candidateName}`,
    exact: true,
  });
  const targetColumn = page.locator(
    `[data-pipeline-stage="${screeningStage.id}"]`,
  );
  await expect(dragHandle).toBeVisible();
  await expect(targetColumn).toBeVisible();

  const handleBox = await dragHandle.boundingBox();
  const targetBox = await targetColumn.boundingBox();
  expect(handleBox).not.toBeNull();
  expect(targetBox).not.toBeNull();

  await page.mouse.move(
    handleBox!.x + handleBox!.width / 2,
    handleBox!.y + handleBox!.height / 2,
  );
  await page.mouse.down();
  // Exceed 6px PointerSensor activation threshold first.
  await page.mouse.move(
    handleBox!.x + handleBox!.width / 2 + 12,
    handleBox!.y + handleBox!.height / 2,
    { steps: 4 },
  );
  await page.mouse.move(
    targetBox!.x + targetBox!.width / 2,
    targetBox!.y + Math.min(120, targetBox!.height / 2),
    { steps: 14 },
  );
  await page.mouse.up();

  await expect(
    targetColumn.locator(`[data-pipeline-card="${application.id}"]`),
  ).toBeVisible();

  await expect
    .poll(async () => {
      const latest = await db.application.findUniqueOrThrow({
        where: { id: application.id },
      });
      return latest.stageId;
    })
    .toBe(screeningStage.id);

  const afterDrag = await db.application.findUniqueOrThrow({
    where: { id: application.id },
  });
  expect(afterDrag.version).toBe(application.version + 1);

  const historyCountBeforeConflict = await db.applicationStageHistory.count({
    where: { applicationId: application.id },
  });
  const staleMove = await post(
    page,
    `/api/applications/${application.id}/stage`,
    {
      targetStageId: interviewStage.id,
      expectedVersion: application.version,
    },
  );
  expect(staleMove.status()).toBe(409);

  const afterConflict = await db.application.findUniqueOrThrow({
    where: { id: application.id },
  });
  expect(afterConflict.stageId).toBe(screeningStage.id);
  expect(afterConflict.version).toBe(afterDrag.version);
  expect(
    await db.applicationStageHistory.count({
      where: { applicationId: application.id },
    }),
  ).toBe(historyCountBeforeConflict);
});

test("pipeline stage customization supports add, rename, reorder and safe retire", async ({
  page,
}) => {
  await login(page);
  const createdJob = await createOpenJob(
    page,
    "Pipeline Customization Job",
    "TypeScript, React",
  );
  await createCandidate(
    page,
    "Stage Guard Candidate",
    "stage-guard-phase4@example.com",
    createdJob.id,
  );
  const initialJob = await db.job.findUniqueOrThrow({
    where: { id: createdJob.id },
    include: {
      stages: { where: { archivedAt: null }, orderBy: { position: "asc" } },
    },
  });
  const applied = initialJob.stages.find((s) => s.kind === "APPLIED")!;
  const hired = initialJob.stages.find((s) => s.kind === "HIRED")!;
  const rejected = initialJob.stages.find((s) => s.kind === "REJECTED")!;

  // API guard: cannot retire core stages
  for (const core of [applied, hired, rejected]) {
    const res = await patch(page, `/api/jobs/${createdJob.id}/stages`, {
      expectedPipelineVersion: initialJob.pipelineVersion,
      stages: initialJob.stages
        .filter((s) => s.id !== core.id)
        .map((s, idx) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          position: idx,
        })),
      retireStageIds: [core.id],
    });
    expect(res.status()).toBe(400);
  }

  // Add custom stage via UI StageManagerDialog
  await page.goto(`/jobs/${createdJob.id}/pipeline`);
  await page
    .getByRole("button", { name: "Manage stages", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Core stage retire buttons must be disabled
  await expect(
    dialog
      .getByRole("button", { name: "Core stage — cannot be retired" })
      .first(),
  ).toBeDisabled();

  await dialog.locator("#new-stage-name").fill("Portfolio Review");
  await dialog.getByRole("button", { name: "Add stage", exact: true }).click();
  await dialog
    .getByRole("button", { name: "Save stages", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  const afterAdd = await db.job.findUniqueOrThrow({
    where: { id: createdJob.id },
    include: {
      stages: { where: { archivedAt: null }, orderBy: { position: "asc" } },
    },
  });
  const customStage = afterAdd.stages.find(
    (s) => s.name === "Portfolio Review",
  )!;
  expect(customStage).toBeDefined();
  expect(customStage.kind).toBe("CUSTOM");

  // Move candidate into custom stage, then verify retiring non-empty stage is blocked (400)
  const application = await db.application.findFirstOrThrow({
    where: { jobId: createdJob.id },
  });
  const moveIntoCustom = await post(
    page,
    `/api/applications/${application.id}/stage`,
    { targetStageId: customStage.id, expectedVersion: application.version },
  );
  expect(moveIntoCustom.status()).toBe(200);

  const retireNonEmpty = await patch(
    page,
    `/api/jobs/${createdJob.id}/stages`,
    {
      expectedPipelineVersion: afterAdd.pipelineVersion,
      stages: afterAdd.stages
        .filter((s) => s.id !== customStage.id)
        .map((s, idx) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          position: idx,
        })),
      retireStageIds: [customStage.id],
    },
  );
  expect(retireNonEmpty.status()).toBe(400);

  // Move candidate back to Applied
  const moveBack = await post(
    page,
    `/api/applications/${application.id}/stage`,
    {
      targetStageId: applied.id,
      expectedVersion: application.version + 1,
    },
  );
  expect(moveBack.status()).toBe(200);

  // Rename + reorder via UI StageManagerDialog
  await page.reload();
  await page
    .getByRole("button", { name: "Manage stages", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  const customInput = dialog.locator(`input[value="Portfolio Review"]`);
  await customInput.fill("Design Deep Dive");
  await dialog
    .getByRole("button", { name: "Move Design Deep Dive up", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Save stages", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await expect(
    page.getByRole("heading", { name: "Design Deep Dive", exact: true }),
  ).toBeVisible();

  // Retire empty custom stage via UI StageManagerDialog
  await page
    .getByRole("button", { name: "Manage stages", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Retire Design Deep Dive", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Save stages", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  const retired = await db.stage.findUniqueOrThrow({
    where: { id: customStage.id },
  });
  expect(retired.archivedAt).not.toBeNull();
  await expect(
    page.getByRole("heading", { name: "Design Deep Dive", exact: true }),
  ).toHaveCount(0);
});

test("bulk stage move and bulk reject persist transitions and history", async ({
  page,
}) => {
  await login(page);
  const createdJob = await createOpenJob(
    page,
    "Pipeline Bulk Action Job",
    "TypeScript, React",
  );
  const c1 = await createCandidate(
    page,
    "Bulk One",
    "bulk1-phase4@example.com",
    createdJob.id,
  );
  const c2 = await createCandidate(
    page,
    "Bulk Two",
    "bulk2-phase4@example.com",
    createdJob.id,
  );
  const stages = await db.stage.findMany({
    where: { jobId: createdJob.id, archivedAt: null },
    orderBy: { position: "asc" },
  });
  const screening = stages.find((s) => s.kind === "SCREENING")!;
  const rejected = stages.find((s) => s.kind === "REJECTED")!;

  await page.goto(`/jobs/${createdJob.id}/pipeline`);
  await page.getByLabel("Select Bulk One", { exact: true }).check();
  await page.getByLabel("Select Bulk Two", { exact: true }).check();

  await page
    .getByLabel("Target stage for selected applicants", { exact: true })
    .selectOption(screening.id);
  await page
    .getByRole("button", { name: "Move selected", exact: true })
    .click();

  await expect(
    page.locator(`[data-pipeline-stage="${screening.id}"]`),
  ).toContainText("Bulk One");
  await expect(
    page.locator(`[data-pipeline-stage="${screening.id}"]`),
  ).toContainText("Bulk Two");

  const appsAfterMove = await db.application.findMany({
    where: { jobId: createdJob.id, candidateId: { in: [c1.id, c2.id] } },
  });
  expect(appsAfterMove).toHaveLength(2);
  for (const app of appsAfterMove) {
    expect(app.stageId).toBe(screening.id);
    expect(app.version).toBe(1);
  }

  // Bulk reject with confirmation dialog
  await page.getByLabel("Select Bulk One", { exact: true }).check();
  await page.getByLabel("Select Bulk Two", { exact: true }).check();
  await page
    .getByRole("button", { name: "Reject selected", exact: true })
    .click();
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Confirm", exact: true }).click();

  await expect(
    page.locator(`[data-pipeline-stage="${rejected.id}"]`),
  ).toContainText("Bulk One");
  await expect(
    page.locator(`[data-pipeline-stage="${rejected.id}"]`),
  ).toContainText("Bulk Two");

  const appsAfterReject = await db.application.findMany({
    where: { jobId: createdJob.id, candidateId: { in: [c1.id, c2.id] } },
    include: { stageHistory: true },
  });
  for (const app of appsAfterReject) {
    expect(app.stageId).toBe(rejected.id);
    expect(app.rejectedAt).not.toBeNull();
    expect(app.stageHistory.length).toBeGreaterThanOrEqual(3);
  }
});

test("resume upload, DOCX update, explainable match symbols, download headers and manager RBAC", async ({
  page,
}) => {
  await login(page);
  const job = await createOpenJob(
    page,
    "Resume Match Symbols Job",
    "TypeScript, React, Next.js, C++, .NET, PostgreSQL, testing, Docker",
    ["seed-user-manager-1"],
  );
  const unassignedJob = await createOpenJob(
    page,
    "Unassigned Manager Job",
    "Figma, prototyping",
    ["seed-user-manager-2"],
  );
  const candidate = await createCandidate(
    page,
    "Resume Tester",
    "resume-tester-phase4@example.com",
    job.id,
  );
  const unassignedCandidate = await createCandidate(
    page,
    "Unassigned Resume Tester",
    "unassigned-resume-phase4@example.com",
    unassignedJob.id,
  );

  // Upload PDF resume via UI
  await page.goto(`/candidates/${candidate.id}`);
  const fileInput = page.getByLabel("Upload resume file", { exact: true });
  await fileInput.setInputFiles(fixturePath("resume-match.pdf"));
  await expect(
    page.getByText("resume-match.pdf", { exact: true }),
  ).toBeVisible();

  // Exact match: PDF has TypeScript, React, SQL, Next.js, C++, .NET, PostgreSQL
  // Against 8 keywords: matched 6 (TypeScript, React, Next.js, C++, .NET, PostgreSQL), missing 2 (testing, Docker) => 75% (6/8)
  await expect
    .poll(async () => {
      const a = await db.application.findUniqueOrThrow({
        where: {
          candidateId_jobId: { candidateId: candidate.id, jobId: job.id },
        },
      });
      return a.matchScore;
    })
    .toBe(75);

  const appAfterPdf = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: { candidateId: candidate.id, jobId: job.id },
    },
  });
  expect(appAfterPdf.matchResumeId).toBeTruthy();

  await expect(page.getByText(/75%/).first()).toBeVisible();
  await page
    .getByRole("button", { name: /Keyword match: 75%/i })
    .first()
    .click();
  const matchDialog = page.getByRole("dialog");
  await expect(matchDialog).toContainText("6 of 8");
  await expect(matchDialog).toContainText("C++");
  await expect(matchDialog).toContainText(".NET");
  await expect(matchDialog).toContainText("testing");
  await expect(matchDialog).toContainText("Docker");
  await expect(matchDialog).toContainText(
    "Keyword overlap score — not an automated hiring decision.",
  );
  await page.screenshot({
    path: path.join(screenshotDir, "candidate-resume-match-light.png"),
  });
  await page.keyboard.press("Escape");

  // Upload DOCX resume -> updates score to 4/8 = 50% (TypeScript, React, testing, Docker matched)
  await fileInput.setInputFiles(fixturePath("resume-match.docx"));
  await expect(
    page.getByText("resume-match.docx", { exact: true }),
  ).toBeVisible();

  await expect
    .poll(async () => {
      const a = await db.application.findUniqueOrThrow({
        where: {
          candidateId_jobId: { candidateId: candidate.id, jobId: job.id },
        },
      });
      return a.matchScore;
    })
    .toBe(50);

  const appAfterDocx = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: { candidateId: candidate.id, jobId: job.id },
    },
  });

  // Download headers check
  const downloadRes = await page.request.get(
    `/api/files/${appAfterDocx.matchResumeId}`,
  );
  expect(downloadRes.status()).toBe(200);
  expect(downloadRes.headers()["x-content-type-options"]).toBe("nosniff");
  expect(downloadRes.headers()["content-disposition"]).toContain("attachment");
  expect(downloadRes.headers()["cache-control"]).toContain("no-store");

  // Upload resume for unassigned candidate so we can verify Hiring Manager denial
  const unassignedUpload = await page.request.post("/api/uploads", {
    headers: { Origin: origin },
    multipart: {
      candidateId: unassignedCandidate.id,
      file: {
        name: "resume-match.pdf",
        mimeType: "application/pdf",
        buffer: readFileSync(fixturePath("resume-match.pdf")),
      },
    },
  });
  expect(unassignedUpload.status()).toBe(201);
  const unassignedBody = (await unassignedUpload.json()) as {
    attachment: { id: string };
  };

  // Switch to Hiring Manager
  await page.getByRole("button", { name: "Open profile menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page, "manager@apttrac.local");

  const allowedDownload = await page.request.get(
    `/api/files/${appAfterDocx.matchResumeId}`,
  );
  expect(allowedDownload.status()).toBe(200);

  const deniedDownload = await page.request.get(
    `/api/files/${unassignedBody.attachment.id}`,
  );
  expect([403, 404]).toContain(deniedDownload.status());

  const deniedMove = await post(
    page,
    `/api/applications/${appAfterDocx.id}/stage`,
    {
      targetStageId: appAfterDocx.stageId,
      expectedVersion: appAfterDocx.version,
    },
  );
  expect(deniedMove.status()).toBe(403);

  const deniedUpload = await page.request.post("/api/uploads", {
    headers: { Origin: origin },
    multipart: {
      candidateId: candidate.id,
      file: {
        name: "resume-match.pdf",
        mimeType: "application/pdf",
        buffer: readFileSync(fixturePath("resume-match.pdf")),
      },
    },
  });
  expect(deniedUpload.status()).toBe(403);
});

test("spoofed PDF is rejected, scanned PDF stays downloadable with null score, and edited keywords mark score stale", async ({
  page,
}) => {
  await login(page);
  const job = await createOpenJob(
    page,
    "Resume Failure & Stale Job",
    "TypeScript, React, Next.js, Go",
  );
  const candidate = await createCandidate(
    page,
    "Scanned Candidate",
    "scanned-phase4@example.com",
    job.id,
  );

  // Spoofed PDF rejected with 400
  const spoofedRes = await page.request.post("/api/uploads", {
    headers: { Origin: origin },
    multipart: {
      candidateId: candidate.id,
      file: {
        name: "spoofed.pdf",
        mimeType: "application/pdf",
        buffer: readFileSync(fixturePath("spoofed.pdf")),
      },
    },
  });
  expect(spoofedRes.status()).toBe(400);

  // Scanned PDF uploads, stays downloadable, FAILED status, matchScore = null (NOT 0%)
  await page.goto(`/candidates/${candidate.id}`);
  const fileInput = page.getByLabel("Upload resume file", { exact: true });
  await fileInput.setInputFiles(fixturePath("resume-scanned.pdf"));
  await expect(
    page.getByText("resume-scanned.pdf", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Text could not be extracted/i).first(),
  ).toBeVisible();
  await expect(page.getByText(/\b0%/)).toHaveCount(0);

  const appAfterScanned = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: { candidateId: candidate.id, jobId: job.id },
    },
    include: { candidate: { include: { resume: true } } },
  });
  expect(appAfterScanned.matchScore).toBeNull();
  expect(appAfterScanned.candidate.resume?.parseStatus).toBe("FAILED");
  await expect(
    page.getByRole("button", { name: "Retry parse", exact: true }),
  ).toBeVisible();

  const scannedDownload = await page.request.get(
    `/api/files/${appAfterScanned.candidate.resumeId}`,
  );
  expect(scannedDownload.status()).toBe(200);

  // Retry parse stays cleanly FAILED with null score
  const reparseResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/resumes/") &&
      response.url().includes("/reparse") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Retry parse", exact: true }).click();
  const reparseResponse = await reparseResponsePromise;
  expect(reparseResponse.status()).toBe(200);
  await expect(
    page.getByText(/Text could not be extracted/i).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry parse", exact: true }),
  ).toBeVisible();

  // Now upload valid PDF (TypeScript, React, Next.js match; Go missing => 3/4 = 75%)
  await fileInput.setInputFiles(fixturePath("resume-match.pdf"));
  await expect(page.getByText(/75%/).first()).toBeVisible();

  // Edit job matchKeywords so existing score becomes stale
  await page.goto(`/jobs/${job.id}/edit`);
  await page
    .getByLabel("Matching keywords", { exact: true })
    .fill("TypeScript, React, SQL, PostgreSQL, C++");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${job.id}$`));

  await page.goto(`/candidates/${candidate.id}`);
  await expect(page.getByText("Stale", { exact: true }).first()).toBeVisible();

  // Open match dialog and recalculate -> 5/5 = 100%, stale badge clears
  await page
    .getByRole("button", { name: /Keyword match: 75%.*stale/i })
    .first()
    .click();
  const matchDialog = page.getByRole("dialog");
  await matchDialog
    .getByRole("button", { name: "Recalculate", exact: true })
    .click();

  await expect(page.getByText(/100%/).first()).toBeVisible();
  await expect(page.getByText("Stale", { exact: true })).toHaveCount(0);
  const recalculated = await db.application.findUniqueOrThrow({
    where: { id: appAfterScanned.id },
  });
  expect(recalculated.matchScore).toBe(100);
});

test("pipeline board and candidate profile render cleanly in light, dark and mobile viewports", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });

  await login(page);
  const job = await db.job.findFirstOrThrow({
    where: { title: "Senior Frontend Engineer" },
  });

  // Desktop light & dark
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/jobs/${job.id}/pipeline`);
  await expect(
    page.getByRole("heading", { name: /Senior Frontend Engineer pipeline/i }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "pipeline-desktop-light.png"),
  });

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "pipeline-desktop-dark.png"),
  });
  await page.getByRole("button", { name: "Switch to light mode" }).click();

  // Mobile viewport
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/jobs/${job.id}/pipeline`);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "pipeline-mobile.png"),
  });

  await page.goto("/candidates/seed-candidate-1");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "candidate-profile-mobile.png"),
    fullPage: true,
  });

  expect(browserErrors).toEqual([]);
});

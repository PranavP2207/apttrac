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

function futureLocalInput(daysAhead: number, hour: number, minute = 0) {
  const target = new Date(Date.now() + daysAhead * 86_400_000);
  const year = target.getUTCFullYear();
  const month = String(target.getUTCMonth() + 1).padStart(2, "0");
  const day = String(target.getUTCDate()).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return `${year}-${month}-${day}T${hh}:${mm}`;
}

async function createOpenJob(
  page: Page,
  title: string,
  memberIds: string[] = ["seed-user-manager-1"],
) {
  const response = await post(page, "/api/jobs", {
    title,
    department: "Engineering",
    location: "Bengaluru · Remote",
    type: "FULL_TIME",
    status: "OPEN",
    salaryMin: "120000",
    salaryMax: "180000",
    salaryCurrency: "USD",
    salaryPeriod: "YEAR",
    description: "Synthetic Phase 5 job for collaboration verification.",
    requirements: "TypeScript, React, SQL and clear communication.",
    matchKeywords: "TypeScript, React, SQL",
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
    phone: "+1 555 015 0000",
    linkedinUrl: "",
    source: "MANUAL",
    sourceDetails: "Phase 5 E2E",
    summary: "Synthetic candidate for Phase 5 verification.",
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

test("interviews scheduling, calendar view, overlap conflict, reschedule, cancel and manager permissions", async ({
  page,
}) => {
  await login(page);
  const assignedJob = await createOpenJob(page, "Phase 5 Assigned Job", [
    "seed-user-manager-1",
  ]);
  const unassignedJob = await createOpenJob(page, "Phase 5 Unassigned Job", [
    "seed-user-manager-2",
  ]);
  const assignedCand = await createCandidate(
    page,
    "Priya Interview",
    "priya-interview-phase5@example.com",
    assignedJob.id,
  );
  const unassignedCand = await createCandidate(
    page,
    "Hidden Interview",
    "hidden-interview-phase5@example.com",
    unassignedJob.id,
  );
  const assignedApp = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: {
        candidateId: assignedCand.id,
        jobId: assignedJob.id,
      },
    },
  });
  const unassignedApp = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: {
        candidateId: unassignedCand.id,
        jobId: unassignedJob.id,
      },
    },
  });

  const startLocal = futureLocalInput(4, 11, 0);
  const endLocal = futureLocalInput(4, 12, 0);

  // Schedule interview via UI on /interviews
  await page.goto("/interviews");
  await page
    .getByRole("button", { name: "Schedule interview", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("#interview-application").selectOption(assignedApp.id);
  await dialog.locator("#interview-title").fill("Architecture Review");
  await dialog
    .locator("#interview-interviewer")
    .selectOption("seed-user-manager-1");
  await dialog.locator("#interview-timezone").selectOption("Asia/Kolkata");
  await dialog.locator("#interview-starts-at").fill(startLocal);
  await dialog.locator("#interview-ends-at").fill(endLocal);
  await dialog
    .getByRole("radiogroup", { name: "Interview mode" })
    .getByRole("radio", { name: "Online" })
    .click();
  await dialog
    .locator("#interview-meeting-url")
    .fill("https://meet.example.com/phase5-arch");
  await dialog
    .getByRole("button", { name: "Schedule interview", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText("Architecture Review").first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("Architecture Review").first()).toBeVisible();

  const created = await db.interview.findFirstOrThrow({
    where: { applicationId: assignedApp.id, title: "Architecture Review" },
  });
  expect(created.mode).toBe("ONLINE");
  expect(created.timezone).toBe("Asia/Kolkata");

  // Calendar view shows the scheduled interview pill (advance month if future date rolls over)
  await page.getByRole("tab", { name: "Calendar", exact: true }).click();
  await expect(
    page.getByRole("grid", { name: /interview calendar/i }),
  ).toBeVisible();
  const targetDay = new Date(Date.now() + 4 * 86_400_000);
  if (targetDay.getUTCMonth() !== new Date().getUTCMonth()) {
    await page.getByRole("button", { name: "Next month", exact: true }).click();
  }
  const calendarPill = page.getByText(/Priya Interview/).first();
  await expect(calendarPill).toBeVisible();
  await calendarPill.click();
  await expect(page.getByText("Architecture Review").first()).toBeVisible();

  // Overlap conflict returns 409 for same interviewer
  const overlapRes = await post(page, "/api/interviews", {
    applicationId: assignedApp.id,
    title: "Conflicting Slot",
    interviewerId: "seed-user-manager-1",
    startsAtLocal: futureLocalInput(4, 11, 30),
    endsAtLocal: futureLocalInput(4, 12, 30),
    timezone: "Asia/Kolkata",
    mode: "ONLINE",
    meetingUrl: "https://meet.example.com/conflict",
  });
  expect(overlapRes.status()).toBe(409);

  // Reschedule interview via API
  const rescheduleRes = await patch(page, `/api/interviews/${created.id}`, {
    action: "reschedule",
    expectedUpdatedAt: created.updatedAt.toISOString(),
    title: "Architecture Deep Dive",
    interviewerId: "seed-user-manager-1",
    startsAtLocal: futureLocalInput(5, 14, 0),
    endsAtLocal: futureLocalInput(5, 15, 0),
    timezone: "Asia/Kolkata",
    mode: "ONLINE",
    meetingUrl: "https://meet.example.com/phase5-arch-2",
  });
  expect(rescheduleRes.status()).toBe(200);

  // Create another interview to cancel via ConfirmDialog
  const toCancelRes = await post(page, "/api/interviews", {
    applicationId: assignedApp.id,
    title: "Cancelable Intro Call",
    interviewerId: "seed-user-recruiter-1",
    startsAtLocal: futureLocalInput(6, 10, 0),
    endsAtLocal: futureLocalInput(6, 10, 30),
    timezone: "Asia/Kolkata",
    mode: "ONSITE",
    location: "Bengaluru HQ",
  });
  expect(toCancelRes.status()).toBe(201);
  const toCancelBody = (await toCancelRes.json()) as { id: string };

  await page.reload();
  await expect(page.getByText("Architecture Deep Dive").first()).toBeVisible();
  await expect(page.getByText("Cancelable Intro Call").first()).toBeVisible();

  // Switch to Hiring Manager
  await logout(page);
  await login(page, "manager@apttrac.local");

  // Cannot schedule on unassigned job (404/403)
  const deniedSchedule = await post(page, "/api/interviews", {
    applicationId: unassignedApp.id,
    title: "Unauthorized Interview",
    interviewerId: "seed-user-manager-1",
    startsAtLocal: futureLocalInput(7, 10, 0),
    endsAtLocal: futureLocalInput(7, 11, 0),
    timezone: "Asia/Kolkata",
    mode: "ONLINE",
    meetingUrl: "https://meet.example.com/no",
  });
  expect([403, 404]).toContain(deniedSchedule.status());

  // Cannot complete another interviewer's interview (403)
  const otherInterview = await db.interview.findUniqueOrThrow({
    where: { id: toCancelBody.id },
  });
  const deniedComplete = await patch(
    page,
    `/api/interviews/${otherInterview.id}`,
    {
      action: "complete",
      expectedUpdatedAt: otherInterview.updatedAt.toISOString(),
    },
  );
  expect(deniedComplete.status()).toBe(403);

  // Cancel interview via ConfirmDialog in UI
  await page.goto("/interviews");
  const cancelCard = page
    .locator("article, [data-interview-id], section, div")
    .filter({ hasText: "Cancelable Intro Call" })
    .filter({ has: page.getByRole("button", { name: "Cancel", exact: true }) })
    .last();
  await cancelCard.getByRole("button", { name: "Cancel", exact: true }).click();
  const confirmDialog = page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"));
  await expect(confirmDialog).toContainText("Cancelable Intro Call");
  await confirmDialog
    .getByRole("button", { name: "Confirm", exact: true })
    .click();

  await expect
    .poll(async () => {
      const latest = await db.interview.findUniqueOrThrow({
        where: { id: otherInterview.id },
      });
      return latest.status;
    })
    .toBe("CANCELLED");

  // Reminder notification for cancelled interview is removed/excluded
  expect(
    await db.notification.count({
      where: { interviewId: otherInterview.id, type: "INTERVIEW_REMINDER" },
    }),
  ).toBe(0);
});

test("scorecards enforce strict interviewer ownership and update aggregate feedback", async ({
  page,
}) => {
  await login(page);
  const job = await createOpenJob(page, "Phase 5 Scorecard Job", [
    "seed-user-manager-1",
  ]);
  const cand = await createCandidate(
    page,
    "Scorecard Subject",
    "scorecard-phase5@example.com",
    job.id,
  );
  const app = await db.application.findUniqueOrThrow({
    where: { candidateId_jobId: { candidateId: cand.id, jobId: job.id } },
  });

  const scheduleRes = await post(page, "/api/interviews", {
    applicationId: app.id,
    title: "Technical Panel",
    interviewerId: "seed-user-manager-1",
    startsAtLocal: futureLocalInput(3, 15, 0),
    endsAtLocal: futureLocalInput(3, 16, 0),
    timezone: "Asia/Kolkata",
    mode: "ONLINE",
    meetingUrl: "https://meet.example.com/scorecard",
  });
  expect(scheduleRes.status()).toBe(201);
  const { id: interviewId } = (await scheduleRes.json()) as { id: string };

  // Recruiter (NOT assigned interviewer) sees NO submit button & gets 403 via API
  await page.goto(`/candidates/${cand.id}`);
  await expect(
    page.getByRole("button", { name: /Submit scorecard/i }),
  ).toHaveCount(0);

  const deniedScorecard = await post(
    page,
    `/api/interviews/${interviewId}/scorecard`,
    {
      technicalRating: 5,
      communicationRating: 5,
      cultureFitRating: 5,
      comments: "Should be forbidden",
    },
  );
  expect(deniedScorecard.status()).toBe(403);

  // Switch to assigned interviewer (manager@apttrac.local)
  await logout(page);
  await login(page, "manager@apttrac.local");
  await page.goto(`/candidates/${cand.id}`);

  await page
    .getByRole("button", { name: "Submit scorecard", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("radiogroup", { name: "Technical rating" })
    .getByRole("radio", { name: /Technical 5 out of 5/ })
    .click();
  await dialog
    .getByRole("radiogroup", { name: "Communication rating" })
    .getByRole("radio", { name: /Communication 4 out of 5/ })
    .click();
  await dialog
    .getByRole("radiogroup", { name: "Culture fit rating" })
    .getByRole("radio", { name: /Culture fit 3 out of 5/ })
    .click();
  await dialog.locator("#scorecard-comments").fill("Strong technical depth.");
  await dialog
    .getByRole("button", { name: "Submit scorecard", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  // Overall mean (5+4+3)/3 = 4.0 / 5
  await expect(page.getByText("4.0 / 5").first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("4.0 / 5").first()).toBeVisible();

  // Edit scorecard -> (4+4+4)/3 = 4.0, culture updates to 4
  await page
    .getByRole("button", { name: "Edit scorecard", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("radiogroup", { name: "Technical rating" })
    .getByRole("radio", { name: /Technical 4 out of 5/ })
    .click();
  await dialog
    .getByRole("radiogroup", { name: "Culture fit rating" })
    .getByRole("radio", { name: /Culture fit 4 out of 5/ })
    .click();
  await dialog
    .locator("#scorecard-comments")
    .fill("Updated balanced evaluation.");
  await dialog
    .getByRole("button", { name: "Update scorecard", exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await expect
    .poll(async () => {
      const s = await db.scorecard.findFirstOrThrow({
        where: { interviewId, authorId: "seed-user-manager-1" },
      });
      return `${s.technicalRating}:${s.communicationRating}:${s.cultureFitRating}:${s.comments}`;
    })
    .toBe("4:4:4:Updated balanced evaluation.");
});

test("internal notes, mentions, mention notifications and private attachments enforce scoping", async ({
  page,
}) => {
  await login(page);
  const job = await createOpenJob(page, "Phase 5 Notes Job", [
    "seed-user-manager-1",
  ]);
  const otherJob = await createOpenJob(page, "Phase 5 Other Notes Job", [
    "seed-user-manager-2",
  ]);
  const cand = await createCandidate(
    page,
    "Notes Candidate",
    "notes-phase5@example.com",
    job.id,
  );
  const otherCand = await createCandidate(
    page,
    "Other Notes Candidate",
    "other-notes-phase5@example.com",
    otherJob.id,
  );
  const app = await db.application.findUniqueOrThrow({
    where: { candidateId_jobId: { candidateId: cand.id, jobId: job.id } },
  });
  const otherApp = await db.application.findUniqueOrThrow({
    where: {
      candidateId_jobId: { candidateId: otherCand.id, jobId: otherJob.id },
    },
  });

  // Spoofed HTML attachment rejected with 400
  const htmlRes = await page.request.post(`/api/candidates/${cand.id}/notes`, {
    headers: { Origin: origin },
    multipart: {
      body: "Note with blocked html",
      applicationId: app.id,
      files: {
        name: "spoofed-note.html",
        mimeType: "text/html",
        buffer: readFileSync(fixturePath("spoofed-note.html")),
      },
    },
  });
  expect(htmlRes.status()).toBe(400);

  // Mentioning unassigned Hiring Manager rejected with 400
  const badMentionRes = await post(page, `/api/candidates/${cand.id}/notes`, {
    body: "Should reject unassigned mention",
    applicationId: app.id,
    mentionedUserIds: ["seed-user-manager-2"],
  });
  expect(badMentionRes.status()).toBe(400);

  // Valid note via UI: select application, mention authorized Hiring Manager, attach text file
  await page.goto(`/candidates/${cand.id}`);
  await page.locator("#note-application").selectOption(app.id);
  await page
    .locator("#note-body")
    .fill("@Jordan Lee please check the attached interview prep notes.");
  await page.getByRole("button", { name: /@Jordan Lee/ }).click();
  await page
    .getByLabel("Attach files to note", { exact: true })
    .setInputFiles(fixturePath("note-attachment.txt"));
  const noteResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes(`/api/candidates/${cand.id}/notes`) &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  const noteSaveResponse = await noteResponsePromise;
  expect(noteSaveResponse.status()).toBe(201);
  await expect(page.getByText("note-attachment.txt").first()).toBeVisible();

  const savedNote = await db.note.findFirstOrThrow({
    where: { candidateId: cand.id, applicationId: app.id },
    include: { attachments: true, mentions: true },
  });
  expect(
    savedNote.mentions.some((m) => m.userId === "seed-user-manager-1"),
  ).toBe(true);
  expect(savedNote.attachments).toHaveLength(1);
  const attachmentId = savedNote.attachments[0].id;

  // Create another job's private note attachment for RBAC test
  const privateNoteRes = await page.request.post(
    `/api/candidates/${otherCand.id}/notes`,
    {
      headers: { Origin: origin },
      multipart: {
        body: "Private other-job note",
        applicationId: otherApp.id,
        files: {
          name: "note-attachment.txt",
          mimeType: "text/plain",
          buffer: readFileSync(fixturePath("note-attachment.txt")),
        },
      },
    },
  );
  expect(privateNoteRes.status()).toBe(201);
  const privateNoteBody = (await privateNoteRes.json()) as {
    attachments: Array<{ id: string }>;
  };
  const privateAttachmentId = privateNoteBody.attachments[0].id;

  // Download headers & exact contents check
  const downloadRes = await page.request.get(`/api/files/${attachmentId}`);
  expect(downloadRes.status()).toBe(200);
  expect(downloadRes.headers()["x-content-type-options"]).toBe("nosniff");
  expect(downloadRes.headers()["content-disposition"]).toContain("attachment");
  expect(await downloadRes.text()).toContain(
    "Synthetic interview notes attachment for Phase 5 verification.",
  );

  // Switch to mentioned Hiring Manager
  await logout(page);
  await login(page, "manager@apttrac.local");

  // Mention notification exists and appears in topbar bell
  const mentionNotif = await db.notification.findFirst({
    where: {
      userId: "seed-user-manager-1",
      noteId: savedNote.id,
      type: "MENTION",
    },
  });
  expect(mentionNotif).not.toBeNull();
  await page.getByRole("button", { name: /Notifications/i }).click();
  await expect(page.getByText(/mentioned you/i).first()).toBeVisible();

  // Can download assigned note attachment, denied other job's attachment
  expect((await page.request.get(`/api/files/${attachmentId}`)).status()).toBe(
    200,
  );
  expect([403, 404]).toContain(
    (await page.request.get(`/api/files/${privateAttachmentId}`)).status(),
  );

  // Can create scoped note on assigned job, denied unscoped note
  expect(
    (
      await post(page, `/api/candidates/${cand.id}/notes`, {
        body: "Scoped manager note",
        applicationId: app.id,
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await post(page, `/api/candidates/${cand.id}/notes`, {
        body: "Unscoped manager note",
      })
    ).status(),
  ).toBe(403);
});

test("email templates management and simulated sending render variables and restrict managers", async ({
  page,
}) => {
  await login(page); // Recruiter
  const job = await createOpenJob(page, "Phase 5 Email Job", [
    "seed-user-manager-1",
  ]);
  const cand = await createCandidate(
    page,
    "Email Recipient",
    "email-phase5@example.com",
    job.id,
  );

  // Recruiter can access /settings/email-templates while /settings stays Admin-only
  await expect(
    page.getByRole("link", { name: "Email templates", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Settings", exact: true }),
  ).toHaveCount(0);

  await page.goto("/settings/email-templates");
  await expect(
    page.getByRole("heading", { name: "Email templates", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "New template", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("#template-name").fill("Phase 5 Follow-up");
  await dialog.locator("#template-type").selectOption("CUSTOM");
  await dialog
    .locator("#template-subject")
    .fill("Update for {{candidate_name}} — {{job_title}}");
  await dialog
    .locator("#template-body")
    .fill(
      "Hi {{candidate_name}}, thank you from {{company_name}} regarding {{job_title}}.",
    );
  await dialog
    .getByRole("button", { name: "Create template", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Phase 5 Follow-up").first()).toBeVisible();

  // Send simulated email from candidate profile
  await page.goto(`/candidates/${cand.id}`);
  await page.getByRole("button", { name: "Send email", exact: true }).click();
  const sendDialog = page.getByRole("dialog");
  await expect(sendDialog).toBeVisible();
  await expect(sendDialog).toContainText(
    "Simulated delivery — logged locally, no external email sent.",
  );

  const tpl = await db.emailTemplate.findUniqueOrThrow({
    where: { name: "Phase 5 Follow-up" },
  });
  await sendDialog.locator("#send-email-template").selectOption(tpl.id);
  await expect(sendDialog.locator("#send-email-subject")).toHaveValue(
    /Email Recipient — Phase 5 Email Job/,
  );
  await sendDialog
    .getByRole("button", { name: "Send simulated email", exact: true })
    .click();
  await expect(sendDialog).toBeHidden();

  await page.reload();
  await expect(
    page.getByText("Update for Email Recipient — Phase 5 Email Job").first(),
  ).toBeVisible();
  await expect(
    page.getByText("Simulated", { exact: true }).first(),
  ).toBeVisible();

  // Hiring Manager sees Access restricted on /settings/email-templates and gets 403 on APIs
  await logout(page);
  await login(page, "manager@apttrac.local");
  await expect(
    page.getByRole("link", { name: "Email templates", exact: true }),
  ).toHaveCount(0);
  await page.goto("/settings/email-templates");
  await expect(
    page.getByRole("heading", { name: "Access restricted" }),
  ).toBeVisible();
  expect((await page.request.get("/api/email-templates")).status()).toBe(403);
  expect(
    (
      await post(page, "/api/emails/send", {
        candidateId: cand.id,
        subject: "Nope",
        body: "Nope",
      })
    ).status(),
  ).toBe(403);
});

test("phase 5 pages render cleanly in light, dark and mobile viewports without errors", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });

  await login(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/interviews");
  await expect(
    page.getByRole("heading", { name: "Interviews", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "interviews-list-light.png"),
  });

  await page.getByRole("tab", { name: "Calendar", exact: true }).click();
  await page.screenshot({
    path: path.join(screenshotDir, "interviews-calendar-light.png"),
  });

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    path: path.join(screenshotDir, "interviews-calendar-dark.png"),
  });
  await page.getByRole("button", { name: "Switch to light mode" }).click();

  await page.goto("/settings/email-templates");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "email-templates-light.png"),
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/interviews");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "interviews-mobile.png"),
  });

  await page.goto("/candidates/seed-candidate-1");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: path.join(screenshotDir, "candidate-collab-mobile.png"),
    fullPage: true,
  });

  expect(browserErrors).toEqual([]);
});

# Phase 5 verification

Verified on 2027-01-01 using isolated SQLite database `prisma/e2e.db`, isolated upload root `storage/e2e-uploads`, deterministic synthetic fixtures (`tests/e2e/fixtures/note-attachment.txt`, `spoofed-note.html`), and Playwright Chromium (`chromium-1260`).

## Acceptance flows verified

1. **Interviews scheduling, calendar, overlap conflict, reschedule, cancel & permissions** (`phase-5-collaboration.spec.ts`):
   - Recruiter schedules an `ONLINE` interview (`Asia/Kolkata`) via `InterviewDialog` on `/interviews`; persists across reload in List view and renders as a candidate pill (`Priya Interview`) in Calendar view (clicking opens the day card with `Architecture Review`).
   - Overlapping interview for the same interviewer returns HTTP `409` (`"This interviewer already has a scheduled interview during that time."`).
   - Rescheduling via `PATCH /api/interviews/[id]` (`action: "reschedule"`) persists and updates the reminder.
   - Cancelling via `ConfirmDialog` in the UI sets status to `CANCELLED` and removes/excludes pending `INTERVIEW_REMINDER` notifications from the topbar bell.
   - Hiring Manager can cancel on an assigned job, cannot schedule on an unassigned job (`403`/`404`), and cannot complete another interviewer's interview (`403`).
2. **Scorecards & aggregate feedback**:
   - Assigned interviewer (`manager@apttrac.local`) submits a scorecard via `ScorecardDialog` (`Technical 5`, `Communication 4`, `Culture fit 3`), updating candidate profile aggregate feedback (`4.0 / 5` + per-category averages) and persisting across reload.
   - Editing the scorecard updates persisted ratings (`4 / 4 / 4`) and comments.
   - Non-assigned Recruiter sees **no** `Submit scorecard` button and receives HTTP `403` from direct `POST /api/interviews/[id]/scorecard`.
3. **Internal notes, `@mentions`, mention notifications & private attachments**:
   - Recruiter creates an application-scoped note via `NotesPanel`, mentions authorized Hiring Manager (`@Jordan Lee`), and attaches `note-attachment.txt`.
   - Downloading via `GET /api/files/[id]` returns HTTP `200`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and exact UTF-8 contents.
   - `spoofed-note.html` is rejected with HTTP `400`; mentioning an unassigned Hiring Manager is rejected with HTTP `400`.
   - Mentioned Hiring Manager sees the **Mention notification** in the topbar bell, can download the assigned job's note attachment (`200`), can create a scoped note on the assigned job (`201`), and is denied unscoped notes (`403`) and another job's note attachments (`403`/`404`).
4. **Email templates & simulated sending**:
   - Recruiter accesses `/settings/email-templates` (while `/settings` stays strictly Admin-only), creates a custom template using `{{candidate_name}}`, `{{job_title}}`, and `{{company_name}}`, and sends a simulated email from `/candidates/[id]`.
   - `SendEmailDialog` clearly discloses `"Simulated delivery — logged locally, no external email sent."`, renders variables live, persists the `Simulated` log in `Email history` and `Timeline`.
   - Hiring Manager does not see the `Email templates` nav link, sees `"Access restricted"` on `/settings/email-templates`, and gets HTTP `403` from `/api/email-templates` and `/api/emails/send`.
5. **Responsive, theme & console hygiene**:
   - `/interviews` (List & Calendar), `/settings/email-templates`, and `/candidates/[id]` render cleanly in desktop light (`1440×900`), desktop dark (`1440×900`), and mobile (`390×844`) viewports with zero page-level horizontal overflow and zero console, page, or hydration errors.

## Evidence

- `npm.cmd run typecheck` (`tsc --noEmit`): **PASS** (0 errors).
- `npm.cmd run lint` (`eslint . --ext .js,.mjs,.ts,.tsx`): **PASS** (0 errors, 0 warnings).
- Prettier formatting on all added/modified Phase 5 files: **PASS** (`All matched files use Prettier code style!`).
- `npm.cmd run build` (`prisma generate && next build`): **PASS** (`Next.js 15.5.31`, Prisma Client `6.19.3`, exit 0; all new Phase 5 routes compiled cleanly).
- Playwright E2E suite (same build, `chromium-1260`):
  - Full 29-test run (`task-318`): **26 passed, 3 failed** (7.3m) — all 3 failures were test-assertion updates, with **0 application bugs**:
    1. `jobs-candidates.spec.ts` strict-mode collision on `VISIBLE ASSIGNED NOTE SENTINEL` because Phase 5 now renders authorized notes/emails/scorecards in both their dedicated cards and the `Timeline` (updated to `.first()`, preserving the negative `haveCount(0)` assertion on `PRIVATE UNASSIGNED`).
    2. `phase-5-collaboration.spec.ts` Calendar assertion checked interview title before clicking the candidate pill (`Priya Interview`).
    3. `phase-5-collaboration.spec.ts` queried DB for the saved note before awaiting `POST /api/candidates/[id]/notes` response.
  - Re-run of those 3 updated tests (`task-351`): **3 / 3 passed (1.4m)**.
- Hygiene: `next-env.d.ts` restored cleanly to `./.next/types/routes.d.ts`.

## Visual inspection

- `interviews-list-light.png`: crisp rounded interview cards, clear status pills, inline scorecard summary (`4.0/5`), timezone indicator (`Asia/Kolkata`), and clean actions.
- `interviews-calendar-light.png` & `interviews-calendar-dark.png`: clean Monday–Sunday calendar grid with balanced light/dark contrast, candidate pills, and zero error overlays.
- `email-templates-light.png`: readable template cards showing placeholders, types, active badges, and `Edit`/`Deactivate` controls.
- `interviews-mobile.png` & `candidate-collab-mobile.png`: clean `390px` stacked layouts with zero horizontal overflow across all new Phase 5 cards.

## Scope & schema notes

- No Prisma schema changes, migrations, or new npm dependencies were required in Phase 5.
- All email sending remains local simulation (`provider: "simulation"`, `status: "SIMULATED"`).
- Phase 6 gate remains intact; do not begin Phase 6 until the user instructs `continue`. No commit or push was performed automatically.

# Phase 6 verification

Verified on 2027-01-01 using isolated SQLite database `prisma/e2e.db`, isolated upload root `storage/e2e-uploads`, deterministic synthetic fixtures, and Playwright Chromium (`chromium-1260`).

## Acceptance flows verified

1. **Public careers listing & privacy boundaries** (`phase-6-careers-reports.spec.ts`):
   - Unauthenticated `/careers` loads cleanly with company headline (`Build something that matters.`) and ONLY `OPEN` unarchived roles (`Senior Frontend Engineer`, `Product Designer`). Draft (`Data Analyst Intern`), On Hold (`People Operations Specialist`), and Closed (`Backend Engineer`) roles do NOT appear.
   - Direct navigation to `/careers/backend-engineer` and `/careers/data-analyst-intern` returns HTTP `404`.
   - `#careers-search` narrows open roles cleanly.
2. **Public application, resume parsing, notifications, deduplication & profile non-overwrite**:
   - Spoofed PDF (`spoofed.pdf`) is rejected with an inline `role="alert"` error.
   - Valid `resume-match.pdf` application submits via `POST /api/public/applications` (`201`), returning ONLY `{ submitted, jobTitle, companyName, referenceId }`, rendering `"Application received"` + `[data-testid="application-reference-id"]`, creating candidate (`source: "CAREERS"`), parsing resume, computing explainable match score, inserting into `Applied` (`version: 0`, `ApplicationStageHistory` v0), and notifying active `ADMIN`/`RECRUITER`/assigned `HIRING_MANAGER` users (`NEW_APPLICANT`).
   - Duplicate application (same normalized email + same job) returns HTTP `409` without leaking internal data.
   - Existing candidate (`aarav.mehta@example.com`) applying to a different open job with altered name/phone succeeds (`201`), links the new resume strictly to `application.resumeId`, computes match score (`100%`), and **preserves** the existing candidate's original `name`, `phone`, and primary `resumeId`.
   - Recruiter sees the new-applicant notification in the topbar bell.
3. **Live dashboard KPIs, Reports analytics, CSV exports & Hiring Manager scoping**:
   - `/dashboard` renders all 5 KPIs (`Open jobs`, `Total candidates`, `Interviews this week`, `Offers pending`, `Time-to-hire`) and the client-mounted `Hiring funnel` Recharts bar chart with accessible stage counts.
   - `/reports` renders all 4 analytics sections (`Funnel conversion` + `Skipped-stage paths`, `Time in stage`, `Source effectiveness`, `Hires by month`) with historical vs occupancy callout, filters, charts, and accessible HTML tables.
   - `/api/exports/funnel`, `/api/exports/time-in-stage`, `/api/exports/sources`, and `/api/exports/hires-by-month` return HTTP `200` `text/csv` with `attachment`, `nosniff`, and `private, no-store` (`401` for guests, `404` for unknown report).
   - Hiring Manager (`manager@apttrac.local`) sees only assigned job data on `/reports` and `/api/exports/sources?jobId=seed-job-2` (no unassigned `Product Designer` data).
4. **Responsive, theme & console hygiene**:
   - `/careers` (desktop light/dark), `/careers/senior-frontend-engineer/apply` (mobile `390×844`), `/dashboard` (desktop light), and `/reports` (desktop light/dark & mobile `390×844`) render cleanly with zero page-level horizontal overflow and zero console, page, hydration, or Recharts `width(-1)` warnings.

## Evidence

- `npm.cmd run typecheck` (`tsc --noEmit`): **PASS** (0 errors).
- `npm.cmd run lint` (`eslint . --ext .js,.mjs,.ts,.tsx`): **PASS** (0 errors, 0 warnings).
- Prettier formatting on all added/modified Phase 6 files: **PASS** (`All matched files use Prettier code style!`).
- `npm.cmd run build` (`prisma generate && next build`): **PASS** (`Next.js 15.5.31`, Prisma Client `6.19.3`, exit 0; all new Phase 6 routes compiled cleanly).
- Playwright E2E suite (same build, `chromium-1260`):
  - Full 33-test run (`task-427`): **32 passed, 1 failed** (8.5m) — all 4 new Phase 6 tests, all 5 Phase 5 tests, all 9 auth tests, and all 8 jobs/candidates tests passed on the first run; 1 pre-existing Phase 4 test (`pipeline-resumes.spec.ts:692`) raced because it uploaded `resume-match.pdf` before awaiting the in-flight `POST /api/resumes/[id]/reparse` response.
  - Updated test + Phase 6 visual check re-run (`task-452`): **2 / 2 passed (1.6m)**.
- Hygiene: `next-env.d.ts` restored cleanly to `./.next/types/routes.d.ts`.

## Visual inspection

- `careers-desktop-light.png` & `careers-desktop-dark.png`: crisp branded public careers pages with role cards, salary ranges, search/filters, and zero private workspace links.
- `careers-apply-mobile.png`: clean `390px` stacked public apply form with clear labels, resume upload hint, and footer contact link.
- `dashboard-light.png`: all 5 KPI cards + full-color `Hiring funnel` bar chart and accessible stage pills.
- `reports-light.png`, `reports-dark.png` & `reports-mobile.png`: all 4 Recharts charts (`Funnel conversion`, `Time in stage`, `Source effectiveness`, `Hires by month`) rendered with crisp light/dark contrast, readable tables, `Export CSV` buttons, and zero page-level overflow.

## Scope & schema notes

- No Prisma schema changes, migrations, or new npm dependencies were required in Phase 6.
- Phase 7 gate remains intact; do not begin Phase 7 until the user instructs `continue`. No commit or push was performed automatically.

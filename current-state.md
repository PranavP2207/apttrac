# Current state: AptTraC

Last updated: 2027-01-01

## Project and scope

- Goal: Complete a polished Applicant Tracking System using the user's stack and seven delivery phases.
- Current stage: Phase 6 complete and verified locally. Stop before Phase 7 until the user says `continue`.
- App root: repository root.
- Repository maintenance: organization and presentation cleanup complete and verified locally; see [cleanup evidence](docs/verification/repository-cleanup.md).
- Requirements and phase gates: [instructions.md](instructions.md); architecture/schema: [docs/architecture.md](docs/architecture.md).

## Implemented and verified

- Phase 1: complete architecture, feature folders and portable Prisma schema (20 models, 13 enums).
- Phase 2: pinned Next.js 15.5.27, React 18, TypeScript, Tailwind/shadcn-style Radix UI, Prisma 6.19.3/SQLite, NextAuth credentials login/logout, three roles, active-user/session-version checks, scoped queries and synthetic seed.
- Seed: 6 users, 5 jobs, 30 profiles, 36 applications, 12 interviews, 4 scorecards, 8 notes, 4 templates. Idempotent reruns preserve existing data/passwords.
- Responsive shell, collapsible sidebar/mobile navigation, keyboard global search, themes, profile menu, empty/loading/error states and confirmation/toast primitives.
- Phase 3 jobs: validated create/edit, assignments, matching keywords, copied company stages, independent Draft duplication, close, reversible archive/restore, status/type/text filters, sort and pagination.
- Phase 3: normalized unique email, contact/source/summary, tags/ratings, create/edit, reversible archive/restore, optional initial application and additional applications to open jobs, each with Applied history and audit in one transaction.
- Phase 4 pipeline: per-job Kanban board (`/jobs/[id]/pipeline`) with `@dnd-kit` drag-and-drop (pointer + keyboard + `aria-live` announcements + deterministic `<DndContext id>`), accessible non-DnD `Move to stage` menu, optimistic moves with `expectedVersion` concurrency (`409` on stale write), stage history + audit logging, same-stage reordering without fake history rows, custom stage manager (add/rename/reorder/safe retire blocking core and non-empty stages), and bulk stage move/reject with confirmation. Candidate bulk actions also support `move-stage` and `reject`.
- Phase 4 resumes & matching: private local file storage (`storage/uploads`, isolated `storage/e2e-uploads` for E2E), allowlisted PDF/DOCX uploads (<= 5 MB) with magic-byte + DOCX `word/document.xml` validation, text extraction via `unpdf@3.1.1` / `mammoth@1.13.1` (`jszip@3.10.2`), safe attachment downloads (`nosniff`, `private, no-store`, manager scoping), retryable `FAILED` state for scanned/image-only PDFs (`matchScore: null`, never `0%`), symbol-safe explainable keyword matcher (`C++`, `C#`, `.NET`, `Node.js`, `Next.js`), stale-score detection + recalculate endpoint, `MatchBadge` dialog, `ResumePanel`, and "Suggest keywords" button in the job form.
- Phase 5 collaboration: interview scheduling/rescheduling/completing/cancelling with IANA timezone conversion + DST gap rejection (`date-fns-tz`), transactional interviewer overlap protection (`409`), List & Calendar views (`/interviews`), due-only active topbar reminder notifications, strict interviewer-only scorecards (`403` for non-assigned users including Admins) with overall + per-category feedback averages, internal notes with scoped `@mentions` + mention notifications + private attachments (`pdf/docx/txt/png/jpg/jpeg/webp` <= 5 MB with magic-byte/UTF-8 checks), and editable email templates (`/settings/email-templates`, Admin/Recruiter) with local simulated sending (`EmailLog` snapshot, idempotency key, `provider: "simulation"`).
- Phase 6 careers, dashboard & reports: public careers pages (`/careers`, `/careers/[slug]`, `/careers/[slug]/apply`) exposing only `OPEN` unarchived roles with zero auth/private leaks, rate-limited `POST /api/public/applications` with resume parsing, match scoring, `NEW_APPLICANT` notifications, and privacy-preserving dedupe (never overwrites existing candidate fields/primary resume; `409` on duplicate job application; returns only `{ submitted, jobTitle, companyName, referenceId }`). Live `/dashboard` KPIs (`Open jobs`, `Total candidates`, `Interviews this week`, `Offers pending`, `Time-to-hire`) + client-mounted Recharts `Hiring funnel`. Historical `/reports` analytics (`Funnel conversion` + `Skipped-stage paths`, `Time in stage`, `Source effectiveness`, `Hires by month`) with URL filters, scoped CSV exports (`/api/exports/[report]`, formula neutralization, `nosniff`, `private, no-store`), and Hiring Manager scoping across all views and exports.
- Profiles combine scoped applications, activity, stage history, existing interviews/scorecards, notes and email logs. Managers cannot edit global records, move stages, upload resumes, or view another job's private content or unassigned candidate resumes.
- Candidate filters: name/email, job, stage, source, tag, exact rating, inclusive UTC creation dates and archive status. Job/stage match the same application. Ten records per page, stable sorting, bounded selection, atomic bulk tags and filtered/selected CSV with formula-prefix protection.
- JSON writes use shared Zod validation, role/origin checks, stale updatedAt rejection and transactional audit. Bulk tags advance the profile revision to protect older edit forms.
- Read-only foundations remain for overview, interviews, activity and Admin company/team settings. Later-phase mutation workflows are not implemented.

## Validation evidence

- 2027-01-01 (Phase 6): TypeScript (`tsc --noEmit`), ESLint (0 errors/warnings), Prettier on all Phase 6 files, and production build (`Next.js 15.5.31`, Prisma `6.19.3`) pass.
- Playwright E2E suite (Phase 6, `chromium-1260`): full 33-test run passed **32/33** (8.5m; all 4 new Phase 6 tests, all 5 Phase 5 tests, all 9 auth tests, all 8 jobs/candidates tests passed first try; 1 pre-existing Phase 4 test raced on `reparse` before uploading `resume-match.pdf`, fixed to await `POST /api/resumes/[id]/reparse`); targeted re-run passed **2/2 (1.6m)**. Zero application bugs or console/page/hydration/Recharts `width(-1)` warnings. Evidence: [docs/verification/phase-6.md](docs/verification/phase-6.md).
- Visual inspection of `/careers` (light/dark), `/careers/[slug]/apply` (mobile), `/dashboard` (light with rendered Recharts Hiring funnel), and `/reports` (light/dark/mobile with all 4 rendered Recharts charts) passed with zero error overlays and zero page-level horizontal overflow.
- `next-env.d.ts` restored cleanly to `./.next/types/routes.d.ts`.
- 2027-01-01 (Phase 5): TypeScript (`tsc --noEmit`), ESLint (0 errors/warnings), Prettier on all Phase 5 files, and production build (`Next.js 15.5.31`, Prisma `6.19.3`) pass.
- Playwright E2E suite (Phase 5, `chromium-1260`): full 29-test run passed **26/29** with 3 test-assertion updates needed (dedicated Phase 5 cards duplicate visible sentinels alongside Timeline, Calendar pill shows candidate name until clicked, note save race before `POST` completion); targeted re-run of those 3 updated specs passed **3/3 (1.4m)**. Zero application bugs or console/page/hydration errors. Evidence: [docs/verification/phase-5.md](docs/verification/phase-5.md).
- Visual inspection of `/interviews` (List light, Calendar light/dark, mobile), `/settings/email-templates` light, and `/candidates/[id]` mobile passed with zero error overlays and zero page-level horizontal overflow.
- `next-env.d.ts` restored cleanly to `./.next/types/routes.d.ts`.
- 2027-01-01 (Phase 4 + security patch wrap-up): Patched `next`/`eslint-config-next` (`15.5.27` → `15.5.31`) and `semver` (`7.8.5` → `7.8.6`, `6.3.1` → `6.3.2`), ignored `storage/e2e-uploads/` in `.gitignore`, and kept `next-env.d.ts` pointing at `./.next/types/routes.d.ts`. TypeScript (`tsc --noEmit`), ESLint (0 errors/warnings), Prettier on all Phase 4 files, and production build (`prisma generate && next build`) pass.
- Full Playwright E2E suite (post-patch): **24 passed (5.0m)** — all 17 existing Phase 2/3 flows + 7 new Phase 4 flows (`tests/e2e/pipeline-resumes.spec.ts` using deterministic synthetic fixtures in `tests/e2e/fixtures/`); zero failures, skips, console errors, or hydration errors.
- Visual inspection of desktop light/dark Kanban board, mobile Kanban board, mobile candidate profile, and desktop `MatchBadge` breakdown dialog passed with zero error overlays and zero page-level horizontal overflow. Evidence: [docs/verification/phase-4.md](docs/verification/phase-4.md), I-006.
- Production dependency audit on 2027-01-01: dropped from **6 total** (`1 critical`, `4 high`, `1 moderate`) to **4 total** (`0 critical`, `4 high`, `0 moderate`, `0 low`, `0 info`). `next@15.5.31`, `semver@7.8.6`/`6.3.2`, and new parser deps (`unpdf@3.1.1`, `mammoth@1.13.1`, `jszip@3.10.2`) all report **0 findings**. Remaining 4 high findings are major-bump-only stacks (`zod@3.25.76`, `prisma@6.19.3`/`@prisma/config`/`effect`), tracked in `I-007`. Full development audit remains tracked in `I-002`.
- Repo-wide `format:check` flags 109 pre-existing Phase 2/3 files purely for CRLF line endings; all Phase 4 files pass Prettier cleanly.
- 2026-10-13 (Phase 3 / cleanup): 17-flow suite, production smoke, and provider-switched PostgreSQL validation passed; see [docs/verification/phase-3.md](docs/verification/phase-3.md) and [docs/verification/repository-cleanup.md](docs/verification/repository-cleanup.md).
- Generated HTML/JSON reports and screenshots are in `playwright-report/` and `test-results/`, ignored by Git.
- No Prisma schema changes or migrations were needed in Phase 4. Live PostgreSQL migration and deployment were not performed.

## Environment and delivery

- Full source: `app/`, `components/`, `features/`, `lib/`, `prisma/`, `types/`; browser tests in `tests/e2e/`, verification helpers in `scripts/verification/`, guides and evidence in `docs/`.
- Fresh setup: `npm.cmd ci`, `npm.cmd run setup`, `npm.cmd run dev`; see README. Existing .env and local accounts were preserved through the AptTraC rename.
- Local development data: ignored `prisma/dev.db`. E2E resets only `prisma/e2e.db`, runs at port 3100 and builds to `.next-e2e`.
- Final production preview runs at `http://localhost:3000`, bound to 127.0.0.1, in a tool-managed process. Restart with `npm.cmd run start -- --hostname 127.0.0.1` after a build if needed. Use the configured NEXTAUTH_URL origin for writes.
- Official GitHub CLI 2.102.0 is installed/authenticated as PranavP2207. Private repo: https://github.com/PranavP2207/apttrac; local main tracks origin/main over HTTPS. Phase 3 source commit `4a03d9afc71cb6ef2a8f0127977498a58fe948e4` was pushed, and its full SHA matched GitHub main. The staged 52-file publication inspection excluded the local authentication secret, credentials, generated outputs and hiring data.
- Keep .env, credentials, databases, uploads, build outputs and browser artifacts out of Git. Only synthetic example/test credentials belong in source.
- Repository description and seven descriptive topics are present on GitHub; private visibility was confirmed during cleanup.

## Remaining work

- Phase 7: editable settings/users/tags/default stages, notification actions, polish and final testing; revisit I-002 and I-007.

## Next actions

1. Wait for the user's next `continue`; Phase 6 is complete and verified locally (not yet committed/pushed).
2. Start Phase 7 with acceptance cases and context reconciliation.

## Latest checkpoint

- 2027-01-01: Phase 6 complete and verified locally. Public careers, privacy-preserving deduped applications, live dashboard KPIs/funnel, historical Reports analytics, and scoped CSV exports all verified (`32/33` initial + `2/2` re-run green; `typecheck`, `lint`, Phase 6 Prettier, and `build` green). Phase 7 has not started.

# Phase 4 verification

Verified on 2027-01-01 using isolated SQLite database `prisma/e2e.db`, isolated upload root `storage/e2e-uploads`, deterministic synthetic PDF/DOCX fixtures under `tests/e2e/fixtures/`, and Playwright Chromium.

## Acceptance flows verified

1. **Per-job Kanban board & accessible stage move** (`pipeline-resumes.spec.ts`): `/jobs/[id]/pipeline` renders seeded stages and applications; opening `Move {candidate} to stage` menu moves an application to `Screening`, persists across reload, increments `version`, writes `ApplicationStageHistory` and `APPLICATION_STAGE_CHANGED` audit activity, and updates the candidate timeline (`Applied → Screening`).
2. **Drag-and-drop & optimistic concurrency**: `@dnd-kit` pointer drag handle moves a card across stages and persists the new stage/version; a stale `expectedVersion` move request to `POST /api/applications/[id]/stage` returns HTTP `409` without corrupting stage, version, or history.
3. **Pipeline stage customization**: Core `APPLIED`, `HIRED`, and `REJECTED` stages cannot be retired via API (`400`) or UI (disabled). Custom stages can be added, renamed, reordered, blocked from retiring while holding applications (`400`), and cleanly retired once empty (`archivedAt` set, removed from active board).
4. **Bulk stage move & bulk reject**: Selecting multiple cards on the board supports bulk stage move (`POST /api/jobs/[id]/applications/bulk`) and bulk reject via `ConfirmDialog`, persisting `rejectedAt`, incremented `version`, and `ApplicationStageHistory` rows. Candidate list bulk actions (`POST /api/candidates/bulk`) are also extended with `move-stage` and `reject`.
5. **Resume upload, DOCX update, explainable match symbols, download headers & manager RBAC**:
   - Uploading `resume-match.pdf` (`TypeScript React SQL Next.js C++ .NET PostgreSQL`) parses text via `unpdf@3.1.1`, computes exact `6/8 = 75%` score (including special symbols `C++` and `.NET`), and opens the explainable `MatchBadge` dialog listing matched/missing keywords and `"Keyword overlap score — not an automated hiring decision."`.
   - Uploading `resume-match.docx` (`TypeScript React SQL testing Docker`) parses text via `mammoth@1.13.1` (validated with `jszip@3.10.2`) and updates the match score to `4/8 = 50%`.
   - Downloading via `GET /api/files/[id]` returns HTTP `200` with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.
   - Hiring Manager can download an assigned candidate's resume (`200`), is denied unassigned candidate resumes (`403`/`404`), and receives `403` on stage move and resume upload mutations.
6. **Failure & stale-score states**:
   - `spoofed.pdf` (plain text renamed `.pdf`) is rejected with HTTP `400`.
   - `resume-scanned.pdf` (image-only PDF with no extractable text) uploads and remains downloadable with `parseStatus: "FAILED"`, `"Text could not be extracted"`, `matchScore: null` (never `0%`), and a working `Retry parse` action (`POST /api/resumes/[id]/reparse`).
   - Editing job `matchKeywords` increments `requirementsVersion` and marks the existing score as **Stale** until `Recalculate` (`POST /api/applications/[id]/match`) runs, updating the score to `100%` and clearing the stale indicator.
7. **Responsive, theme & console checks**: `/jobs/[id]/pipeline` and `/candidates/[id]` render cleanly in desktop light (`1440×900`), desktop dark (`1440×900`), and mobile (`390×844`) viewports with zero page-level horizontal overflow and zero console/page errors.

## Evidence

- `npm.cmd run typecheck` (`tsc --noEmit`): **PASS** (0 errors).
- `npm.cmd run lint` (`eslint . --ext .js,.mjs,.ts,.tsx`): **PASS** (0 errors, 0 warnings).
- Prettier formatting on all Phase 4 files (including `tests/e2e/pipeline-resumes.spec.ts` and `tests/e2e/fixtures/generate.mjs`): **PASS** (`All matched files use Prettier code style!`). Note: repo-wide `npm.cmd run format:check` flags 109 pre-existing Phase 2/3 files purely for CRLF line endings (`\r\n`).
- `npm.cmd run build` (`prisma generate && next build`): **PASS** (exit 0; all new Phase 4 API routes and `/jobs/[id]/pipeline` compiled cleanly on `Next.js 15.5.31`, Prisma Client `6.19.3`).
- `npm.cmd run test:e2e`: **24 passed (5.0m)** — re-verified after patching `next`/`eslint-config-next` to `15.5.31` and `semver` to `7.8.6` (all 17 existing Phase 2/3 flows + all 7 new Phase 4 flows, 0 failures, 0 skips, 0 console/page/hydration errors). Executed via an external scratch config pointing to the locally installed Playwright Chromium binary (`chromium-1260`) because the lockfile's default revision (`1248`) was not downloaded in this offline machine cache.
- Production dependency audit (`npm.cmd audit --omit=dev --json`):
  - Before patch (`next@15.5.27`, `semver@7.8.5`): **6 total** (`1 critical`, `4 high`, `1 moderate`).
  - After patch (`next@15.5.31`, `eslint-config-next@15.5.31`, `semver@7.8.6`/`6.3.2`): **4 total** (`0 critical`, `4 high`, `0 moderate`, `0 low`, `0 info`).
  - Newly added parser dependencies (`unpdf@3.1.1`, `mammoth@1.13.1`, `jszip@3.10.2`), `next@15.5.31`, and `semver@7.8.6`/`6.3.2` all have **0 findings**.
  - Remaining 4 high entries are major-bump-only pre-existing stacks: `zod@3.25.76` (fix requires `zod@4.6.7`) and `prisma@6.19.3` → `@prisma/config` → `effect <= 3.22.0` (fix requires `prisma@8.0.2`). Tracked in `known-issues.md` (`I-007`).
- Hygiene checks: added `storage/e2e-uploads/` to `.gitignore`; restored `next-env.d.ts` so it points to `./.next/types/routes.d.ts` (zero diff after `npm.cmd run build`).

## Defects found and resolved during verification

- **I-006 (Resolved)**: `<DndContext>` in `features/pipeline/components/pipeline-board.tsx` lacked a deterministic `id` prop, causing a React SSR/client hydration mismatch on `aria-describedby` (`DndDescribedBy-0`/`1` vs `DndDescribedBy-2`) and a Next.js dev error badge. Resolved by adding `id={\`pipeline-dnd-${job.id}\`}`, rebuilding, and confirming 0 console/hydration errors across all 24 tests and fresh screenshots.

## Visual inspection

- Desktop light (`pipeline-desktop-light.png`) and dark (`pipeline-desktop-dark.png`) Kanban boards render clearly with balanced contrast, readable stage counts, crisp cards, and zero error overlays.
- Mobile Kanban board (`pipeline-mobile.png`) scrolls horizontally inside the board container with zero page-level overflow.
- Candidate profile (`candidate-profile-mobile.png`) and explainable match breakdown dialog (`candidate-resume-match-light.png`) display matched/missing symbols (`C++`, `.NET`), clear disclaimer copy, and toast feedback cleanly.

## Scope & schema notes

- No Prisma schema changes or migrations were required in Phase 4.
- Live PostgreSQL migration and hosted deployment were not performed.
- Phase 5 gate remains intact; do not begin Phase 5 until the user instructs `continue`.

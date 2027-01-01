# Phase 7 verification

Verified on 2027-01-01 using isolated SQLite database `prisma/e2e.db`, isolated upload root `storage/e2e-uploads`, deterministic synthetic fixtures, and Playwright Chromium (`chromium-1260`).

## Acceptance flows verified

1. **Company settings & public careers propagation** (`phase-7-settings-notifications.spec.ts`):
   - Admin updates company name (`Meridian Labs`), careers headline, and contact email on `/settings/company`; changes persist across reload and reflect immediately on public `/careers`. Original settings restored afterward.
   - Recruiter sees `"Access restricted"` on `/settings/company` and receives HTTP `403` on `PATCH /api/settings/company`.
2. **Default pipeline stages**:
   - Admin adds custom default stage (`Portfolio Review`), reorders it upward, and saves via `PUT /api/settings/pipeline-stages`.
   - Creating a new job copies the updated 8 default stages including `Portfolio Review`.
   - Attempting to remove core `APPLIED`, `HIRED`, or `REJECTED` stages via API returns HTTP `400`.
3. **Tags CRUD & role scoping**:
   - Recruiter accesses `/settings/tags` (while `/settings` stays strictly Admin-only), creates `Phase 7 Priority`, edits to `Phase 7 Top Pick`, and deletes via `ConfirmDialog`.
   - Hiring Manager sees `"Access restricted"` on `/settings/tags` and receives HTTP `403` from `/api/settings/tags`.
4. **User management, last-admin guard & live session revocation**:
   - Attempting to demote or disable the sole active Admin (`seed-user-admin`) returns HTTP `400` and keeps the Admin active.
   - Admin creates a new user on `/settings/users`, logs in as that user in a second browser context (`200` on `/api/workspace/summary`), then disables the user; `sessionVersion` increments and the second context immediately gets HTTP `401` and redirects to `/login`.
5. **Interactive notifications**:
   - Admin attempting to mark another user's notification read receives HTTP `404`.
   - Opening the topbar bell displays due unread notifications, marking one read (`PATCH /api/notifications/[id]`) succeeds, clicking `"Mark all as read"` (`POST /api/notifications/read-all`) clears all due unread items, and `"Notifications, 0 unread"` persists after reload.
6. **Responsive, theme & console hygiene**:
   - `/settings`, `/settings/company`, `/settings/pipeline`, `/settings/tags`, `/settings/users`, and the notification dropdown render cleanly in desktop light (`1440×900`), desktop dark (`1440×900`), and mobile (`390×844`) viewports with zero page-level horizontal overflow and zero console, page, or hydration errors.

## Evidence

- `npm.cmd run typecheck` (`tsc --noEmit`): **PASS** (0 errors).
- `npm.cmd run lint` (`eslint . --ext .js,.mjs,.ts,.tsx`): **PASS** (0 errors, 0 warnings).
- Prettier formatting on all added/modified Phase 7 files: **PASS** (`All matched files use Prettier code style!`).
- `npm.cmd run db:validate:postgres`: **PASS** (`The schema at .tmp\schema-postgres.prisma is valid`).
- `npm.cmd run build` (`prisma generate && next build`): **PASS** (`Next.js 15.5.31`, Prisma Client `6.19.3`, exit 0; all 64 routes across Phases 1–7 compiled cleanly).
- Full Playwright E2E suite (`task-539`, `chromium-1260`): **39 passed (7.2m)** — 0 failures, 0 skips, 0 console/page/hydration errors across ALL 7 phases (`auth.spec.ts`, `jobs-candidates.spec.ts`, `pipeline-resumes.spec.ts`, `phase-5-collaboration.spec.ts`, `phase-6-careers-reports.spec.ts`, `phase-7-settings-notifications.spec.ts`).
- Production dependency audit (`npm.cmd audit --omit=dev --json`): **4 total** (`0 critical`, `4 high`, `0 moderate`, `0 low`, `0 info`) — zero findings on `next@15.5.31`, `semver@7.8.6`/`6.3.2`, `unpdf@3.1.1`, `mammoth@1.13.1`, `jszip@3.10.2`. Remaining 4 high entries are major-bump-only pre-existing stacks (`zod@3.25.76` → v4, `prisma@6.19.3`/`@prisma/config`/`effect` → v8), tracked in `I-007`. Full dev audit remains tracked in `I-002`.
- Hygiene: `next-env.d.ts` restored cleanly to `./.next/types/routes.d.ts`.

## Visual inspection

- `settings-overview-light.png`: crisp 5-card Settings hub with horizontal sub-navigation bar.
- `settings-users-dark.png`: clear dark-mode team roster with role/active badges, last login timestamps, and `Add user`.
- `settings-pipeline-light.png`: intuitive default stage editor with color pickers, `Core` badges, disabled core removal, and keyboard up/down arrows.
- `notifications-dropdown-light.png`: clean notification popover listing due unread items and `Mark all as read` (captured mid-fade-in animation).
- `settings-company-mobile.png`: spotless `390px` responsive form + live `Careers preview` card with zero horizontal overflow.

## Scope & delivery notes

- No Prisma schema changes, migrations, or new npm dependencies were required in Phase 7.
- All 7 planned delivery phases are complete and verified locally. Phase 6 commit (`5f25692732646cde5e3981e2046ec45ecd38e57e`) is local pending push; Phase 7 changes are left uncommitted/unpushed per instructions.

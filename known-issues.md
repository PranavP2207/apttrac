# Known issues: AptTraC

Last updated: 2027-01-01

## Active issues

### I-007: Production dependency advisories on pre-existing major-pinned packages

- Status: open (mitigated from 6/1 critical to 4/0 critical on 2027-01-01)
- Impact: High advisories reported by `npm audit --omit=dev --json` on pre-existing `zod` and `prisma` stacks; `next@15.5.31`, `eslint-config-next@15.5.31`, `semver@7.8.6`/`6.3.2`, and newly added Phase 4 parser dependencies (`unpdf@3.1.1`, `mammoth@1.13.1`, `jszip@3.10.2`) all have **0 findings**.
- First observed: 2027-01-01.
- Evidence: Before patching, `npm.cmd audit --omit=dev --json` reported **6 total** (`1 critical`, `4 high`, `1 moderate`). After patching `next`/`eslint-config-next` (`15.5.27` → `15.5.31`) and `semver` (`7.8.5` → `7.8.6`, `6.3.1` → `6.3.2`), it reports **4 total** (`0 critical`, `4 high`, `0 moderate`, `0 low`, `0 info`): `zod@3.25.76` (GHSA-mrhx-c7xc-m3w5; fix requires major `zod@4.6.7`) and `prisma@6.19.3` → `@prisma/config` → `effect <= 3.22.0` (GHSA-7589-6fvf-x4pw; fix requires major `prisma@8.0.2`).
- Expected: Zero known production dependency advisories.
- Actual: Only major-bump-only pre-existing validation/ORM stacks remain; `D-004`/`D-006` intentionally preserve Prisma 6 and Zod 3 during feature delivery.
- Next action: Evaluate `zod` v4 and `prisma` v8 migration paths in a dedicated maintenance pass or Phase 7 hardening.

### I-002: Development dependency audit findings

- Status: open
- Impact: High advisory severity in development tools.
- First observed: 2026-10-09.
- Evidence: `npm.cmd audit --json` reports 9 findings (7 high, 2 moderate). Underlying advisories: braces stack-exhaustion ([GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)) and selector parsing CPU exhaustion ([GHSA-rj75-hqrm-r3gf](https://github.com/advisories/GHSA-rj75-hqrm-r3gf)), propagated through Tailwind 3 and Next's ESLint plugin.
- Expected: No known dependency advisories.
- Actual: Development audit retains Tailwind 3 / ESLint plugin chains; see also `I-007` for newly published production advisories.
- Cause: Confirmed installed versions. npm's suggested fixes include major Tailwind changes and a mismatched ESLint downgrade.
- Workaround: Build trusted source locally; preserve verified framework/runtime versions. Avoid blind `audit fix --force`.
- Next action: Recheck patched packages during Phase 7 and verify any build-tool migration with UI/build checks.

## Resolved issues

### I-006: `<DndContext>` hydration mismatch on Kanban pipeline board

- Status: resolved locally on 2027-01-01.
- Impact: Low/medium; SSR and client generated different `aria-describedby` values (`DndDescribedBy-0`/`1` vs `DndDescribedBy-2`), triggering a React hydration error console message and dev error badge on `/jobs/[id]/pipeline`.
- Evidence: First Phase 4 Playwright mobile/theme run captured the hydration mismatch console error and red `"1 Issue"` dev overlay badge.
- Resolution: Added deterministic `id={\`pipeline-dnd-${job.id}\`}` to `<DndContext>` in `features/pipeline/components/pipeline-board.tsx`. Rebuilt and re-ran full 24-test E2E suite: zero console/page/hydration errors and clean desktop/mobile screenshots.
- Next action: Keep explicit deterministic IDs on future `@dnd-kit` contexts.

### I-005: Phase 3 navigation, React keys and browser icon

- Status: resolved locally on 2026-10-13.
- Impact: Medium for form navigation; low for duplicate-key warnings and missing browser icon.
- Evidence: First candidate E2E saved with HTTP 201 but stayed on the form; the focused create/edit/archive flow passed after removing the immediate refresh after navigation. Mobile console checks then reproduced two duplicate-key warnings because filter and table siblings both used the serialized query as their key. Production console checks identified `/favicon.ico` returning 404.
- Expected: Successful saves open the saved profile, list components have distinct keys, and the browser loads an app icon without an error.
- Resolution: Navigate once after saving/duplicating; refresh only actions that stay on the current page. Prefix filter/table keys separately. Add the AptTraC SVG icon using Next.js icon metadata. Final 17-flow browser suite and final production smoke pass, including mobile console assertions and no runtime errors.
- Cause: Duplicate-key and missing-icon causes are confirmed. The overlapping navigation/refresh was the suspected race; the focused workflow passed after its removal.
- Next action: Preserve mobile console checks and one navigation/refresh path per action.

### I-001: Next.js 14 support and critical advisories

- Status: resolved on 2026-10-09
- Impact: Critical dependency advisories in originally requested Next.js 14.2.35, including a Windows-server advisory; 14 is outside LTS support.
- Evidence: Next support policy and actual installed npm audit during Phase 2.
- Resolution: User explicitly approved patched Next.js 15 (D-006). Installed 15.5.27 and matching ESLint configuration; production audit returned zero findings and a production build passed.
- Next action: Keep dependencies pinned and re-audit at later checkpoints.

### I-003: SQLite first-run migration startup on Windows

- Status: resolved on 2026-10-09
- Impact: Medium; an absent SQLite file caused Prisma's engine to return a blank `Schema engine error` on initial migration.
- Evidence: First isolated E2E bootstrap failed with the file absent; deploy/seed succeeded after precreating the empty file.
- Resolution: Environment setup and E2E bootstrap precreate only a missing target SQLite file. Existing databases are preserved.
- Cause: Windows/engine startup behavior; exact native-engine cause remains unconfirmed.
- Next action: Preserve bootstrap behavior and verify fresh setup if the Prisma engine changes.

### I-004: Sidebar controls on short screens

- Status: resolved on 2026-10-09
- Impact: Medium; fixed-height desktop sidebar placed the collapse button outside a 720px viewport. Next's development indicator also covered the collapsed control.
- Evidence: Browser traces showed overflow and pointer interception.
- Resolution: Navigation now scrolls inside the sidebar, footer controls remain fixed within it, and the development indicator is disabled. Desktop collapse/expand/theme/logout E2E passed after these changes.
- Next action: Preserve the scrollable layout as navigation grows in later phases.

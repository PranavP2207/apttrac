# Decisions: AptTraC

Last updated: 2027-01-01

## Active decisions

### D-001: Requested stack and phased delivery

- Date: 2026-10-09
- Status: superseded (framework major only; see D-006). Other stack choices and phase gating remain accepted.
- Source: Explicit user direction.
- Decision: Next.js 14 App Router, TypeScript, Tailwind/shadcn/ui, Prisma/SQLite, NextAuth credentials, Zod/React Hook Form, dnd-kit, Recharts. Deliver one of seven phases per user continuation.
- Reason: Match the user's requested local setup and copy-paste-ready project.
- Alternatives: A newer Next.js major or a hosted Site starter would change the requested stack and delivery.
- Consequences: Verify and pin compatible packages in Phase 2. Next.js currently lists 14.x as unsupported; record this actual constraint (I-001), without silently upgrading.

### D-002: One company, separate candidates and applications

- Date: 2026-10-09
- Status: accepted
- Source: Agent design choice within delegated architecture scope.
- Decision: One company per installation. A normalized email identifies a candidate; each candidate can have one application per job. Store pipeline placement, source attribution, match result, and application resume per application.
- Reason: Prevent duplicated profiles and allow the same person to apply for different roles.
- Alternatives: A candidate tied to exactly one job would lose cross-job history; multi-tenant SaaS adds requirements absent from the brief.
- Consequences: Company profile uses a singleton settings row. All mutation services must normalize email and handle duplicate application conflicts safely.

### D-003: Server-side feature services and authorization

- Date: 2026-10-09
- Status: accepted
- Source: Agent design choice within delegated architecture scope; JWT sessions are required by the NextAuth v4 Credentials provider.
- Decision: Thin Server Components/Server Actions/Route Handlers call feature services, using shared Zod validation and centralized current-user authorization. Prisma stores users and password hashes directly; NextAuth v4 uses JWT sessions.
- Reason: Keep business rules readable and enforce permission checks at data boundaries.
- Alternatives: UI-only authorization does not protect data. OAuth/session adapter tables are unnecessary for credentials-only JWT authentication.
- Consequences: Recheck active status, session version, and current role from the database. Scope Hiring Managers to job membership and assigned interviews. Route Handlers use Node.js for Prisma, files, and parsers.

### D-004: Portable schema, explainable scores, and immutable history

- Date: 2026-10-09
- Status: accepted
- Source: Agent design choice within delegated architecture scope.
- Decision: Prisma 6.x >= 6.2 with SQLite-compatible enums/JSON, scalar IDs, integer money amounts, and no provider-specific native types or scalar arrays. Use per-job stages with a composite application-to-stage relation, stage transition snapshots, structured match evidence, and archived/disabled records.
- Reason: Enforce same-job pipeline placement, preserve reporting evidence, and allow a PostgreSQL migration with the same logical models.
- Alternatives: Current stage alone cannot measure past conversion/time-in-stage. Text embeddings or external AI scoring would add services and reduce explainability.
- Consequences: Services enforce rating ranges, stage semantics, JSON shapes, file ownership, interview constraints, and score freshness. Switching providers needs new PostgreSQL migrations and data transfer, not reuse of SQLite SQL migrations.

### D-005: Reversible hiring actions and local integration adapters

- Date: 2026-10-09
- Status: accepted
- Source: Agent design choice within delegated architecture scope.
- Decision: Archive jobs/candidates, disable users, and retire stages instead of deleting hiring history. Keep uploaded files private behind authorized download routes. Use filesystem storage and simulated email adapters initially.
- Reason: Meet local setup and audit requirements while leaving clear storage/email seams.
- Alternatives: Public upload folders expose private resumes; immediate hard deletion loses audit evidence; real SMTP is outside the requested requirement.
- Consequences: Store generated file keys, metadata, and parse results. Application resumes preserve job-specific documents. Email logs retain rendered content and explicit simulated status. Interview reminders use scheduled database notifications displayed when due.

## Decision history

### D-014: Phase 7 editable settings invariants, admin session revocation, and interactive notifications

- Date: 2027-01-01
- Status: accepted
- Source: Implementation choices within the authorized Phase 7 settings, user management, and notification workflows, following D-003 through D-005.
- Decision: Gate company/default-pipeline/users settings strictly to `ADMIN` while sharing tags and email-templates management with `RECRUITER`. Enforce optimistic revision checks (`expectedUpdatedAt`) on company, tag, and user edits. Protect core `APPLIED`/`HIRED`/`REJECTED` default pipeline templates from removal or kind changes using temp unique names during swaps/reorders. Protect the last active `ADMIN` inside a transaction (`400`) and increment `sessionVersion` on any role, active status, or password change to revoke active JWT sessions immediately. Share `dueNotificationWhere` between SSR layout and `/api/notifications`, restricting mark-read mutations strictly to the notification owner (`404` otherwise).
- Reason: Prevent accidental lockout or pipeline corruption, ensure immediate revocation when access changes, and keep notification counts consistent across SSR and interactive refreshes.
- Alternatives: Soft-locking only in the UI would leave API gaps; omitting `sessionVersion` bumps would leave revoked users signed in until JWT expiration.
- Consequences: All 7 planned delivery phases are complete without modifying the Prisma schema or adding new dependencies.

### D-013: Phase 6 public careers privacy invariants, dashboard metrics, and historical report definitions

- Date: 2027-01-01
- Status: accepted
- Source: Implementation choices within the authorized Phase 6 public careers, dashboard, and reporting workflows, following D-002 through D-005.
- Decision: Expose only public branding fields and `status: "OPEN", archivedAt: null` jobs on `/careers` (returning `404` otherwise) with an in-memory per-IP rate limit (20 submissions / 10 min) on `POST /api/public/applications`. Preserve existing candidate profiles on email match (never overwrite `name`, `phone`, `linkedinUrl`, `summary`, `rating`, `source`, or `candidate.resumeId`), link repeat-job resumes strictly to `application.resumeId`, return `409` on duplicate job applications, and return only `{ submitted, jobTitle, companyName, referenceId }` to unauthenticated submitters. Separate current pipeline occupancy on `/dashboard` from historical `ApplicationStageHistory` conversion/velocity reports on `/reports`, surfacing skipped-stage jumps explicitly. Compute `interviewsThisWeek` in the company's IANA timezone (Monday–Sunday) and gate Recharts components on client mount to prevent SSR `width(-1)`/hydration warnings.
- Reason: Protect applicant/candidate privacy on public endpoints, avoid misleading conversion rates when stages are skipped, and deliver consistent timezone-aware analytics with zero hydration warnings.
- Alternatives: Overwriting existing candidate fields from unauthenticated forms would enable unauthorized profile tampering; showing only current-stage occupancy as conversion would distort historical hiring funnels.
- Consequences: All 4 CSV report exports reuse `lib/csv.ts` with UTF-8 BOM, formula neutralization, `nosniff`, and `private, no-store`, inheriting `applicationScope(user)` and `jobScope(user)`.

### D-012: Phase 5 interview scheduling, strict scorecard ownership, scoped notes, and simulated email transport

- Date: 2027-01-01
- Status: accepted
- Source: Implementation choices within the authorized Phase 5 collaboration workflows, following D-003 through D-005.
- Decision: Convert interview local datetimes with `fromZonedTime` plus a round-trip check to reject invalid IANA timezones and DST spring-forward gap times, and enforce interviewer overlap inside a transaction (`409`). Restrict scorecard creation/editing strictly to `interview.interviewerId === user.id` (`403` even for Admins). Exclude `INTERVIEW_REMINDER` notifications for `CANCELLED`/`COMPLETED` interviews and future `deliverAt` times from the topbar query. Require `applicationId` on Hiring Manager notes and validate that every `@mentioned` user can access that note before storing mentions/notifications. Validate note attachments (magic bytes + strict UTF-8 plain text rejecting HTML/SVG/EXE) outside DB transactions using the same private local storage adapter. Keep email sending behind `EmailTransport` (`SimulatedEmailTransport`, `provider: "simulation"`, idempotency key support) with safe `replaceAll` template rendering.
- Reason: Prevent double-bookings and timezone bugs, enforce unbiased interviewer-owned evaluations, prevent cross-job information leaks via notes/mentions/attachments, and preserve an easy future swap from simulation to real SMTP/API email.
- Alternatives: Allowing Admins to overwrite another interviewer's scorecard undermines audit integrity; sending real email is outside the local workspace brief.
- Consequences: Extend `mutation(...)` with an optional 4th `roles` parameter (defaulting to `["ADMIN", "RECRUITER"]`) for Hiring Manager interview/scorecard routes. Email templates live at `/settings/email-templates` (Admin/Recruiter) while `/settings` stays Admin-only.

### D-011: Phase 4 pipeline concurrency, private resume storage, and explainable keyword matching

- Date: 2027-01-01
- Status: accepted
- Source: Implementation choices within the authorized Phase 4 pipeline and resume workflows, following D-003 through D-005.
- Decision: Use optimistic concurrency on both application stage moves (`expectedVersion`, returning `409` on mismatch) and pipeline customization (`expectedPipelineVersion`). Same-stage reorders increment `version` without writing fake stage-change history rows. Store uploaded PDF/DOCX resumes outside `public/` under `UPLOAD_DIR` (`storage/uploads`, isolated `storage/e2e-uploads` for E2E) using atomic `.tmp` writes and traversal-safe keys, validate magic bytes and DOCX `word/document.xml`, and parse with `unpdf@3.1.1`, `mammoth@1.13.1`, and `jszip@3.10.2` outside database transactions. Serve downloads strictly as scoped attachments with `nosniff` and `private, no-store`. Keep keyword matching deterministic and symbol-safe (`C++`, `C#`, `.NET`, `Node.js`, `Next.js`), returning `matchScore: null` (never `0%`) when text cannot be extracted or keywords are empty.
- Reason: Protect board consistency under concurrent edits, keep candidate resumes private and safe from spoofing or XSS, avoid misleading zero scores on scanned PDFs, and preserve explainability without external AI services.
- Alternatives: Overwriting stage moves without version checks risks losing history; storing files in `public/` exposes private data; failing uploads on image-only PDFs would discard recoverable originals.
- Consequences: Always pass a deterministic `id` to `<DndContext>` for clean SSR hydration. Patched `next` and `eslint-config-next` from `15.5.27` to `15.5.31` (plus `semver` `7.8.5` → `7.8.6` / `6.3.1` → `6.3.2`) on 2027-01-01 to eliminate all critical and moderate production advisories while holding `zod` v3 and `prisma` v6 intact (I-007).

### D-010: Repository organization and documentation

- Date: 2026-10-13
- Status: accepted
- Source: Implementation choice within the user's repository cleanup request.
- Decision: Keep runtime feature folders and framework configuration in place. Group browser acceptance tests under `tests/e2e/`, verification helpers under `scripts/verification/`, and phase evidence under `docs/verification/`. Use a concise product README linked to setup, architecture and contribution guidance.
- Reason: Make the repository easier to browse without changing the app or its setup commands.
- Alternatives: Moving all source into `src/` would add alias and configuration churn without improving the existing feature structure. Removing project context would discard required handoff information.
- Consequences: Update configuration and documentation references together. Keep the four canonical context files at the root, generated artifacts ignored, and the delivery phase gate intact. Remove only source proven unused.

### D-009: Phase 3 write and list contracts

- Date: 2026-10-13
- Status: accepted
- Source: Implementation choices within the authorized jobs/candidates phase, following D-003 through D-005.
- Decision: Shared Zod schemas and thin JSON Route Handlers call transactional feature services. Cookie-authenticated writes require the exact configured NEXTAUTH_URL origin. Job/profile edits and lifecycle actions compare the supplied updatedAt revision; bulk tagging advances that revision too.
- Reason: Keep business rules readable, reject cross-site writes, and prevent silent overwrites. Manager reads scope each related application, note, email and scorecard independently, including CSV exports.
- Alternatives: Browser-only validation or unversioned writes would not protect data integrity. Global candidate visibility alone would expose unrelated application history.
- Consequences: Use the configured app URL in the browser. Refresh after a stale-edit conflict. Lists show ten records per page with URL filters; selection stays on the current page, up to 100 IDs per API action. Dates filter candidate creation using inclusive UTC days. CSV exports neutralize formula prefixes and fail above 10,000 rows so recruiters can narrow their filters. Phase 3 bulk tagging/export are implemented; stage moves/rejection remain Phase 4.

### D-008: Official GitHub CLI for delivery

- Date: 2026-10-09
- Status: accepted
- Source: Explicit user request to install GitHub CLI for repository creation and Git pushes.
- Decision: Install official GitHub CLI 2.102.0 via Windows WinGet/MSI and use its authenticated HTTPS workflow under PranavP2207.
- Reason: The connector could not create repositories, and browser creation required a separate sign-in. The user preferred CLI-based delivery.
- Alternatives: Browser creation plus connector uploads; replaced by the requested CLI workflow.
- Consequences: Private repository is PranavP2207/apttrac; local main tracks origin/main. Exclude credentials, local databases, uploads and generated artifacts from every push. CLI authentication is machine-local and is never stored in the repository.

### D-007: AptTraC branding and private GitHub delivery

- Date: 2026-10-09
- Status: accepted
- Source: Explicit user replies selecting AptTraC and a private GitHub repository.
- Decision: Rename the original HireFlow app to AptTraC and publish its current Phase 2 source to a private repository under the connected GitHub account.
- Reason: The user requested a distinctive project name and source backup. Talentra was initially selected, then replaced by AptTraC after finding existing recruitment brands using Talentra.
- Alternatives: Keep HireFlow or Talentra; user selected AptTraC instead. Preliminary search found no clear hiring-product match for AptTraC; global name exclusivity has not been established.
- Consequences: Update UI/metadata/package/docs/demo defaults and tests. Preserve existing local database accounts and environment values. Exclude credentials, databases, uploads and generated artifacts from Git. Keep phased delivery intact.

D-001's Next.js 14 choice was superseded by D-006 with explicit user approval; the original decision is retained above.

### D-006: Patched Next.js 15

- Date: 2026-10-09
- Status: accepted
- Source: Explicit user reply: "Use a patched Next.js 15 release (Recommended)".
- Decision: Pin Next.js and eslint-config-next 15.5.27, verified from the npm registry (patched to `15.5.31` on 2027-01-01 to resolve critical/high/moderate Next.js advisories; see D-011 and I-007). Retain App Router, TypeScript, React 18 and NextAuth v4, whose declared peers include Next.js 15 and React 18.
- Reason: The latest 14.2.35 audit reports critical Windows/server vulnerabilities. The user approved changing the framework major.
- Alternatives: Keeping 14 for local-only work was offered; the user selected patched 15.
- Consequences: Use Next.js 15 config and asynchronous request APIs. Re-audit after installation and verify authentication/build in the actual environment. Update the original plan to distinguish this approved change from the initial request.
- Supersedes: D-001's framework-major constraint.

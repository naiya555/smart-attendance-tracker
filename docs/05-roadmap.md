# Development roadmap, Phases 1–15

Each phase ends with a check. I do not start a phase until the previous one passes. Checkpoints that need your input are marked **gate**.

## Phase 0 — Foundations (part of Phase 1, listed for clarity)
Repo init, `.gitignore`, `.env.example`, TypeScript strict, ESLint, Prettier, Vitest, path aliases. Commit per phase.

## Phase 1 — UI, routing, design system
- Vite + React + TS + Tailwind. Tokens: colour scale, spacing, radii, focus ring. Light theme first (dark mode not requested).
- Responsive shell: bottom tabs on phone/APK, sidebar ≥ 768 px. Safe-area insets for Android.
- UI primitives: Button, Input, Select, TimeInput, DatePicker, Dialog, Sheet, Table, Badge, Progress, ChartCard, EmptyState, Skeleton, Toast.
- All 15 routes exist with real layout and an honest empty state ("No subjects yet"). No fake numbers anywhere.
- **Exit check:** `npm run build` passes, `npx tsc --noEmit` clean, every route renders at 360 px and 1280 px (I will view them).

## Phase 2 — Supabase and authentication (gate)
- **You provide `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.** I create the project config and migrations only after that.
- Migrations 0001–0003: extensions, helpers, profiles, user_settings, auth trigger, RLS.
- Auth: signup, login, logout, password reset, session persistence, `onAuthStateChange`, route guard, profile bootstrap check.
- **Exit check:** sign up works on the web build; profile row and settings row are created; protected route redirects.

## Phase 3 — Profile, semesters, class groups
- Profile form with validation (name, roll, college, department, division, active semester).
- Semesters: create, edit, activate; only one active semester at a time (client rule + trigger).
- Class groups: create (invite code), join by code, member list, leave, owner role management, invite code rotation.
- **Exit check:** RLS test 6, 8 and 12 pass.

## Phase 4 — Subjects
- CRUD, colour picker, faculty, per-subject target override, archive/restore.
- Duplicate code per semester blocked with a clear message.
- **Exit check:** unique constraint error is shown as "A subject with this code already exists".

## Phase 5 — Manual timetable + upload/OCR (gate) — built, waiting on your check
- Manual slot form and weekly grid. Multiple lectures per day, multiple slots for one subject, sequence numbers, overlap rejection.
- Upload: PDF (text first, canvas + OCR fallback), image, screenshot. Progress, page limit (10), sequential workers, worker cleanup in `finally`.
- Editable verification table: subject match to existing subjects or new one, day, start, end, room, confidence. Add/delete rows. **Save is disabled until every row is valid and the user presses Confirm.**
- Upload provenance saved to `timetable_uploads`; file to private Storage.
- **Exit check:** a real timetable PDF of mine and a phone screenshot both parse into editable rows; nothing is written to `timetables` before confirmation.

What exists now:
- `src/features/timetable/` — slot CRUD, overlap check before the request, weekly grid grouped by day.
- `src/features/timetableUpload/` — `parse.ts` (text to draft rows, several times on one line), `layout.ts` (grid timetables from word positions: days across the top, times down the side, and the transposed layout), `review.ts` (row rules), `readFile.ts` (PDF text + positions + canvas render), `ocr.ts` (one Tesseract worker, word boxes, sequential pages, terminated in `finally`), `api.ts` (private Storage upload, provenance row, discard cleanup, confirmation insert).
- `/timetable/upload` shows a collapsible **View extracted raw text** panel, keeps a review table with **Add row manually** even when 0 rows were read, and **Discard** removes the stored file and marks the `timetable_uploads` row `discarded`.
- No new migration. The overlap rule is the `ex_timetables_no_overlap` constraint from `0002`, and the bucket plus its policies are from `0003`.
- Bundle: `pdf` 444.21 kB and the Tesseract wrapper 17.25 kB are separate chunks, loaded only on `/timetable/upload`. PDF text reading needs no worker download from a CDN; OCR does (see `07-dependencies.md`).
- Not yet verified: a real PDF and a real screenshot in a browser. The line parser, the grid parser and the review rules have unit tests, including synthetic grid fixtures, but the file path needs a real file and a browser, which I could not run here.

## Phase 6 — Daily attendance — built, waiting on your check
- Daily list from `ensure_lectures`, plus extra lectures and a pending badge.
- One-tap statuses (all seven), bulk "all present / all absent / all cancelled", undo back to pending.
- Edit past dates, remarks, duplicate prevention, audit timeline per lecture.
- No auto-marking, no default status.
- **Exit check:** marking 3 lectures then editing one produces exactly one row per lecture and 4 audit rows.

What exists now:
- `src/features/attendance/` — `api.ts` (ensure the day, read lectures with their marks, upsert one mark per lecture, bulk mark, clear a mark, add/delete an extra lecture, read the audit trail), `validation.ts` (the seven statuses, day totals, date helpers, extra-lecture rule), `types.ts`, `pages/AttendancePage.tsx`.
- `/attendance` and `/attendance/:date`: date picker, previous/next day, summary (attended, pending, percentage), one-tap chips for every status, remark field, per-lecture history dialog, Undo, bulk marking, extra lecture dialog.
- Pending lectures stay visible and count as (not attended) in the percentage until they are marked; the screen never writes a status on its own.
- Duplicate prevention is `uq_attendance_user_lecture` plus `upsert(onConflict: 'user_id,lecture_id')`; the audit rows come from the existing `trg_attendance_audit` trigger, so the client cannot forge them.
- No new migration. `ensure_lectures`, `lectures`, `attendance` and `attendance_audit_logs` all come from `0002`.
- Not yet verified: the exit check with real rows. The day totals, pending rule and date helpers have unit tests, but marking through the browser needs your signed-in account, which I could not do here.

## Phase 7 — Holidays and events
- Full-day and range holidays; full-day and partial-day events with start/end.
- Lecture cancellation and "conducted during event" override.
- Restore baseline: remove override/event, lectures return to normal, attendance rows unchanged.
- **Exit check:** calculation tests 8–12 and 28 pass against real data from the UI.

## Phase 8 — Class timetable sync
- Publish personal slots as class template (owner/editor only).
- Member view of shared timetable, holidays, events; import into personal schedule with subject matching by code, no duplicates on re-import.
- **Exit check:** two accounts, one group; B imports A's slots; B's edits do not touch A's rows; neither can read the other's attendance.

## Phase 9 — Calculation engine
- Implement `lib/calc` exactly as in `04-calculation-engine.md`, with all 30 tests. The UI consumes it in Phase 9 onward; earlier screens used a temporary local helper, which is replaced here.
- **Exit check:** `npm run test -- calc` green, including the semester-sum test and the 80 % boundary test.

## Phase 10 — 15-day and monthly reviews
- Bucket builders, period list, saved snapshots, previous-period comparison, subject breakdown, charts.
- **Exit check:** tests 21–26; snapshots survive reload.

## Phase 11 — Semester review and end-term report
- Semester overview, working days, monthly and 15-day history, progress chart.
- End-term report card, PDF (jsPDF + autotable) and XLSX (SheetJS) export, both generated from the same object.
- **Exit check:** exported PDF and XLSX totals equal the on-screen totals; open both files to confirm.

## Phase 12 — Notifications and analytics
- Rule evaluation with thresholds from settings, dedupe keys, read/unread, filters.
- Dashboard charts: trend, subject comparison, 15-day progress.
- **Exit check:** lowering the target in Settings changes the alert set without duplicates on reload.

## Phase 13 — PWA
- Manifest, icons, install prompt, `vite-plugin-pwa` precache, offline shell, offline queue with replay and conflict banner, update prompt on new version.
- **Exit check:** Lighthouse installability pass; mark attendance offline, reload offline, go online, row appears once.

## Phase 14 — Capacitor Android
- `@capacitor/core`, `@capacitor/android`, plugins (network, local notifications, app, status bar, keyboard).
- `capacitor.config.ts` with `webDir: dist`, `androidScheme: https`, no remote URL.
- Android: internet permission, notification permission (API 33+), back-button handling, safe areas.
- **Exit check:** `npx cap sync android` clean; `gradlew assembleDebug` produces an APK, installed on an emulator or device; data written in the APK appears on the web.

## Phase 15 — Tests, security audit, deployment
- Full Vitest suite (engine, services with mocked Supabase client, export builders).
- pgTAP RLS suite (14 tests in `03-security-rls.md`).
- Grep check for service-role leakage in the built bundle.
- Hosting config for PWA; APK build instructions; README with setup, env vars, migration order, and how to run tests.
- **Exit check:** all tests green, `npm run build` green, `npx cap sync` green, APK builds, and I report exactly what I could and could not verify.

## Done: bundle size

The Phase 2 build was 771 kB of JavaScript, above Vite's 500 kB warning. Steps 1 and the vendor split are done; the parsers follow their own phase.

| Step | Largest JS chunk | Gzip |
| --- | --- | --- |
| Before | 771.20 kB (one file) | 226.24 kB |
| Route-level `React.lazy` (`src/app/screens.tsx`) | 607.28 kB + a 9.9 kB `SubjectsPage` chunk per screen | 178.82 kB |
| Vendor groups in `vite.config.ts` | 310.25 kB (`react-vendor`) | 97.96 kB |

Final chunks: `react-vendor` 310 kB, `supabase-vendor` 219 kB, `zod-vendor` 79 kB, app shell 77 kB, then one chunk per screen (0.5–14 kB). No chunk is near the 500 kB warning.

Still open, in their phases:

1. `recharts` stays in a dynamic import inside `ChartCard` when the first chart is built (Phase 10). Today nothing imports it, so it is not in the bundle at all.
2. `pdfjs-dist` and `tesseract.js` arrived in Phase 5 as dynamic imports: `pdf` 444.21 kB and a 17.25 kB wrapper, both outside the first load. `xlsx` follows in Phase 11.

## Order notes

- Phase 9 is scheduled after attendance exists because the engine needs real rows to be meaningful, but the pure module and its tests can be written earlier if you want them sooner. The UI will not display placeholder numbers in the meantime; it shows an empty state.
- Phases 13–14 come last, so the PWA and APK are built on a finished app rather than being patched twice.
- Estimated effort: Phases 1–5 are the bulk (UI + OCR), 6–8 are dense logic, 9–12 are math and reports, 13–15 are packaging and hardening.

## Working rules I will follow

- One phase per batch of work, with a build/test check at the end.
- No fabricated attendance rows in code, migrations, tests fixtures used as production data, or screenshots.
- Test fixtures are builders (`makeLecture({...})`) inside tests only, never imported by app code.
- I ask before: pushing to a remote, deploying, applying migrations to your live project, storing signing keys.

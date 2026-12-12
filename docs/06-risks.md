# Risks, gaps and open decisions

## 1. Technical risks

| # | Risk | Impact | Mitigation |
| --- | --- | --- | --- |
| R1 | OCR quality on a photographed timetable is poor | Wrong slots saved | Mandatory editable preview, confidence shown per row, save blocked until confirmed. PDF text extraction is tried first; OCR is the fallback. |
| R2 | Tesseract WASM is large (~2–4 MB per language) and its worker can leak memory | Slow first use, tab crash on phones | Dynamic import only on the upload screen, `eng` only, sequential pages, max 10 pages, `worker.terminate()` in `finally`, progress UI. |
| R3 | Bundle size grows with pdfjs + tesseract + xlsx + jspdf | Slow PWA start | Every heavy library is a route-level dynamic import. Main bundle target < 250 kB gzip; checked at Phase 13. |
| R4 | Offline writes can conflict with another device | Surprising overwrite | Last write wins per `(user_id, lecture_id)`, `baseUpdatedAt` compared, conflict banner shown, full audit trail keeps both statuses. |
| R5 | Android WebView + service worker double caching | Stale app inside APK | Service worker is registered on web only, skipped when `Capacitor.isNativePlatform()`. |
| R6 | Dates and timezones: storing `DATE` but computing "today" on a phone set to another timezone | Wrong day's list | All lecture dates are `DATE` strings from the user's local calendar; helpers never use UTC for "today". A test covers a UTC+5:30 device at 23:30. |
| R7 | Overlap exclusion constraint can reject a legitimate slot edit | Confusing error | Pre-validate in the UI with the same rule and show "This overlaps your 10:00–11:00 lecture". |
| R8 | `ensure_lectures` race when two devices open the same date | Duplicate errors | Inserts use `ON CONFLICT DO NOTHING` against the partial unique index; the RPC is idempotent. |
| R9 | Historical reports drift after a retroactive edit | Trust in past reports | Snapshots are stored, shown with their generated date, and a "recalculated" badge appears when live data differs. |
| R10 | RLS policy recursion or a missing index on a policy column | Slow queries or 500s | `SECURITY DEFINER` helpers, indexes on every policy column, pgTAP tests in Phase 15. |
| R11 | Class invite code can be guessed | Unwanted members | 8 chars from a 32-symbol alphabet (~1.1e12), unique, owner can rotate, no attendance exposure even if joined. |
| R12 | RLS tests need Docker for `supabase start` | Cannot run locally | If Docker is absent, run the API-level privacy tests against a **separate** test Supabase project with two users, and keep pgTAP SQL as the canonical suite. |
| R13 | Gradle/Android build needs SDK licences and network | APK build fails | SDK and JDK 17 are present. I will accept licences only with your approval and report any download. |
| R14 | Signing keys | Cannot ship release APK | I build debug APKs and leave release signing to you. No keystore is created or stored by me. |
| R15 | Auth email confirmation may be on by default | Signup seems "broken" | Detect unconfirmed session, show "check your email", and document the Supabase setting for local testing. |
| R16 | Pdf.js worker version mismatch | PDF parsing fails silently | Pin `pdfjs-dist` and load the worker from the same package version with `?url`; test in Phase 5. |

## 2. Missing or ambiguous requirements in the spec

1. **No settings table** for configurable thresholds — added `user_settings`.
2. **`extra_lecture` is both a status and a flag.** Two sources of truth can disagree. My rule: `lectures.is_extra` is authoritative; status is `present`/`absent`. Decision D1.
3. **No representation for "pending".** Decision: a missing attendance row is pending. The UI offers "Clear status" which deletes the row (audited).
4. **`attendance_audit_logs` had client INSERT rights**, which lets users forge history. Changed to trigger-only.
5. **Joining by invite code was impossible under the written policies.** Added RPCs.
6. **`editor` role existed with no policy.** Added `can_edit_class()`.
7. **No rule for what happens to old lectures when the timetable changes.** Decision: lectures are never regenerated or deleted; they keep a subject snapshot. A timetable edit affects future dates only.
8. **Overlap was not prevented.** Two slots at the same time would double-count attendance. Added exclusion constraint.
9. **Subject deletion vs history.** Subjects are archived, not hard-deleted, when they have lectures.
10. **"Working days" undefined.** Defined as dates with at least one conducted lecture, and labelled as such in the UI.
11. **Semester length.** The spec says 6 months, but `semesters` allows any range. I use the user's dates and show the number of 15-day buckets actually produced. No assumption of exactly 12 buckets.
12. **Notification delivery.** In-app only, plus local notifications on Android for reminders. No push server, so no background delivery on iOS/web when the app is closed. Documented, not silently promised.
13. **Partial-day event semantics** are time-window based, not "slot list" based. A lecture is affected when its start time falls inside the event window. Stated in the UI tooltip.
14. **Export content** for the PDF was not specified beyond fields. I follow screen 13's list; columns are fixed and tested.
15. **No avatar, no admin, no teacher accounts, no multi-college tenancy.** Out of scope as written.

## 3. Decisions I need from you (also in `00-plan-index.md`)

- D1 extra lecture status — recommend: flag + `present`/`absent`.
- D2 pending — recommend: no row means pending.
- D3/D4 join RPC and editor rights — recommend: as designed.
- D5 offline conflicts — recommend: last write wins + audit + notice.
- D6 settings table — recommend: add it.
- D7 privacy — recommend: strict owner-only attendance.

Also needed before Phase 2: the Supabase project URL and anon key, and whether to apply migrations via the SQL editor or the Supabase CLI.

## 4. What I cannot verify in this planning step

- The SQL is a design draft and has **not been executed**. The generated `slot_range` column and the exclusion constraint are the parts most likely to need a small adjustment on first apply, and I will verify them before Phase 2 is called done.
- OCR accuracy depends on real timetables; Phase 5 will use your file.
- APK behaviour on a physical device needs a device or emulator.

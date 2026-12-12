# Notes from your attached blueprint (`at_blueprint.txt`)

The blueprint is a full SRS plus schema plus 15-phase roadmap. I read all of it (41 kB). Below is what I adopt as-is, what I correct, and what it leaves open.

## 1. Adopted as-is

- Single React code base → PWA + Capacitor APK, one Supabase backend.
- The 15 required screens, in the blueprint's order and with its fields.
- The 7 attendance statuses and the `(Present / Conducted) × 100` formula, with `cancelled`, `holiday`, `no_lecture_scheduled` excluded and pending never counted.
- The predictive metrics: lectures needed, safe absences, consecutive recovery, projection.
- The semester rule: `sum(P) / sum(C)`, never an average of monthly percentages.
- The 15-day buckets (1–15, 16–30, 31–45 …), calendar-month reviews, 6-month semester review, end-term report with PDF and `.xlsx`.
- Class group model: invite code, shared timetable/holidays/events, import into a personal schedule, no sharing of attendance.
- RLS on every table, `(SELECT auth.uid())` wrapping, `is_class_member()` as `SECURITY DEFINER`, private Storage bucket with `<user_id>/` paths.
- Offline queue, PWA service worker, Capacitor network/local-notification plugins.
- Zero fabricated attendance data; no service-role key on the client.
- The 15-phase plan; my `05-roadmap.md` keeps the same phase names and adds exit checks.

## 2. Corrected in the design (details in `02-database.md` §4)

| Blueprint | Problem | My design |
| --- | --- | --- |
| Clients may INSERT `attendance_audit_logs` | Audit trail can be forged | Trigger-only writes; SELECT policy only |
| Audit has no DELETE action | "Unmark" leaves no trace | `action` column with `insert/update/delete` |
| `classes_select_member_or_creator` only | A student cannot resolve an invite code before joining | `join_class_by_code()` RPC |
| `class_members_insert_self` | A user can insert themself with role `owner` | Role forced to `member` inside the RPC |
| `editor` role | No policy uses it | `can_edit_class()` for shared rows |
| No overlap rule | Two slots at the same time double-count | GiST exclusion constraint + UI validation |
| `timetables.semester_id` nullable | Slots outside a semester break reports | NOT NULL |
| No settings table | Screen 15 has nowhere to save thresholds | `user_settings` |
| `extra_lecture` as status | Conflicts with `lectures.is_extra` | Flag is authoritative, status `present/absent` |
| No pending representation | "Unmarked" must not be Present/Absent | No row = pending |
| No archive on subjects | Deleting a subject destroys report history | `archived_at` |
| No lecture generation rule | Timetable edits could rewrite history | Idempotent `ensure_lectures()`, never touches existing rows |
| No STORAGE policies shown | Private bucket mentioned but not enforced | Path-scoped policies + 10 MB / MIME limits |
| No notification dedupe | One reminder repeated on every render | `dedupe_key` unique per user |
| `attendance` FK to `lectures(id)` only | Theoretically permits a cross-user lecture id | Composite FK `(lecture_id, user_id)` |

## 3. Ambiguities I resolved (confirm if you disagree)

1. **Partial-day event overlap rule.** A lecture is affected when its **start time** is inside the event window. A lecture that starts before and ends inside the window is unaffected. Simple, predictable, and easy to show in the UI.
2. **"Conducted during event".** Stored per lecture, and requires an explicit `present` or `absent` row, otherwise the lecture stays excluded.
3. **Cancel a single lecture.** `is_cancelled_override` on the lecture plus a `cancelled` attendance row, so both the schedule and the counts agree.
4. **Restore baseline.** Remove the override/event/holiday; lectures reappear with their attendance untouched. Nothing is regenerated.
5. **15-day buckets** start at the semester `start_date`, not the month start. Bucket 12 exists only if the semester is long enough.
6. **Working days** = dates with at least one conducted lecture, labelled that way.
7. **Saved reviews** are snapshots. Live figures are still recomputed, with a "recalculated" badge if they differ.
8. **Multi-lecture same subject same day** is allowed; sequence numbers order them, and the overlap constraint only blocks identical clock times.

## 4. Blueprint items I keep but scope

- **Notifications**: in-app feed plus local Android reminders. No push server, so no delivery while the app is fully closed on the web. The spec's list of 8 alert categories is fully covered by rule evaluation on open and on data change.
- **OCR**: for PDFs, selectable text is tried first; OCR only when text is missing or the layout is unusable. This is what the blueprint calls "hybrid", and it saves a lot of time on digital PDFs.
- **Testing**: unit + calculation tests, RLS/privacy tests, and one offline-sync test. No broad end-to-end suite across all 15 screens unless you ask for it.

## 5. Nothing in the blueprint was skipped

I checked all 15 screens, 15 tables, the 4 review tiers, the 8 notification categories, the 7 statuses, the 4 predictive metrics, the OCR verification gate, the class sync flow, offline sync, PWA, Capacitor, and the security rule. The only additions are the ones listed above, each because a stated requirement could not work without it.

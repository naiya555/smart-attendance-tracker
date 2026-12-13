# Database design

Full DDL draft: `docs/schema.sql`. This page explains the shape and every place where I changed or added to your blueprint.

## 1. Tables

| # | Table | Owner scope | Purpose |
| --- | --- | --- | --- |
| 1 | `profiles` | `id = auth.uid()` | Student identity: name, roll, college, department, division, active semester, default target |
| 2 | `user_settings` | `user_id` | Thresholds and reminder settings (new — see §4) |
| 3 | `semesters` | `user_id` | Semester start/end, academic year, active flag |
| 4 | `classes` | members read, owner writes | Class group + unique invite code |
| 5 | `class_members` | members read own group | Role: owner / editor / member |
| 6 | `subjects` | `user_id` | Name, code, faculty, colour, optional target override, archive |
| 7 | `timetable_uploads` | `user_id` | PDF/OCR provenance and verification status |
| 8 | `timetables` | `user_id` | Recurring weekly slots; personal or shared class template |
| 9 | `lectures` | `user_id` | Concrete date instances; scheduled or extra |
| 10 | `attendance` | `user_id` | One row per (student, lecture) — private |
| 11 | `attendance_audit_logs` | `user_id` | Insert/update/delete trail — private, trigger-written |
| 12 | `holidays` | `user_id` or class | Full-day and date-range holidays |
| 13 | `events` | `user_id` or class | Full-day or partial-day college events |
| 14 | `review_periods` | `user_id` | 15-day / monthly / semester / end-term windows |
| 15 | `attendance_reports` | `user_id` | Persisted snapshots for history and export |
| 16 | `notifications` | `user_id` | In-app alerts, deduplicated |

All 15 tables from your spec exist. `user_settings` is the 16th and is required by screen 15.

## 2. Key relationships

```
auth.users 1─1 profiles 1─1 user_settings
profiles 1─N semesters 1─N subjects
                       1─N timetables ──0..1 classes
                       1─N lectures ──1 subjects
                                     └─0..1 timetables
profiles 1─N attendance N─1 lectures          (composite FK: same owner)
attendance 1─N attendance_audit_logs
profiles 1─N holidays / events / notifications
classes 1─N class_members N─1 profiles
semesters 1─N review_periods 1─N attendance_reports
```

## 3. Integrity rules enforced in the database

| Rule | How |
| --- | --- |
| One attendance row per student per lecture | `unique (user_id, lecture_id)` |
| Attendance cannot point at another student's lecture | composite FK `(lecture_id, user_id) → lectures(id, user_id)` |
| One generated lecture per timetable slot per date | partial unique index on `(user_id, timetable_id, lecture_date)` |
| Personal timetable slots cannot overlap | GiST exclusion constraint on generated `slot_range` |
| No end before start | `check` on semesters, lectures, timetable slots, partial events |
| Shared rows must belong to a class | `check (not is_shared or class_id is not null)` (same for templates) |
| Shared rows are only written by owner/editor | RLS with `can_edit_class()` |
| Audit rows cannot be forged by a client | no INSERT policy; `SECURITY DEFINER` trigger writes them |
| Profile can only select its own semester | trigger `check_profile_semester_owner` |
| Target always 0 < t ≤ 100 | `check` on profiles, subjects, settings |
| Event times required when partial | `check_event_partial_times` |
| No duplicate notification for the same event | `unique (user_id, dedupe_key)` |

## 4. Differences from your blueprint (and why)

1. **`user_settings` added.** The Settings screen needs configurable thresholds, safe margin and reminder timing. Storing them only on `profiles.target_percentage` cannot express that. `profiles.target_percentage` stays as the fallback default.
2. **`attendance_audit_logs` is trigger-only.** Your draft allowed clients to INSERT audit rows, so a user could forge history. Now only the trigger writes, and it records `insert`, `update` and `delete` (your draft missed delete, which is what "unmark" does).
3. **Deleted attendance keeps its audit row.** `attendance_id` has no FK, so history survives a delete.
4. **`extra_lecture` kept as a status for spec compatibility**, but `lectures.is_extra` is the source of truth for "this is an extra lecture". See decision D1.
5. **`classes` INSERT/join moved to RPCs.** Under RLS a student cannot read a class by invite code before joining. `create_class()` and `join_class_by_code()` are `SECURITY DEFINER`, validate `auth.uid()`, and are the only way in. This also stops users inserting themselves into arbitrary groups.
6. **`can_edit_class()` added.** Your spec has the `editor` role but no policy uses it. Now owner and editor can edit shared timetable/holidays/events; members can only read.
7. **`timetables.semester_id` is NOT NULL** (your draft allowed NULL with cascade). A slot without a semester cannot be counted in a semester report.
8. **Overlap exclusion constraint added.** The requirement "multiple lectures per day, multiple slots for the same subject" is supported, but two slots cannot occupy the same clock time. Without this, attendance would double-count.
9. **`subjects.archived_at` added.** The Subject screen must archive, not delete, subjects that already have lectures.
10. **`timetable_uploads.file_size_bytes` and storage bucket limits** added: 10 MB, four MIME types, private bucket, path `<user_id>/...`.
11. **`ensure_lectures()` RPC added.** Lecture rows for a date are created idempotently and never modify existing rows or attendance. This replaces "regenerate timetable" and protects history.
12. **Notification `dedupe_key`** prevents a reminder from repeating on every render.
13. **`profiles` INSERT policy removed.** Profile rows come from the `auth.users` trigger, so a client cannot create a profile for another id (it could not anyway, but now there is one path).
14. **`lectures.notes` kept; `attendance.remarks` kept**, so a student can record "medical leave" without a status change.
15. **One active semester per student.** Migration `0004` adds a trigger that switches the other semesters off. `activate_semester()` changes the flag and `profiles.current_semester_id` in one call, so the two cannot disagree.
16. **Class-group management runs in RPCs (`0004`).** `rotate_invite_code()`, `set_class_member_role()`, `remove_class_member()` and `leave_class()` check the caller on the server: owner only, and the owner cannot leave or change its own role. `class_member_directory()` gives classmates the name, role and join date of the members in their own group, which is the only profile data a non-owner can read.
17. **The signup trigger has a name fallback (`0005`).** `profiles.full_name` rejects an empty name, but the trigger used to insert `''` when the signup sent no name, so such a signup failed with a 500. It now falls back to the email name part, then to `Student`. A name in the signup metadata still wins.
18. **Subject codes are stored upper case (`0006`).** `unique (user_id, semester_id, code)` compares exactly, so `DS` and `ds` could both exist, and the class timetable would then match two subjects. A `BEFORE INSERT OR UPDATE` trigger trims the name and upper-cases the code and the colour, so the unique key is the only duplicate check needed.

## 5. Indexes

Every FK used by a policy or a list query is indexed: `semesters(user_id)`, `class_members(user_id)`, `class_members(class_id)`, `subjects(user_id, semester_id)`, `timetables(user_id, day_of_week)`, `lectures(user_id, lecture_date)`, `lectures(subject_id, lecture_date)`, `attendance(user_id, lecture_id)`, `audit(user_id, changed_at desc)`, `holidays(user_id, holiday_date, end_date)`, `events(user_id, event_date)`, `reports(user_id, semester_id, report_type)`, `notifications(user_id, is_read, created_at desc)`.

The dashboard reads one semester of `lectures + attendance` in a single joined query per month range. At 6 subjects × 5 lectures × 26 weeks ≈ 780 rows, this is small. No server-side aggregation is needed, and the engine stays testable on the client.

## 6. What is deliberately NOT in the database

- No computed attendance percentage columns on `attendance`. Percentages are derived, so they cannot go stale.
- No stored "current streak" or "safe absences". Same reason.
- No seed rows. Migrations create structure only. `attendance_reports` starts empty and fills from real user actions.

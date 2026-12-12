# Security and Row Level Security

## 1. Privacy boundaries

| Data | Who can read | Who can write |
| --- | --- | --- |
| Profile | Owner only | Owner (no DELETE) |
| Settings | Owner only | Owner |
| Semesters, subjects, personal timetable slots | Owner only | Owner |
| Lectures | Owner only | Owner |
| **Attendance** | **Owner only. No exception.** | Owner only |
| **Attendance audit log** | **Owner only** | Trigger only |
| Reviews and reports | Owner only | Owner |
| Notifications | Owner only | Owner (create by own rules) |
| Class group record | Members | Owner |
| Class members | Members of that class | Owner (roles), self (leave) |
| Shared timetable template | Members of that class | Owner or editor |
| Shared holidays and events | Members of that class | Owner or editor |
| Uploaded timetable file (Storage) | Uploader only | Uploader only |

A class group never exposes attendance. There is no policy anywhere that lets user B read user A's `attendance` or `attendance_audit_logs`. Shared timetable rows are copies with a snapshot of subject name and code, so no join to another student's subjects is needed.

## 2. Policy design

- Every table has RLS enabled and **no** policy for `anon`. All policies are `TO authenticated`.
- `auth.uid()` is always wrapped: `(SELECT auth.uid())`, so Postgres evaluates it once per query.
- Membership checks use `SECURITY DEFINER` helpers (`is_class_member`, `can_edit_class`) with `SET search_path = public`. These bypass RLS internally, which prevents policy recursion on `class_members`.
- Shared rows use two conditions: ownership, or (shared flag **and** class membership). Both must hold, so a `class_id` alone grants nothing.
- Writes on shared rows use `can_edit_class()`. A plain member cannot edit the class timetable, even if the row is in their group.
- `class_members` has no client INSERT policy. Joining is only possible through `join_class_by_code()`, which upserts `auth.uid()` with role `member`. A client cannot join as `owner` or `editor`.
- `attendance_audit_logs` has SELECT only. The trigger runs as definer and records `auth.uid()` as `changed_by`.
- Client keys: only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. `.env` is git-ignored; `.env.example` holds empty names. A test asserts that no file in `src/` matches `service_role|SERVICE_ROLE|SUPABASE_SERVICE`.
- Storage policies check `(storage.foldername(name))[1] = auth.uid()::text`, so a user cannot read or delete another user's upload even with a guessed path. The bucket is private and limited to 10 MB.

## 3. Threat cases and the answer

| Case | Result |
| --- | --- |
| User B sends `GET /rest/v1/attendance?user_id=eq.A` | 0 rows (policy) |
| User B sends `PATCH /rest/v1/attendance?id=eq.<A's row>` | 0 rows updated |
| User B inserts attendance with `user_id = A` | rejected by WITH CHECK |
| User B inserts attendance for a lecture owned by A | rejected by composite FK |
| User B edits A's profile | rejected |
| User B reads A's subjects | 0 rows |
| User B joins a class with a wrong code | RPC raises `INVALID_INVITE_CODE`, no row |
| User B sets own role to `owner` on join | not possible, role is hard-coded `member` |
| Member edits shared timetable | rejected by `can_edit_class()` |
| Member reads another member's attendance | 0 rows |
| User forges an audit entry | no INSERT policy, rejected |
| User deletes attendance | allowed for own rows, audit row is kept |
| User reads another user's uploaded PDF | Storage policy returns 404 |
| Service role key in bundle | impossible; key never exists client-side, and a build check guards it |

## 4. RLS test plan (`supabase/tests/`)

Tests use pgTAP against a local Supabase stack (Docker) plus a two-user Playwright-free Node script against a test project for API-level checks.

1. **Isolation, every table.** For each of the 10 owner-scoped tables: as user A insert a row; as user B attempt select, update, delete. Expect 0 rows / 0 affected.
2. **Composite FK.** As A, create lecture; as B, insert attendance with `user_id = B, lecture_id = A's lecture`. Expect FK error.
3. **Duplicate attendance.** Insert twice for same `(user_id, lecture_id)`. Expect unique violation.
4. **Audit.** Insert, update, delete one attendance row as A. Expect 3 audit rows with correct previous/new status, and `changed_by = A`. As B, expect 0 audit rows.
5. **Audit forgery.** As A, direct INSERT into `attendance_audit_logs`. Expect permission error.
6. **Class join.** A creates class (code returned). B joins with the code. Both read class, shared template, shared holiday, shared event. B cannot update them. C (not a member) reads 0 rows.
7. **Role.** A promotes B to `editor`; B can now update shared holiday; C still cannot.
8. **Leave.** B leaves; B loses read access to shared rows immediately.
9. **Shared flag.** A creates a timetable slot with `class_id` but `is_shared_template = false`. B sees 0 rows.
10. **Cross-class.** B joins class 1 only; rows shared to class 2 stay invisible.
11. **Storage.** B cannot download A's object path; B cannot upload to `A/...`.
12. **Semester ownership.** A sets `current_semester_id` to B's semester. Expect trigger exception.
13. **Profile bootstrap.** Sign up; profile and settings rows exist with empty name, no attendance rows.
14. **Anon.** With the anon key and no session, every table returns 0 rows or 401.

Multi-user tests are the acceptance gate for Phase 15, and are repeated after any policy change.

## 5. Application-level guards (in addition to RLS)

- Zod schema on every read and write. Ids are validated as UUIDs before they reach the API.
- One `api.ts` per feature. No raw `supabase.from()` call in a component.
- Optimistic updates are only used for attendance toggles; the server result wins.
- No `dangerouslySetInnerHTML`. Report text and OCR text are plain text.
- OCR output is untrusted input: rows are trimmed, length-capped, and time strings are validated before insert.
- File type is checked by MIME and by magic bytes in the browser before upload.

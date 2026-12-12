# Smart Attendance — Plan Index (Approval Gate)

Status: **planning only. No application code written. Waiting for your approval.**

## What I found

| Item | Result |
| --- | --- |
| Project folder `D:\attendance_tracker` | Empty. Only `.cloud-attachments/` (your blueprint) and `.freebuff/`. |
| Existing code / git history | None. This is a new project, not a change to an existing one. |
| Node | v24.19.0 (works with Vite 6/7 and Capacitor 6/7) |
| npm | 11.17.0 |
| Java | OpenJDK 17.0.20 (Capacitor Android needs JDK 17 or 21) |
| Android SDK | Present at `%LOCALAPPDATA%\Android\Sdk` (build-tools, cmdline-tools, emulator) |
| Supabase project | Not created yet. You must give me `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before Phase 2. |

So: no migration work, no legacy constraints. The APK can be built on this machine.

## Reading order

1. `01-architecture.md` — system design, frontend architecture, folder structure, sync design.
2. `schema.sql` — full PostgreSQL design draft (tables, indexes, triggers, RPC, storage policies).
3. `02-database.md` — table-by-table decisions and the differences from your blueprint.
4. `03-security-rls.md` — privacy boundaries, policy matrix, RLS test plan.
5. `04-calculation-engine.md` — formulas, rounding, worked examples, test cases.
6. `05-roadmap.md` — Phases 1–15 with deliverables, exit checks, order of work.
7. `06-risks.md` — technical risks, missing requirements, decisions I need from you.
8. `07-dependencies.md` — every package, why it is needed, size/risk notes.
9. `08-blueprint-notes.md` — notes from your attached blueprint: adopted, changed, ambiguous.

## Decisions you should confirm before Phase 1

| # | Decision | My recommendation |
| --- | --- | --- |
| D1 | `extra_lecture` as an attendance *status* | Keep the 7 statuses for compatibility, but a lecture has `is_extra`; an extra lecture is marked `present` or `absent`. `extra_lecture` status is accepted as an alias of `present` on extra lectures. |
| D2 | "Pending" lectures | A missing attendance row **is** pending. No `pending` status row, so counts stay clean and "unmark" is a row delete (audited). |
| D3 | Join a class by invite code | Needs a `SECURITY DEFINER` RPC (`join_class_by_code`), because a student cannot read a class row before joining under RLS. |
| D4 | Who can edit shared class timetable/holidays/events | Class owner + members with role `editor` (your blueprint has the role but no policy for it). |
| D5 | Offline conflict rule | Last write wins per `(user_id, lecture_id)`, every change audited. Show a conflict notice if the server row changed since the queued edit. |
| D6 | Settings thresholds storage | Your schema has no table for them, so I add `user_settings` (targets, thresholds, reminders). |
| D7 | Attendance privacy | As you required: only the owner reads attendance and audit rows. Groups share timetable/holidays/events only. |

Answer with the decision numbers you want changed. If all are fine, say "approved" and I start Phase 1.

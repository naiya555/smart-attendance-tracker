# Attendance calculation engine

Pure TypeScript in `src/lib/calc/`. No React, no Supabase, no dates from `new Date()` inside the math — callers pass the reference date. Every function is unit-tested with Vitest.

## 1. Inputs

The engine receives, for one scope (overall, one subject, one date range):

```ts
type LectureFact = {
  lectureId: string;
  subjectId: string;
  date: string;            // YYYY-MM-DD
  startTime: string;       // HH:MM
  endTime: string;
  isExtra: boolean;
  isCancelledOverride: boolean;
  conductedDuringEvent: boolean;
  status: AttendanceStatus | null; // null = pending (no row)
};
```

## 2. Classification

| Status | Attended P | Conducted C | Notes |
| --- | --- | --- | --- |
| `present` | +1 | +1 | |
| `absent` | 0 | +1 | |
| `extra_lecture` | +1 | +1 | legacy alias of present on an extra lecture |
| `cancelled` | 0 | 0 | excluded |
| `holiday` | 0 | 0 | excluded |
| `college_event` | 0 | 0 | excluded |
| `no_lecture_scheduled` | 0 | 0 | excluded |
| `null` (pending) | 0 | 0 | **never counted**; reported as pending |

Additional rules:

1. A lecture inside a full-day holiday or inside a partial-day event window is excluded from C unless `conductedDuringEvent = true` and the status is `present`/`absent`.
2. A lecture with `isCancelledOverride = true` is excluded unless it has an explicit `present`/`absent` row that the student confirmed after the cancellation.
3. An extra lecture is counted only when it has a status. If an extra lecture is pending, it is listed as pending, not as absent.
4. Duplicate lecture instances for the same slot and date cannot exist (DB index), so counts cannot double.

## 3. Metrics

Let `P` = attended, `C` = conducted, target `T` in percent (default 80), `t = T / 100`.

| Metric | Formula | Guard |
| --- | --- | --- |
| Current % | `C === 0 ? null : P / C * 100` | `null` is shown as "No conducted lectures yet", never 0 % as a fake result |
| Lectures needed to reach target | `C === 0 ? 0 : max(0, ceil((t*C - P) / (1 - t)))` | only when `P/C < t`; if `t >= 100`, show "cannot recover" |
| Safe absences remaining | `C === 0 ? 0 : max(0, floor(P / t - C))` | 0 when already below target |
| Consecutive lectures to recover | same as "lectures needed" | assumes every one of them is attended |
| Projected % with `k` of `u` upcoming attended | `u === 0 ? null : (P + k) / (C + u) * 100` | used with `k = u` and `k = 0` to show a best/worst band |

Arithmetic is done in integer basis points (percent × 100, so 80 % = 8000) with exact rational division, then rounded half-up to 2 decimals. This avoids `0.7999999` errors at the 80 % boundary — important, because a student at exactly 80 % must see "safe", not "below target".

Semester and end-term percentage = `sum(P) / sum(C) * 100` over the whole semester. **Never** the mean of monthly percentages. A test asserts this difference explicitly.

## 4. Worked examples

| Case | P | C | Target | Current | Needed | Safe absences | Check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| None conducted | 0 | 0 | 80 | N/A | 0 | 0 | no NaN |
| Perfect | 30 | 30 | 80 | 100.00 | 0 | 7 | 30/37 = 81.08, 30/38 = 78.95 |
| At target | 24 | 30 | 80 | 80.00 | 0 | 0 | 24/30 = 24/31 = 77.4 |
| Below target | 7 | 10 | 80 | 70.00 | 5 | 0 | 12/15 = 80.00 |
| Deep deficit | 13 | 20 | 80 | 65.00 | 15 | 0 | 28/35 = 80.00 |
| Projection | 24 | 30 | 80 | 80.00 | 0 | 0 | 10 attended of 10 upcoming → 34/40 = 85 % |
| Projection (worst) | 24 | 30 | 80 | 80.00 | 0 | 0 | 0 of 10 → 24/40 = 60 % |
| Subject target 90 | 9 | 10 | 90 | 90.00 | 0 | 0 | 9/10 = 9/11 = 81.8 |
| Semester rule | 90 % for 3 months, 60 % for 3 months | — | 80 | raw counts, not 75 % | — | — | test asserts `sum(P)/sum(C)` |

## 5. Test cases (Vitest, `src/lib/calc/__tests__`)

**Core counts**
1. Single present → 100 %.
2. Single absent → 0 %.
3. Mixed 3 present / 2 absent → 60 %.
4. Cancelled, holiday, no_lecture_scheduled excluded from C.
5. Extra lecture with present → P+1, C+1.
6. Extra lecture with absent → C+1 only.
7. Pending lecture excluded from P and C, reported as pending.
8. Lecture in full-day holiday with `conductedDuringEvent` false → excluded.
9. Lecture in full-day holiday with `conductedDuringEvent` true and present → counted.
10. Partial-day event 13:00–16:00 excludes 14:00 and 15:00 lectures, keeps 09:00.
11. Lecture exactly at the event boundary (13:00–14:00) → excluded (inclusive start).
12. `isCancelledOverride` with no attendance → excluded; with confirmed present → counted.
13. Empty range → `null` percentage, no NaN, no Infinity.

**Targets and predictions**
14. Required-to-target values from the table above, including the 80 % boundary (24/30 → 0 needed).
15. Safe absences at exactly 80 % → 0.
16. Safe absences at 100 % with C = 30 → 7.
17. Target 100 % → computed "impossible" flag, no division by zero.
18. Subject override 90 % used for that subject only; overall still 80 %.
19. Projection `u = 0` → `null`, not 0 %.
20. Projection with `k > u` clamps to `u` and is rejected by the schema.

**Windows**
21. 15-day buckets: semester starting 2026-01-05, date 2026-01-05 → bucket 1; 2026-01-19 → bucket 1; 2026-01-20 → bucket 2; 2026-02-04 → bucket 3. Exact boundaries tested on both sides.
22. Partial last bucket (semester ends mid-bucket) is labelled "Days 46–50" and not padded.
23. Monthly buckets use calendar months, clamped to semester start/end; February in a leap year.
24. Semester total ignores lectures outside `[start_date, end_date]`.
25. Sum-of-buckets equals semester total for counts (percentages will differ, by design).
26. A subject added mid-semester has 0 conducted in earlier buckets and no NaN.

**Recalculation**
27. Changing a status changes overall, subject, 15-day, monthly, semester and end-term results from the same facts.
28. Deleting a holiday restores excluded lectures to C without touching attendance rows.
29. Archiving a subject keeps its history in reports.
30. Determinism: same facts in a different order give identical output (sorting is stable).

## 6. Report builders (`lib/calc/reports.ts`)

| Builder | Input | Output |
| --- | --- | --- |
| `buildDashboard` | facts, subjects, settings, today | overall, per subject, 15-day status, next review date, alerts |
| `buildFifteenDayReport` | facts, semester, index | period bounds, counts, %, per subject, delta vs previous, target status |
| `buildMonthlyReport` | facts, semester, year-month | counts, %, per subject, month-over-month delta, trend series |
| `buildSemesterReport` | facts, semester | totals, working days, per subject, monthly series, 15-day series |
| `buildEndTermReport` | all of the above + profile | report card object consumed by PDF and XLSX |
| `evaluateAlerts` | metrics, settings, calendar | notification list with dedupe keys |

Working days = distinct dates in the semester that have at least one non-excluded lecture. Days with no scheduled lecture are not working days, and this is stated in the UI so the number is not misinterpreted.

Snapshots: when a review period closes, the client writes an `attendance_reports` row. Reopening a past review shows the snapshot and marks it "saved at <date>", while the live figures are recomputed from current data. If they differ, a "recalculated" note appears — history is never silently rewritten.

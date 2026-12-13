import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  MapPin,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { DatePicker } from '@/components/ui/DatePicker'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input, Select } from '@/components/ui/Input'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { TimeInput } from '@/components/ui/TimeInput'
import { useToast } from '@/components/ui/toast-context'
import { friendlyError } from '@/lib/errors'
import { missingSupabaseEnv, supabaseEnv } from '@/lib/supabase'
import { useAuth } from '@/features/auth/auth-context'
import { fetchSemesters } from '@/features/semesters/api'
import { fetchSubjects } from '@/features/subjects/api'
import { formatRange } from '@/features/timetable/validation'
import {
  addExtraLecture,
  clearMark,
  deleteExtraLecture,
  ensureDayLectures,
  fetchDayLectures,
  fetchLectureAudit,
  markLectures,
  markLecture,
} from '@/features/attendance/api'
import {
  STATUS_OPTIONS,
  extraLectureProblem,
  formatPercent,
  isValidIsoDate,
  isPending,
  prettyDate,
  shiftIsoDate,
  statusMeta,
  summarize,
  todayIso,
} from '@/features/attendance/validation'
import type {
  AttendanceStatus,
  DayLecture,
  ExtraLectureInput,
} from '@/features/attendance/types'

type MarkInput = { lectureId: string; status: AttendanceStatus; remarks?: string }

function SummaryCard({ lectures }: { lectures: DayLecture[] }) {
  const summary = summarize(lectures)

  return (
    <Card className="mb-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-muted">Lectures</p>
          <p className="text-lg font-semibold tabular-nums">{summary.total}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-muted">Attended</p>
          <p className="text-lg font-semibold tabular-nums">{summary.attended}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-muted">Pending</p>
          <p className="text-lg font-semibold tabular-nums">{summary.pending}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-muted">Percentage</p>
          <p className="text-lg font-semibold tabular-nums">
            {formatPercent(summary.percentage)}
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs text-ink-muted">
        {summary.conducted} conducted, {summary.excused} excused. A pending lecture counts
        in the percentage until you mark it.
      </p>
    </Card>
  )
}

function HistoryDialog({
  lecture,
  open,
  onClose,
}: {
  lecture: DayLecture
  open: boolean
  onClose: () => void
}) {
  const auditQuery = useQuery({
    queryKey: ['attendance-audit', lecture.id],
    queryFn: () => fetchLectureAudit(lecture.id),
    enabled: open && supabaseEnv.isConfigured,
  })

  const label = (status: AttendanceStatus | null) =>
    status ? statusMeta(status).label : 'none'

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Marking history"
      description={`${lecture.subject_name} at ${formatRange(
        lecture.start_time,
        lecture.end_time,
      )}. Changes are recorded by the server.`}
    >
      {auditQuery.isPending ? (
        <p className="text-sm text-ink-muted">Loading the history…</p>
      ) : auditQuery.error ? (
        <p className="text-sm text-danger">{friendlyError(auditQuery.error)}</p>
      ) : (auditQuery.data ?? []).length === 0 ? (
        <p className="text-sm text-ink-muted">
          No changes yet. This lecture is still pending.
        </p>
      ) : (
        <ol className="space-y-2">
          {(auditQuery.data ?? []).map((row) => (
            <li key={row.id} className="rounded-lg border border-line p-2.5">
              <p className="text-sm">
                {row.action === 'insert'
                  ? `Marked ${label(row.new_status)}`
                  : row.action === 'update'
                    ? `${label(row.previous_status)} → ${label(row.new_status)}`
                    : `Cleared (was ${label(row.previous_status)})`}
              </p>
              {row.new_remarks ? (
                <p className="text-xs text-ink-muted">Remark: {row.new_remarks}</p>
              ) : null}
              <p className="text-xs text-ink-muted tabular-nums">
                {new Date(row.changed_at).toLocaleString()}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  )
}

function LectureCard({
  lecture,
  marking,
  clearing,
  onMark,
  onClear,
  onDeleteExtra,
}: {
  lecture: DayLecture
  marking: boolean
  clearing: boolean
  onMark: (input: MarkInput) => void
  onClear: () => void
  onDeleteExtra: () => void
}) {
  const [historyOpen, setHistoryOpen] = useState(false)
  const [remark, setRemark] = useState(lecture.attendance?.remarks ?? '')

  const status = lecture.attendance?.status ?? null
  const savedRemark = lecture.attendance?.remarks ?? ''
  const remarkChanged = remark.trim() !== savedRemark
  const pending = isPending(lecture)

  return (
    <li className="rounded-card border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium tabular-nums">
            {formatRange(lecture.start_time, lecture.end_time)}
            {lecture.is_extra ? (
              <span className="ml-2 text-xs font-normal text-ink-muted">extra</span>
            ) : null}
          </p>
          <p className="truncate text-sm">
            {lecture.subject_name}
            {lecture.subject_code ? (
              <span className="ml-2 font-mono text-xs text-ink-muted">
                {lecture.subject_code}
              </span>
            ) : null}
          </p>
          {lecture.classroom ? (
            <p className="flex items-center gap-1 text-xs text-ink-muted">
              <MapPin className="size-3" aria-hidden="true" />
              {lecture.classroom}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {status ? (
            <Badge tone={statusMeta(status).tone}>{statusMeta(status).label}</Badge>
          ) : (
            <Badge tone="warning">Pending</Badge>
          )}
          {lecture.is_extra ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label="Delete extra lecture"
              onClick={() => {
                if (
                  window.confirm(
                    `Delete this extra ${lecture.subject_name} lecture? Its marks are deleted too.`,
                  )
                ) {
                  onDeleteExtra()
                }
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {STATUS_OPTIONS.map((option) => {
          const selected = status === option.value
          return (
            <button
              key={option.value}
              type="button"
              disabled={marking}
              aria-pressed={selected}
              onClick={() =>
                onMark({
                  lectureId: lecture.id,
                  status: option.value,
                  remarks: savedRemark,
                })
              }
              className={
                selected
                  ? 'rounded-full border border-brand-500 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 disabled:opacity-60'
                  : 'rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted hover:bg-surface-muted disabled:opacity-60'
              }
            >
              {option.short}
            </button>
          )
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          aria-label={`Remark for ${lecture.subject_name}`}
          value={remark}
          disabled={pending || marking}
          placeholder={pending ? 'Mark the lecture to add a remark' : 'Remark'}
          onChange={(event) => setRemark(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-md border border-line bg-white px-2 text-sm disabled:bg-surface-muted"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={pending || marking || !remarkChanged}
          onClick={() =>
            onMark({
              lectureId: lecture.id,
              status: status ?? 'present',
              remarks: remark,
            })
          }
        >
          Save remark
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)}>
          <History className="size-4" aria-hidden="true" />
          History
        </Button>
        {status ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={clearing}
            onClick={onClear}
            aria-label="Clear the mark and return the lecture to pending"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Undo
          </Button>
        ) : null}
      </div>

      <HistoryDialog
        lecture={lecture}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
      />
    </li>
  )
}

function ExtraLectureDialog({
  open,
  onClose,
  date,
  subjects,
  saving,
  onSave,
}: {
  open: boolean
  onClose: () => void
  date: string
  subjects: { id: string; name: string; code: string }[]
  saving: boolean
  onSave: (input: ExtraLectureInput) => void
}) {
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '')
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [classroom, setClassroom] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const problem = extraLectureProblem({ subjectId, startTime, endTime })
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    onSave({ subjectId, startTime, endTime, classroom, notes })
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add an extra lecture"
      description={`A lecture on ${prettyDate(date)} that is not in the weekly timetable.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || subjects.length === 0}>
            {saving ? 'Adding…' : 'Add lecture'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Select
          id="extra-subject"
          label="Subject"
          value={subjectId}
          onChange={(event) => setSubjectId(event.target.value)}
        >
          {subjects.length === 0 ? <option value="">No active subject</option> : null}
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.code} — {subject.name}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <TimeInput
            id="extra-start"
            label="Starts"
            value={startTime}
            onChange={(event) => setStartTime(event.target.value)}
          />
          <TimeInput
            id="extra-end"
            label="Ends"
            value={endTime}
            onChange={(event) => setEndTime(event.target.value)}
          />
        </div>
        <Input
          id="extra-room"
          label="Room"
          value={classroom}
          placeholder="Optional"
          onChange={(event) => setClassroom(event.target.value)}
        />
        <Input
          id="extra-notes"
          label="Notes"
          value={notes}
          placeholder="Optional"
          onChange={(event) => setNotes(event.target.value)}
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
    </Dialog>
  )
}

function DayBoard({
  semesterId,
  date,
  onDateChange,
}: {
  semesterId: string
  date: string
  onDateChange: (date: string) => void
}) {
  const { user } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [extraOpen, setExtraOpen] = useState(false)

  const dayQuery = useQuery({
    queryKey: ['attendance-day', semesterId, date],
    queryFn: async () => {
      await ensureDayLectures(semesterId, date)
      return fetchDayLectures(semesterId, date)
    },
    enabled: supabaseEnv.isConfigured,
  })

  const subjectsQuery = useQuery({
    queryKey: ['subjects', semesterId],
    queryFn: () => fetchSubjects(semesterId),
    enabled: supabaseEnv.isConfigured,
  })

  const lectures = dayQuery.data ?? []
  const subjects = (subjectsQuery.data ?? [])
    .filter((subject) => subject.archived_at === null)
    .map((subject) => ({ id: subject.id, name: subject.name, code: subject.code }))

  const refreshDay = async () => {
    await queryClient.invalidateQueries({
      queryKey: ['attendance-day', semesterId, date],
    })
  }

  const onError = (cause: unknown) => {
    toast({
      tone: 'error',
      title: 'Could not save the attendance',
      description: friendlyError(cause),
    })
  }

  const mark = useMutation({
    mutationFn: (input: MarkInput) => {
      if (!user) throw new Error('Sign in first.')
      return markLecture(user.id, input)
    },
    onSuccess: refreshDay,
    onError,
  })

  const bulk = useMutation({
    mutationFn: (status: AttendanceStatus) => {
      if (!user) throw new Error('Sign in first.')
      return markLectures(
        user.id,
        lectures.map((lecture) => lecture.id),
        status,
      )
    },
    onSuccess: async (saved) => {
      await refreshDay()
      toast({ tone: 'success', title: `${saved.length} lectures marked` })
    },
    onError,
  })

  const clear = useMutation({
    mutationFn: (lectureId: string) => clearMark(lectureId),
    onSuccess: refreshDay,
    onError,
  })

  const removeExtra = useMutation({
    mutationFn: (lectureId: string) => deleteExtraLecture(lectureId),
    onSuccess: async () => {
      await refreshDay()
      toast({ tone: 'success', title: 'Extra lecture deleted' })
    },
    onError,
  })

  const addExtra = useMutation({
    mutationFn: (input: ExtraLectureInput) => {
      if (!user) throw new Error('Sign in first.')
      return addExtraLecture(user.id, semesterId, date, input)
    },
    onSuccess: async () => {
      await refreshDay()
      setExtraOpen(false)
      toast({
        tone: 'success',
        title: 'Extra lecture added',
        description: 'It is pending until you mark it.',
      })
    },
    onError,
  })

  return (
    <>
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-2">
          <Button
            variant="secondary"
            aria-label="Previous day"
            onClick={() => onDateChange(shiftIsoDate(date, -1))}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <div className="w-44">
            <DatePicker
              id="attendance-date"
              label="Date"
              value={date}
              onChange={(event) => {
                if (isValidIsoDate(event.target.value)) onDateChange(event.target.value)
              }}
            />
          </div>
          <Button
            variant="secondary"
            aria-label="Next day"
            onClick={() => onDateChange(shiftIsoDate(date, 1))}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
          <Button variant="ghost" onClick={() => onDateChange(todayIso())}>
            Today
          </Button>
          <div className="ml-auto">
            <Button onClick={() => setExtraOpen(true)} disabled={subjects.length === 0}>
              <Plus className="size-4" aria-hidden="true" />
              Extra lecture
            </Button>
          </div>
        </div>
        <p className="mt-2 text-sm text-ink-muted">{prettyDate(date)}</p>
      </Card>

      <SummaryCard lectures={lectures} />

      {dayQuery.isPending ? (
        <Card>
          <p className="text-sm text-ink-muted">Loading the lectures…</p>
        </Card>
      ) : dayQuery.error ? (
        <Card>
          <p className="text-sm text-danger">{friendlyError(dayQuery.error)}</p>
          <Button
            className="mt-2"
            variant="secondary"
            onClick={() => void dayQuery.refetch()}
          >
            Try again
          </Button>
        </Card>
      ) : lectures.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No lectures on this date"
          description="Lectures come from your weekly timetable. Add an extra lecture if one was held outside it. Nothing is marked automatically."
          action={
            <Button
              variant="secondary"
              onClick={() => setExtraOpen(true)}
              disabled={subjects.length === 0}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add an extra lecture
            </Button>
          }
        />
      ) : (
        <>
          <Card className="mb-3">
            <CardHeader
              title="Mark the whole day"
              description="This marks every lecture above. You can still change each lecture after."
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('present')}
              >
                All present
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('absent')}
              >
                All absent
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={bulk.isPending}
                onClick={() => bulk.mutate('cancelled')}
              >
                All cancelled
              </Button>
            </div>
          </Card>

          <ul className="space-y-2">
            {lectures.map((lecture) => (
              <LectureCard
                key={`${lecture.id}-${lecture.attendance?.updated_at ?? 'pending'}`}
                lecture={lecture}
                marking={mark.isPending && mark.variables?.lectureId === lecture.id}
                clearing={clear.isPending && clear.variables === lecture.id}
                onMark={(input) => mark.mutate(input)}
                onClear={() => clear.mutate(lecture.id)}
                onDeleteExtra={() => removeExtra.mutate(lecture.id)}
              />
            ))}
          </ul>

          <p className="mt-3 flex items-center gap-1 text-xs text-ink-muted">
            <Clock className="size-3" aria-hidden="true" />
            Every change is kept in the lecture history. A lecture with no mark stays
            pending; nothing is marked for you.
          </p>
        </>
      )}

      <ExtraLectureDialog
        key={`${date}-${extraOpen}-${subjects.length}`}
        open={extraOpen}
        onClose={() => setExtraOpen(false)}
        date={date}
        subjects={subjects}
        saving={addExtra.isPending}
        onSave={(input) => addExtra.mutate(input)}
      />
    </>
  )
}

export function AttendancePage() {
  const params = useParams()
  const navigate = useNavigate()
  const { user, profile, status } = useAuth()

  const date = params.date && isValidIsoDate(params.date) ? params.date : todayIso()

  const semestersQuery = useQuery({
    queryKey: ['semesters', user?.id],
    queryFn: async () => (user ? fetchSemesters(user.id) : []),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const activeSemesterId = profile?.current_semester_id ?? null

  if (!supabaseEnv.isConfigured) {
    return (
      <Screen>
        <PageHeader
          title="Daily attendance"
          description="Mark present, absent, cancelled or no lecture. Unmarked lectures stay pending."
        />
        <SetupNotice missing={missingSupabaseEnv} />
        <EmptyState
          icon={CalendarCheck}
          title="Supabase is not connected"
          description="Add the two keys to the environment to load your lectures."
        />
      </Screen>
    )
  }

  if (status === 'loading' || semestersQuery.isPending) {
    return (
      <Screen>
        <PageHeader
          title="Daily attendance"
          description="Mark present, absent, cancelled or no lecture. Unmarked lectures stay pending."
        />
        <Card>
          <p className="text-sm text-ink-muted">Loading…</p>
        </Card>
      </Screen>
    )
  }

  if (!activeSemesterId) {
    return (
      <Screen>
        <PageHeader
          title="Daily attendance"
          description="Mark present, absent, cancelled or no lecture. Unmarked lectures stay pending."
        />
        <EmptyState
          icon={CalendarCheck}
          title="No active semester"
          description="Add a semester on the Profile screen and activate it. Lectures belong to one semester."
          action={
            <Button variant="secondary" onClick={() => navigate('/profile')}>
              Open profile
            </Button>
          }
        />
      </Screen>
    )
  }

  return (
    <Screen>
      <PageHeader
        title="Daily attendance"
        description="One tap per lecture. Nothing is marked for you, and nothing is hidden."
      />
      <DayBoard
        semesterId={activeSemesterId}
        date={date}
        onDateChange={(next) => navigate(`/attendance/${next}`)}
      />
    </Screen>
  )
}

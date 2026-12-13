import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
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
import {
  createSlot,
  deleteSlot,
  fetchSlots,
  updateSlot,
  type SlotInput,
  type SlotSubject,
} from '@/features/timetable/api'
import type { TimetableSlot } from '@/features/timetable/types'
import {
  DAY_NAMES,
  findOverlap,
  formatRange,
  groupByDay,
  slotSchema,
  toClock,
  type SlotFormValues,
} from '@/features/timetable/validation'

function toSlotInput(values: SlotFormValues): SlotInput {
  return {
    dayOfWeek: Number(values.dayOfWeek),
    startTime: values.startTime,
    endTime: values.endTime,
    classroom: values.classroom,
    lectureSequence: Number(values.lectureSequence),
  }
}

function SlotDialog({
  open,
  onClose,
  semesterId,
  slot,
  subjects,
  slots,
}: {
  open: boolean
  onClose: () => void
  semesterId: string
  slot: TimetableSlot | null
  subjects: SlotSubject[]
  slots: TimetableSlot[]
}) {
  const { user } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SlotFormValues>({
    resolver: zodResolver(slotSchema),
    values: {
      subjectId: slot?.subject_id ?? subjects[0]?.id ?? '',
      dayOfWeek: String(slot?.day_of_week ?? 1),
      startTime: slot ? toClock(slot.start_time) : '09:00',
      endTime: slot ? toClock(slot.end_time) : '10:00',
      classroom: slot?.classroom ?? '',
      lectureSequence: String(slot?.lecture_sequence ?? 1),
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    if (!user) return

    const subject = subjects.find((row) => row.id === values.subjectId)
    if (!subject) {
      setError('subjectId', { message: 'Choose a subject' })
      return
    }

    const input = toSlotInput(values)
    const clash = findOverlap(
      {
        id: slot?.id,
        day_of_week: input.dayOfWeek,
        start_time: input.startTime,
        end_time: input.endTime,
      },
      slots,
    )

    if (clash) {
      setError('startTime', {
        message: `This time overlaps ${clash.subject_name_snapshot} at ${formatRange(
          clash.start_time,
          clash.end_time,
        )}`,
      })
      return
    }

    try {
      if (slot) {
        await updateSlot(slot.id, subject, input)
      } else {
        await createSlot(user.id, semesterId, subject, input)
      }
      await queryClient.invalidateQueries({ queryKey: ['timetable', semesterId] })
      toast({ tone: 'success', title: slot ? 'Slot updated' : 'Slot added' })
      onClose()
    } catch (cause) {
      toast({
        tone: 'error',
        title: 'Could not save the slot',
        description: friendlyError(cause),
      })
    }
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={slot ? 'Edit slot' : 'Add slot'}
      description="One row of the weekly timetable. The same subject can have more than one slot on a day."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="slot-form" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save slot'}
          </Button>
        </>
      }
    >
      <form id="slot-form" className="space-y-3" onSubmit={onSubmit} noValidate>
        <Select
          id="slot-subject"
          label="Subject"
          error={errors.subjectId?.message}
          {...register('subjectId')}
        >
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.code} — {subject.name}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Select
            id="slot-day"
            label="Day"
            error={errors.dayOfWeek?.message}
            {...register('dayOfWeek')}
          >
            {DAY_NAMES.map((day, index) => (
              <option key={day} value={String(index)}>
                {day}
              </option>
            ))}
          </Select>
          <Input
            id="slot-sequence"
            label="Lecture number"
            inputMode="numeric"
            hint="1 for the first lecture of that subject on the day."
            error={errors.lectureSequence?.message}
            {...register('lectureSequence')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TimeInput
            id="slot-start"
            label="Starts"
            error={errors.startTime?.message}
            {...register('startTime')}
          />
          <TimeInput
            id="slot-end"
            label="Ends"
            error={errors.endTime?.message}
            {...register('endTime')}
          />
        </div>
        <Input
          id="slot-room"
          label="Room"
          hint="Optional. For example Lab 3."
          error={errors.classroom?.message}
          {...register('classroom')}
        />
      </form>
    </Dialog>
  )
}

function SlotRow({
  slot,
  onEdit,
  onDelete,
  deleting,
}: {
  slot: TimetableSlot
  onEdit: () => void
  onDelete: () => void
  deleting: boolean
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium tabular-nums">
          {formatRange(slot.start_time, slot.end_time)}
          <span className="ml-2 font-normal text-ink-muted">
            #{slot.lecture_sequence}
          </span>
        </p>
        <p className="truncate text-sm">
          {slot.subject_name_snapshot}
          <span className="ml-2 font-mono text-xs text-ink-muted">
            {slot.subject_code_snapshot}
          </span>
        </p>
        {slot.classroom ? (
          <p className="text-xs text-ink-muted">{slot.classroom}</p>
        ) : null}
      </div>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={onEdit} aria-label="Edit slot">
          <Pencil className="size-4" aria-hidden="true" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onDelete}
          disabled={deleting}
          aria-label="Delete slot"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  )
}

function TimetableBoard({ semesterId }: { semesterId: string }) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<TimetableSlot | null>(null)

  const subjectsQuery = useQuery({
    queryKey: ['subjects', semesterId],
    queryFn: () => fetchSubjects(semesterId),
    enabled: supabaseEnv.isConfigured,
  })

  const slotsQuery = useQuery({
    queryKey: ['timetable', semesterId],
    queryFn: () => fetchSlots(semesterId),
    enabled: supabaseEnv.isConfigured,
  })

  const remove = useMutation({
    mutationFn: deleteSlot,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['timetable', semesterId] })
      toast({ tone: 'success', title: 'Slot removed' })
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not remove the slot',
        description: friendlyError(cause),
      })
    },
  })

  const subjects = (subjectsQuery.data ?? []).filter((subject) => !subject.archived_at)
  const slots = slotsQuery.data ?? []

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (slot: TimetableSlot) => {
    setEditing(slot)
    setDialogOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Timetable"
        description="Weekly slots per subject: day, start, end, room and lecture number."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => navigate('/timetable/upload')}>
              <Upload className="size-4" aria-hidden="true" />
              Upload timetable
            </Button>
            <Button onClick={openCreate} disabled={subjects.length === 0}>
              <Plus className="size-4" aria-hidden="true" />
              Add slot
            </Button>
          </div>
        }
      />
      <SetupNotice missing={missingSupabaseEnv} />

      {subjectsQuery.isPending || slotsQuery.isPending ? (
        <Card>
          <p className="text-sm text-ink-muted">Loading the timetable…</p>
        </Card>
      ) : subjectsQuery.error ? (
        <Card>
          <p className="text-sm text-danger">{friendlyError(subjectsQuery.error)}</p>
        </Card>
      ) : slotsQuery.error ? (
        <Card>
          <p className="text-sm text-danger">{friendlyError(slotsQuery.error)}</p>
        </Card>
      ) : subjects.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No active subjects"
          description="Add a subject first. Every timetable slot belongs to one subject."
          action={
            <Button variant="secondary" onClick={() => navigate('/subjects')}>
              Open subjects
            </Button>
          }
        />
      ) : slots.length === 0 ? (
        <>
          <EmptyState
            icon={CalendarDays}
            title="No timetable yet"
            description="Add slots by hand, or upload a timetable and confirm the rows before they are saved."
            action={
              <Button onClick={openCreate}>
                <Plus className="size-4" aria-hidden="true" />
                Add the first slot
              </Button>
            }
          />
          <Card className="mt-4">
            <CardHeader
              title="How the week is filled"
              description="Every slot says which subject, day, start and end time. Attendance is generated for each date that matches the day."
            />
            <p className="text-sm text-ink-muted">
              Two slots cannot share the same clock time. A lecture number keeps two
              lectures of one subject on the same day apart.
            </p>
          </Card>
        </>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {groupByDay(slots).map((group) => (
            <Card key={group.day}>
              <CardHeader title={DAY_NAMES[group.day] ?? ''} />
              <ul className="space-y-2">
                {group.slots.map((slot) => (
                  <SlotRow
                    key={slot.id}
                    slot={slot}
                    onEdit={() => openEdit(slot)}
                    onDelete={() => {
                      if (
                        window.confirm(
                          `Remove ${slot.subject_name_snapshot} at ${formatRange(
                            slot.start_time,
                            slot.end_time,
                          )}? Lectures already created keep their records.`,
                        )
                      ) {
                        remove.mutate(slot.id)
                      }
                    }}
                    deleting={remove.isPending}
                  />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <SlotDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        semesterId={semesterId}
        slot={editing}
        subjects={subjects.map((subject) => ({
          id: subject.id,
          name: subject.name,
          code: subject.code,
          faculty_name: subject.faculty_name,
        }))}
        slots={slots}
      />
    </>
  )
}

export function TimetablePage() {
  const navigate = useNavigate()
  const { user, profile, status } = useAuth()

  const semestersQuery = useQuery({
    queryKey: ['semesters', user?.id],
    queryFn: async () => (user ? fetchSemesters(user.id) : []),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const activeSemesterId = profile?.current_semester_id ?? null
  const activeSemester =
    semestersQuery.data?.find((semester) => semester.id === activeSemesterId) ?? null

  if (!supabaseEnv.isConfigured) {
    return (
      <Screen>
        <PageHeader
          title="Timetable"
          description="Weekly slots per subject: day, start, end, room and lecture number."
        />
        <SetupNotice missing={missingSupabaseEnv} />
        <EmptyState
          icon={CalendarDays}
          title="Supabase is not connected"
          description="Add the two keys to the environment to load your timetable."
        />
      </Screen>
    )
  }

  if (status === 'loading' || semestersQuery.isPending) {
    return (
      <Screen>
        <PageHeader
          title="Timetable"
          description="Weekly slots per subject: day, start, end, room and lecture number."
        />
        <Card>
          <p className="text-sm text-ink-muted">Loading the timetable…</p>
        </Card>
      </Screen>
    )
  }

  if (!activeSemesterId) {
    return (
      <Screen>
        <PageHeader
          title="Timetable"
          description="Weekly slots per subject: day, start, end, room and lecture number."
        />
        <EmptyState
          icon={CalendarDays}
          title="No active semester"
          description="Add a semester on the Profile screen and activate it. Slots belong to one semester."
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
      {activeSemester ? (
        <p className="mb-2 text-sm text-ink-muted">
          Active semester:{' '}
          <span className="font-medium text-ink">{activeSemester.name}</span>
        </p>
      ) : null}
      <TimetableBoard semesterId={activeSemesterId} />
    </Screen>
  )
}

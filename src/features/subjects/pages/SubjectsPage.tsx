import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { Archive, BookOpen, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { useToast } from '@/components/ui/toast-context'
import { friendlyError } from '@/lib/errors'
import { missingSupabaseEnv, supabaseEnv } from '@/lib/supabase'
import { useAuth } from '@/features/auth/auth-context'
import { fetchSemesters } from '@/features/semesters/api'
import {
  createSubject,
  fetchSubjects,
  setSubjectArchived,
  updateSubject,
} from '@/features/subjects/api'
import type { Subject } from '@/features/subjects/types'
import {
  isDuplicateCode,
  subjectSchema,
  toSubjectInput,
  type SubjectFormValues,
} from '@/features/subjects/validation'

const DEFAULT_COLOUR = '#2563EB'

function SubjectDialog({
  open,
  onClose,
  subject,
  semesterId,
  existing,
  defaultTarget,
}: {
  open: boolean
  onClose: () => void
  subject: Subject | null
  semesterId: string | null
  existing: Subject[]
  defaultTarget: number
}) {
  const { user } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SubjectFormValues>({
    resolver: zodResolver(subjectSchema),
    values: {
      name: subject?.name ?? '',
      code: subject?.code ?? '',
      facultyName: subject?.faculty_name ?? '',
      colorHex: subject?.color_hex ?? DEFAULT_COLOUR,
      targetPct: subject?.custom_target_pct ? String(subject.custom_target_pct) : '',
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    if (!user || !semesterId) return

    const others = existing.filter((row) => row.id !== subject?.id)
    if (isDuplicateCode(values.code, others)) {
      setError('code', {
        message: 'A subject with this code already exists in this semester',
      })
      return
    }

    const input = toSubjectInput(values)

    try {
      if (subject) {
        await updateSubject(subject.id, input)
      } else {
        await createSubject(user.id, semesterId, input)
      }
      await queryClient.invalidateQueries({ queryKey: ['subjects', semesterId] })
      toast({ tone: 'success', title: subject ? 'Subject updated' : 'Subject added' })
      onClose()
    } catch (cause) {
      toast({
        tone: 'error',
        title: 'Could not save the subject',
        description: friendlyError(cause),
      })
    }
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={subject ? 'Edit subject' : 'Add subject'}
      description="The colour marks this subject on the timetable and the reviews."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="subject-form" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save subject'}
          </Button>
        </>
      }
    >
      <form id="subject-form" className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="subject-name"
          label="Subject name"
          hint="For example Data Structures."
          error={errors.name?.message}
          {...register('name')}
        />
        <Input
          id="subject-code"
          label="Code"
          autoCapitalize="characters"
          hint="Must be unique in this semester."
          error={errors.code?.message}
          {...register('code')}
        />
        <Input
          id="subject-faculty"
          label="Faculty"
          hint="Optional."
          error={errors.facultyName?.message}
          {...register('facultyName')}
        />
        <div className="grid grid-cols-[auto_1fr] items-end gap-3">
          <div className="space-y-1.5">
            <label htmlFor="subject-colour" className="block text-sm font-medium">
              Colour
            </label>
            <input
              id="subject-colour"
              type="color"
              className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-white p-1"
              {...register('colorHex')}
            />
          </div>
          <Input
            id="subject-target"
            label="Target attendance (%)"
            inputMode="decimal"
            hint={`Optional. Empty means the profile target of ${defaultTarget}%.`}
            error={errors.targetPct?.message}
            {...register('targetPct')}
          />
        </div>
        {errors.colorHex?.message ? (
          <p className="text-xs text-danger">{errors.colorHex.message}</p>
        ) : null}
      </form>
    </Dialog>
  )
}

function SubjectCard({
  subject,
  defaultTarget,
  onEdit,
  onArchive,
  archiving,
}: {
  subject: Subject
  defaultTarget: number
  onEdit: () => void
  onArchive: () => void
  archiving: boolean
}) {
  const target = subject.custom_target_pct ?? defaultTarget
  const usesOverride = subject.custom_target_pct !== null

  return (
    <li className="rounded-card border border-line bg-surface p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium">
            <span
              aria-hidden="true"
              className="inline-block size-3 shrink-0 rounded-full"
              style={{ backgroundColor: subject.color_hex }}
            />
            <span className="truncate">{subject.name}</span>
          </p>
          <p className="mt-1 font-mono text-xs text-ink-muted">{subject.code}</p>
          {subject.faculty_name.length > 0 ? (
            <p className="mt-1 text-xs text-ink-muted">{subject.faculty_name}</p>
          ) : null}
        </div>
        {subject.archived_at ? <Badge tone="warning">Archived</Badge> : null}
      </div>

      <p className="mt-3 text-xs text-ink-muted">
        Target {target}%{usesOverride ? ' (own target)' : ' (profile target)'}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden="true" />
          Edit
        </Button>
        <Button size="sm" variant="ghost" disabled={archiving} onClick={onArchive}>
          {subject.archived_at ? (
            <>
              <RotateCcw className="size-4" aria-hidden="true" />
              Restore
            </>
          ) : (
            <>
              <Archive className="size-4" aria-hidden="true" />
              Archive
            </>
          )}
        </Button>
      </div>
    </li>
  )
}

function SubjectList({ semesterId }: { semesterId: string }) {
  const { profile } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Subject | null>(null)

  const subjectsQuery = useQuery({
    queryKey: ['subjects', semesterId],
    queryFn: () => fetchSubjects(semesterId),
    enabled: supabaseEnv.isConfigured,
  })

  const archive = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      setSubjectArchived(input.id, input.archived),
    onSuccess: async (row) => {
      await queryClient.invalidateQueries({ queryKey: ['subjects', semesterId] })
      toast({
        tone: 'success',
        title: row.archived_at ? `${row.name} archived` : `${row.name} restored`,
      })
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not change the subject',
        description: friendlyError(cause),
      })
    },
  })

  const subjects = subjectsQuery.data ?? []
  const active = subjects.filter((subject) => subject.archived_at === null)
  const archived = subjects.filter((subject) => subject.archived_at !== null)
  const defaultTarget = profile?.target_percentage ?? 75

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (subject: Subject) => {
    setEditing(subject)
    setDialogOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Subjects"
        description="Subject code, name, faculty, colour and target percentage."
        action={
          <Button onClick={openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            Add subject
          </Button>
        }
      />
      <SetupNotice missing={missingSupabaseEnv} />

      {subjectsQuery.isPending ? (
        <Card>
          <p className="text-sm text-ink-muted">Loading subjects…</p>
        </Card>
      ) : subjectsQuery.error ? (
        <Card>
          <p className="text-sm text-danger">{friendlyError(subjectsQuery.error)}</p>
        </Card>
      ) : active.length === 0 && archived.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No subjects yet"
          description="Add each subject of the active semester. The code must be unique, and the colour marks it on the timetable."
          action={
            <Button onClick={openCreate}>
              <Plus className="size-4" aria-hidden="true" />
              Add the first subject
            </Button>
          }
        />
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                defaultTarget={defaultTarget}
                onEdit={() => openEdit(subject)}
                onArchive={() => archive.mutate({ id: subject.id, archived: true })}
                archiving={archive.isPending}
              />
            ))}
          </ul>

          {archived.length > 0 ? (
            <Card className="mt-4">
              <CardHeader
                title="Archived subjects"
                description="Archived subjects keep their lectures and attendance. Restore one to use it again."
              />
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {archived.map((subject) => (
                  <SubjectCard
                    key={subject.id}
                    subject={subject}
                    defaultTarget={defaultTarget}
                    onEdit={() => openEdit(subject)}
                    onArchive={() => archive.mutate({ id: subject.id, archived: false })}
                    archiving={archive.isPending}
                  />
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      )}

      <SubjectDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        subject={editing}
        semesterId={semesterId}
        existing={subjects}
        defaultTarget={defaultTarget}
      />
    </>
  )
}

export function SubjectsPage() {
  const { user, profile, status } = useAuth()
  const navigate = useNavigate()

  const semestersQuery = useQuery({
    queryKey: ['semesters', user?.id],
    queryFn: async () => (user ? fetchSemesters(user.id) : []),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const activeSemesterId = profile?.current_semester_id ?? null
  const activeSemester =
    semestersQuery.data?.find((semester) => semester.id === activeSemesterId) ?? null

  return (
    <Screen>
      {!supabaseEnv.isConfigured ? (
        <>
          <PageHeader
            title="Subjects"
            description="Subject code, name, faculty, colour and target percentage."
          />
          <SetupNotice missing={missingSupabaseEnv} />
          <EmptyState
            icon={BookOpen}
            title="Supabase is not connected"
            description="Add the two keys to the environment to load your subjects."
          />
        </>
      ) : status === 'loading' || semestersQuery.isPending ? (
        <>
          <PageHeader
            title="Subjects"
            description="Subject code, name, faculty, colour and target percentage."
          />
          <Card>
            <p className="text-sm text-ink-muted">Loading subjects…</p>
          </Card>
        </>
      ) : activeSemesterId ? (
        <>
          {activeSemester ? (
            <p className="mb-3 text-sm text-ink-muted">
              Active semester:{' '}
              <span className="font-medium text-ink">{activeSemester.name}</span>
            </p>
          ) : null}
          <SubjectList semesterId={activeSemesterId} />
        </>
      ) : (
        <>
          <PageHeader
            title="Subjects"
            description="Subject code, name, faculty, colour and target percentage."
          />
          <EmptyState
            icon={BookOpen}
            title="No active semester"
            description="Add a semester on the Profile screen and activate it. Subjects belong to one semester."
            action={
              <Button variant="secondary" onClick={() => navigate('/profile')}>
                Open profile
              </Button>
            }
          />
        </>
      )}
    </Screen>
  )
}

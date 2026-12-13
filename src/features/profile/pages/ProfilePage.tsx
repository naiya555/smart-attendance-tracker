import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CalendarDays, Plus, UserRound } from 'lucide-react'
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
import { saveProfile } from '@/features/profile/api'
import type { Profile } from '@/features/profile/types'
import { profileSchema, type ProfileFormValues } from '@/features/profile/validation'
import {
  activateSemester,
  createSemester,
  fetchSemesters,
  updateSemester,
} from '@/features/semesters/api'
import type { Semester } from '@/features/semesters/types'
import { semesterSchema, type SemesterFormValues } from '@/features/semesters/validation'

function ProfileForm({ profile }: { profile: Profile }) {
  const { user, refreshProfile } = useAuth()
  const { toast } = useToast()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    values: {
      fullName: profile.full_name,
      rollNumber: profile.roll_number ?? '',
      collegeName: profile.college_name,
      department: profile.department,
      division: profile.division,
      targetPercentage: String(profile.target_percentage),
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    if (!user) return

    try {
      await saveProfile(user.id, {
        full_name: values.fullName,
        roll_number: values.rollNumber === '' ? null : values.rollNumber,
        college_name: values.collegeName,
        department: values.department,
        division: values.division,
        target_percentage: Number(values.targetPercentage),
      })
      await refreshProfile()
      toast({ tone: 'success', title: 'Profile saved' })
    } catch (cause) {
      toast({
        tone: 'error',
        title: 'Could not save the profile',
        description: friendlyError(cause),
      })
    }
  })

  return (
    <Card className="mb-4">
      <CardHeader
        title="Your details"
        description="These stay private to your account."
      />
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit} noValidate>
        <Input
          id="fullName"
          label="Full name"
          autoComplete="name"
          error={errors.fullName?.message}
          {...register('fullName')}
        />
        <Input
          id="rollNumber"
          label="Roll number"
          hint="Optional."
          error={errors.rollNumber?.message}
          {...register('rollNumber')}
        />
        <Input
          id="collegeName"
          label="College"
          error={errors.collegeName?.message}
          {...register('collegeName')}
        />
        <Input
          id="department"
          label="Department"
          error={errors.department?.message}
          {...register('department')}
        />
        <Input
          id="division"
          label="Division"
          error={errors.division?.message}
          {...register('division')}
        />
        <Input
          id="targetPercentage"
          label="Target attendance (%)"
          inputMode="decimal"
          hint="Between 1 and 100."
          error={errors.targetPercentage?.message}
          {...register('targetPercentage')}
        />

        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save profile'}
          </Button>
          {isDirty ? <span className="text-xs text-ink-muted">Unsaved changes</span> : null}
        </div>
      </form>
    </Card>
  )
}

function SemesterDialog({
  open,
  onClose,
  semester,
  isFirst,
}: {
  open: boolean
  onClose: () => void
  semester: Semester | null
  isFirst: boolean
}) {
  const { user, refreshProfile } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SemesterFormValues>({
    resolver: zodResolver(semesterSchema),
    defaultValues: {
      name: semester?.name ?? '',
      academicYear: semester?.academic_year ?? '',
      startDate: semester?.start_date ?? '',
      endDate: semester?.end_date ?? '',
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    if (!user) return

    const input = {
      name: values.name,
      academic_year: values.academicYear,
      start_date: values.startDate,
      end_date: values.endDate,
    }

    try {
      if (semester) {
        await updateSemester(semester.id, input)
      } else {
        await createSemester(user.id, input, isFirst)
      }
      await queryClient.invalidateQueries({ queryKey: ['semesters', user.id] })
      await refreshProfile()
      toast({ tone: 'success', title: semester ? 'Semester updated' : 'Semester added' })
      onClose()
    } catch (cause) {
      toast({
        tone: 'error',
        title: 'Could not save the semester',
        description: friendlyError(cause),
      })
    }
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={semester ? 'Edit semester' : 'Add semester'}
      description="Dates decide which days count as college days for the percentage."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="semester-form" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save semester'}
          </Button>
        </>
      }
    >
      <form id="semester-form" className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="semester-name"
          label="Name"
          hint="For example Semester 5."
          error={errors.name?.message}
          {...register('name')}
        />
        <Input
          id="semester-year"
          label="Academic year"
          hint="For example 2026-27."
          error={errors.academicYear?.message}
          {...register('academicYear')}
        />
        <Input
          id="semester-start"
          label="Start date"
          type="date"
          error={errors.startDate?.message}
          {...register('startDate')}
        />
        <Input
          id="semester-end"
          label="End date"
          type="date"
          error={errors.endDate?.message}
          {...register('endDate')}
        />
      </form>
    </Dialog>
  )
}

function SemestersCard() {
  const { user, refreshProfile } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Semester | null>(null)

  const semestersQuery = useQuery({
    queryKey: ['semesters', user?.id],
    queryFn: async () => (user ? fetchSemesters(user.id) : []),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const activate = useMutation({
    mutationFn: activateSemester,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['semesters', user?.id] })
      await refreshProfile()
      toast({ tone: 'success', title: 'Semester activated' })
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not activate the semester',
        description: friendlyError(cause),
      })
    },
  })

  const semesters = semestersQuery.data ?? []
  const activeSemester = semesters.find((semester) => semester.is_active) ?? null

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (semester: Semester) => {
    setEditing(semester)
    setDialogOpen(true)
  }

  return (
    <Card>
      <CardHeader
        title="Semesters"
        description="Only one semester is active at a time. The active semester is the one the app counts."
        action={
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            Add
          </Button>
        }
      />

      {semestersQuery.isPending ? (
        <p className="text-sm text-ink-muted">Loading semesters…</p>
      ) : semesters.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-ink-muted">
          No semester yet. Add the current semester to start counting attendance.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {semesters.map((semester) => (
            <li
              key={semester.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <p className="flex items-center gap-2 text-sm font-medium">
                  {semester.name}
                  {semester.is_active ? <Badge tone="success">Active</Badge> : null}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {semester.academic_year} · {semester.start_date} to {semester.end_date}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => openEdit(semester)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  disabled={semester.is_active || activate.isPending}
                  onClick={() => activate.mutate(semester.id)}
                >
                  Activate
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {semestersQuery.error ? (
        <p className="mt-3 text-sm text-danger">{friendlyError(semestersQuery.error)}</p>
      ) : null}

      {activeSemester ? null : semesters.length > 0 ? (
        <p className="mt-3 text-xs text-ink-muted">
          No semester is active. Choose one so attendance counts.
        </p>
      ) : null}

      <SemesterDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        semester={editing}
        isFirst={semesters.length === 0}
      />
    </Card>
  )
}

export function ProfilePage() {
  const { status, profile } = useAuth()

  return (
    <Screen>
      <PageHeader
        title="Profile"
        description="Name, roll number, college, department, division and active semester."
      />
      <SetupNotice missing={missingSupabaseEnv} />

      {!supabaseEnv.isConfigured ? (
        <EmptyState
          icon={UserRound}
          title="Supabase is not connected"
          description="Add the two keys to the environment to load your profile."
        />
      ) : status === 'loading' ? (
        <Card>
          <p className="text-sm text-ink-muted">Loading your profile…</p>
        </Card>
      ) : profile ? (
        <>
          <ProfileForm profile={profile} />
          <SemestersCard />
        </>
      ) : (
        <EmptyState
          icon={CalendarDays}
          title="Profile not found"
          description="Your profile row is created at signup. Sign out and in again, then reload."
        />
      )}
    </Screen>
  )
}

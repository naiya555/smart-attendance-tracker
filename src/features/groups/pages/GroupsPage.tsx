import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Copy, Plus, RefreshCw, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { Table, type Column } from '@/components/ui/Table'
import { useToast } from '@/components/ui/toast-context'
import { friendlyError } from '@/lib/errors'
import { missingSupabaseEnv, supabaseEnv } from '@/lib/supabase'
import { useAuth } from '@/features/auth/auth-context'
import {
  createClass,
  fetchClass,
  fetchClasses,
  fetchMemberDirectory,
  joinClassByCode,
  leaveClass,
  removeMember,
  rotateInviteCode,
  setMemberRole,
} from '@/features/groups/api'
import type { ClassGroup, ClassMemberRow, ClassRole } from '@/features/groups/types'
import {
  classSchema,
  joinClassSchema,
  type ClassFormValues,
  type JoinClassValues,
} from '@/features/groups/validation'

const roleLabels: Record<ClassRole, string> = {
  owner: 'Owner',
  editor: 'Editor',
  member: 'Member',
}

function CreateClassDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClassFormValues>({
    resolver: zodResolver(classSchema),
    defaultValues: {
      name: '',
      collegeName: profile?.college_name ?? '',
      department: profile?.department ?? '',
      division: profile?.division ?? '',
      semesterLabel: '',
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    try {
      const created = await createClass({
        name: values.name,
        college_name: values.collegeName,
        department: values.department,
        division: values.division,
        semester_label: values.semesterLabel,
      })
      await queryClient.invalidateQueries({ queryKey: ['classes'] })
      toast({ tone: 'success', title: 'Class group created' })
      onClose()
      navigate(`/groups/${created.id}`)
    } catch (cause) {
      toast({
        tone: 'error',
        title: 'Could not create the group',
        description: friendlyError(cause),
      })
    }
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create a class group"
      description="You become the owner. Classmates join with the invite code."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-class-form" disabled={isSubmitting}>
            {isSubmitting ? 'Creating…' : 'Create group'}
          </Button>
        </>
      }
    >
      <form id="create-class-form" className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="class-name"
          label="Group name"
          hint="For example TE Comp A."
          error={errors.name?.message}
          {...register('name')}
        />
        <Input
          id="class-college"
          label="College"
          error={errors.collegeName?.message}
          {...register('collegeName')}
        />
        <Input
          id="class-department"
          label="Department"
          error={errors.department?.message}
          {...register('department')}
        />
        <Input
          id="class-division"
          label="Division"
          error={errors.division?.message}
          {...register('division')}
        />
        <Input
          id="class-semester"
          label="Semester label"
          hint="For example Semester 5."
          error={errors.semesterLabel?.message}
          {...register('semesterLabel')}
        />
      </form>
    </Dialog>
  )
}

function JoinClassDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<JoinClassValues>({
    resolver: zodResolver(joinClassSchema),
    defaultValues: { code: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    try {
      const joined = await joinClassByCode(values.code)
      await queryClient.invalidateQueries({ queryKey: ['classes'] })
      toast({ tone: 'success', title: `Joined ${joined.name}` })
      onClose()
      navigate(`/groups/${joined.id}`)
    } catch (cause) {
      toast({
        tone: 'error',
        title: 'Could not join the group',
        description: friendlyError(cause),
      })
    }
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Join a class group"
      description="Ask a classmate for the invite code. You join as a member."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="join-class-form" disabled={isSubmitting}>
            {isSubmitting ? 'Joining…' : 'Join group'}
          </Button>
        </>
      }
    >
      <form id="join-class-form" className="space-y-3" onSubmit={onSubmit} noValidate>
        <Input
          id="invite-code"
          label="Invite code"
          autoCapitalize="characters"
          hint="Eight letters and digits."
          error={errors.code?.message}
          {...register('code')}
        />
      </form>
    </Dialog>
  )
}

function GroupList() {
  const { user } = useAuth()
  const [createOpen, setCreateOpen] = useState(false)
  const [joinOpen, setJoinOpen] = useState(false)

  const classesQuery = useQuery({
    queryKey: ['classes', user?.id],
    queryFn: fetchClasses,
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const classes = classesQuery.data ?? []

  return (
    <Screen>
      <PageHeader
        title="Class groups"
        description="Share a timetable with your class. Attendance stays private to each student."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setJoinOpen(true)}>
              Join with a code
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              New group
            </Button>
          </div>
        }
      />
      <SetupNotice missing={missingSupabaseEnv} />

      {!supabaseEnv.isConfigured ? (
        <EmptyState
          icon={Users}
          title="Supabase is not connected"
          description="Add the two keys to the environment to load class groups."
        />
      ) : classesQuery.isPending ? (
        <Card>
          <p className="text-sm text-ink-muted">Loading class groups…</p>
        </Card>
      ) : classesQuery.error ? (
        <Card>
          <p className="text-sm text-danger">{friendlyError(classesQuery.error)}</p>
        </Card>
      ) : classes.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No class groups yet"
          description="Create a group to get an invite code, or join one with a code from a classmate. Joining always adds you as a member."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Create the first group
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {classes.map((group) => (
            <li key={group.id}>
              <Link
                to={`/groups/${group.id}`}
                className="block rounded-card border border-line bg-surface p-4 shadow-sm transition-colors hover:border-brand-300"
              >
                <p className="flex items-center gap-2 font-medium">
                  {group.name}
                  {group.created_by === user?.id ? <Badge tone="brand">Owner</Badge> : null}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {[group.department, group.division, group.semester_label]
                    .filter((part) => part.length > 0)
                    .join(' · ')}
                </p>
                <p className="mt-3 font-mono text-sm tracking-widest">{group.invite_code}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <CreateClassDialog open={createOpen} onClose={() => setCreateOpen(false)} />
      <JoinClassDialog open={joinOpen} onClose={() => setJoinOpen(false)} />
    </Screen>
  )
}

function GroupDetail({ classId }: { classId: string }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [code, setCode] = useState<string | null>(null)
  const [removing, setRemoving] = useState<ClassMemberRow | null>(null)

  const groupQuery = useQuery({
    queryKey: ['class', classId],
    queryFn: () => fetchClass(classId),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const membersQuery = useQuery({
    queryKey: ['class-members', classId],
    queryFn: () => fetchMemberDirectory(classId),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const group: ClassGroup | undefined = groupQuery.data
  const isOwner = !!group && group.created_by === user?.id
  const inviteCode = code ?? group?.invite_code ?? ''

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['class', classId] })
    await queryClient.invalidateQueries({ queryKey: ['class-members', classId] })
  }

  const rotate = useMutation({
    mutationFn: () => rotateInviteCode(classId),
    onSuccess: async (nextCode) => {
      setCode(nextCode)
      await queryClient.invalidateQueries({ queryKey: ['classes'] })
      toast({ tone: 'success', title: 'Invite code rotated' })
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not rotate the code',
        description: friendlyError(cause),
      })
    },
  })

  const changeRole = useMutation({
    mutationFn: (input: { userId: string; role: ClassRole }) =>
      setMemberRole(classId, input.userId, input.role),
    onSuccess: async () => {
      await refresh()
      toast({ tone: 'success', title: 'Role updated' })
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not change the role',
        description: friendlyError(cause),
      })
    },
  })

  const remove = useMutation({
    mutationFn: (memberId: string) => removeMember(classId, memberId),
    onSuccess: async () => {
      setRemoving(null)
      await refresh()
      toast({ tone: 'success', title: 'Member removed' })
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not remove the member',
        description: friendlyError(cause),
      })
    },
  })

  const leave = useMutation({
    mutationFn: () => leaveClass(classId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['classes'] })
      toast({ tone: 'success', title: 'You left the group' })
      navigate('/groups')
    },
    onError: (cause: unknown) => {
      toast({
        tone: 'error',
        title: 'Could not leave the group',
        description: friendlyError(cause),
      })
    },
  })

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode)
      toast({ tone: 'success', title: 'Invite code copied' })
    } catch {
      toast({ tone: 'error', title: 'Could not copy the code' })
    }
  }

  const columns: Column<ClassMemberRow>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (member) => (
        <span className="flex items-center gap-2">
          {member.full_name.length > 0 ? member.full_name : 'Unnamed student'}
          {member.user_id === user?.id ? <Badge>You</Badge> : null}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (member) => {
        const locked = !isOwner || member.role === 'owner'
        return locked ? (
          <Badge tone={member.role === 'owner' ? 'brand' : 'neutral'}>
            {roleLabels[member.role]}
          </Badge>
        ) : (
          <select
            aria-label={`Role for ${member.full_name || 'member'}`}
            className="h-9 rounded-lg border border-line bg-white px-2 text-sm"
            value={member.role}
            onChange={(event) =>
              changeRole.mutate({
                userId: member.user_id,
                role: event.target.value as ClassRole,
              })
            }
          >
            <option value="member">Member</option>
            <option value="editor">Editor</option>
          </select>
        )
      },
    },
    {
      key: 'joined',
      header: 'Joined',
      render: (member) => new Date(member.joined_at).toLocaleDateString(),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (member) =>
        isOwner && member.role !== 'owner' ? (
          <Button size="sm" variant="ghost" onClick={() => setRemoving(member)}>
            Remove
          </Button>
        ) : null,
    },
  ]

  if (!supabaseEnv.isConfigured) {
    return (
      <Screen>
        <PageHeader title="Class group" />
        <SetupNotice missing={missingSupabaseEnv} />
      </Screen>
    )
  }

  if (groupQuery.isPending) {
    return (
      <Screen>
        <PageHeader title="Class group" />
        <Card>
          <p className="text-sm text-ink-muted">Loading the group…</p>
        </Card>
      </Screen>
    )
  }

  if (groupQuery.error || !group) {
    return (
      <Screen>
        <PageHeader title="Class group" />
        <EmptyState
          icon={Users}
          title="Group not found"
          description="This group does not exist, or you are not a member."
          action={
            <Button variant="secondary" onClick={() => navigate('/groups')}>
              Back to groups
            </Button>
          }
        />
      </Screen>
    )
  }

  return (
    <Screen>
      <Link
        to="/groups"
        className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        All groups
      </Link>

      <PageHeader
        title={group.name}
        description={[group.college_name, group.department, group.division, group.semester_label]
          .filter((part) => part.length > 0)
          .join(' · ')}
        action={
          isOwner ? null : (
            <Button
              variant="danger"
              disabled={leave.isPending}
              onClick={() => leave.mutate()}
            >
              {leave.isPending ? 'Leaving…' : 'Leave group'}
            </Button>
          )
        }
      />

      <Card className="mb-4">
        <CardHeader
          title="Invite code"
          description="Share this code with your class. Anyone with the code joins as a member."
          action={
            isOwner ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={rotate.isPending}
                onClick={() => rotate.mutate()}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                New code
              </Button>
            ) : null
          }
        />
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded-lg border border-line bg-surface-muted px-3 py-2 font-mono text-base tracking-[0.3em]">
            {inviteCode}
          </code>
          <Button size="sm" variant="secondary" onClick={copyCode}>
            <Copy className="size-4" aria-hidden="true" />
            Copy
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Members"
          description="Owners and editors can edit the shared class timetable. Members can read it."
        />
        {membersQuery.isPending ? (
          <p className="text-sm text-ink-muted">Loading members…</p>
        ) : membersQuery.error ? (
          <p className="text-sm text-danger">{friendlyError(membersQuery.error)}</p>
        ) : (
          <Table
            columns={columns}
            rows={membersQuery.data ?? []}
            getRowId={(member) => member.user_id}
            caption={`${(membersQuery.data ?? []).length} member(s)`}
            emptyMessage="No members yet"
          />
        )}
      </Card>

      <Dialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove this member?"
        description={`${
          removing?.full_name || 'This member'
        } loses access to the shared class rows.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => removing && remove.mutate(removing.user_id)}
            >
              {remove.isPending ? 'Removing…' : 'Remove member'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">Their own attendance and timetable are not touched.</p>
      </Dialog>
    </Screen>
  )
}

export function GroupsPage() {
  const { id } = useParams()

  return id ? <GroupDetail classId={id} /> : <GroupList />
}

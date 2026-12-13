import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  FileText,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader, Screen } from '@/components/ui/PageHeader'
import { Progress } from '@/components/ui/Progress'
import { SetupNotice } from '@/components/ui/SetupNotice'
import { Table, type Column } from '@/components/ui/Table'
import { useToast } from '@/components/ui/toast-context'
import { friendlyError } from '@/lib/errors'
import { missingSupabaseEnv, supabaseEnv } from '@/lib/supabase'
import { useAuth } from '@/features/auth/auth-context'
import { fetchSemesters } from '@/features/semesters/api'
import { createSubject, fetchSubjects } from '@/features/subjects/api'
import { fetchSlots } from '@/features/timetable/api'
import { DAY_NAMES, toClock } from '@/features/timetable/validation'
import {
  confirmUploadSlots,
  discardUpload,
  mimeTypeOf,
  saveUpload,
  type ConfirmedSlotInput,
  type ExtractionMethod,
  type UploadRecord,
} from '@/features/timetableUpload/api'
import { parseTextPages, type TextPage } from '@/features/timetableUpload/layout'
import { ocrImages } from '@/features/timetableUpload/ocr'
import { deriveSubjectCode, matchSubject } from '@/features/timetableUpload/parse'
import {
  MAX_PAGES,
  readImage,
  readPdf,
  type FileRead,
} from '@/features/timetableUpload/readFile'
import {
  NEW_SUBJECT,
  problemCount,
  reviewIsReady,
  rowErrorText,
  type ReviewRow,
  type ReviewSubject,
} from '@/features/timetableUpload/review'

const PALETTE = ['#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#16A34A', '#0891B2']

type Phase = 'idle' | 'working' | 'review' | 'saving' | 'discarding' | 'saved'

function rowsFromPages(pages: TextPage[], subjects: ReviewSubject[]): ReviewRow[] {
  return parseTextPages(pages, () => crypto.randomUUID()).map((draft) => {
    const match = matchSubject(draft.subjectText, subjects)
    return {
      id: draft.id,
      dayOfWeek: draft.dayOfWeek === null ? '' : String(draft.dayOfWeek),
      startTime: draft.startTime,
      endTime: draft.endTime,
      subjectChoice: match.subject?.id ?? (draft.subjectText ? NEW_SUBJECT : ''),
      newSubjectName: match.subject ? '' : draft.subjectText,
      classroom: draft.classroom,
      confidence: draft.confidence,
      sourceLine: draft.sourceLine,
    }
  })
}

function emptyRow(): ReviewRow {
  return {
    id: crypto.randomUUID(),
    dayOfWeek: '',
    startTime: '09:00',
    endTime: '10:00',
    subjectChoice: '',
    newSubjectName: '',
    classroom: '',
    confidence: 0,
    sourceLine: '',
  }
}

function RawTextPanel({ pages }: { pages: TextPage[] }) {
  return (
    <Card className="mt-4">
      <details>
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
          <ChevronDown className="size-4 text-ink-muted" aria-hidden="true" />
          View extracted raw text
          <span className="font-normal text-ink-muted">
            ({pages.length} {pages.length === 1 ? 'page' : 'pages'})
          </span>
        </summary>
        <p className="mt-2 text-xs text-ink-muted">
          This is what the PDF text layer or OCR actually read. Use it to check why a row
          was missed.
        </p>
        <div className="mt-2 space-y-3">
          {pages.map((page) => (
            <div key={page.pageNumber}>
              <p className="text-xs font-semibold">Page {page.pageNumber}</p>
              <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface-muted/40 p-3 text-xs">
                {page.text.trim().length > 0
                  ? page.text
                  : 'No text was read from this page.'}
              </pre>
            </div>
          ))}
        </div>
      </details>
    </Card>
  )
}

function ReviewTable({
  rows,
  subjects,
  slots,
  onChange,
  onRemove,
}: {
  rows: ReviewRow[]
  subjects: ReviewSubject[]
  slots: { day_of_week: number; start_time: string; end_time: string }[]
  onChange: (id: string, patch: Partial<ReviewRow>) => void
  onRemove: (id: string) => void
}) {
  const codes = subjects.map((subject) => subject.code)

  const columns: Column<ReviewRow>[] = [
    {
      key: 'day',
      header: 'Day',
      render: (row) => (
        <select
          aria-label="Day"
          value={row.dayOfWeek}
          onChange={(event) => onChange(row.id, { dayOfWeek: event.target.value })}
          className="h-9 rounded-md border border-line bg-white px-2 text-sm"
        >
          <option value="">Pick</option>
          {DAY_NAMES.map((day, index) => (
            <option key={day} value={String(index)}>
              {day.slice(0, 3)}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: 'start',
      header: 'Start',
      render: (row) => (
        <input
          aria-label="Start time"
          type="time"
          value={row.startTime}
          onChange={(event) => onChange(row.id, { startTime: event.target.value })}
          className="h-9 w-28 rounded-md border border-line bg-white px-2 text-sm tabular-nums"
        />
      ),
    },
    {
      key: 'end',
      header: 'End',
      render: (row) => (
        <input
          aria-label="End time"
          type="time"
          value={row.endTime}
          onChange={(event) => onChange(row.id, { endTime: event.target.value })}
          className="h-9 w-28 rounded-md border border-line bg-white px-2 text-sm tabular-nums"
        />
      ),
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (row) => (
        <div className="min-w-40 space-y-1">
          <select
            aria-label="Subject"
            value={row.subjectChoice}
            onChange={(event) => onChange(row.id, { subjectChoice: event.target.value })}
            className="h-9 w-full rounded-md border border-line bg-white px-2 text-sm"
          >
            <option value="">Choose</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.code} — {subject.name}
              </option>
            ))}
            <option value={NEW_SUBJECT}>New subject…</option>
          </select>
          {row.subjectChoice === NEW_SUBJECT ? (
            <div className="space-y-1">
              <input
                aria-label="New subject name"
                value={row.newSubjectName}
                placeholder="Subject name"
                onChange={(event) =>
                  onChange(row.id, { newSubjectName: event.target.value })
                }
                className="h-9 w-full rounded-md border border-line bg-white px-2 text-sm"
              />
              <p className="text-xs text-ink-muted">
                Code {deriveSubjectCode(row.newSubjectName, codes) || '—'}
              </p>
            </div>
          ) : null}
          {row.sourceLine ? (
            <p
              className="max-w-56 truncate text-xs text-ink-muted"
              title={row.sourceLine}
            >
              Read: {row.sourceLine}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'room',
      header: 'Room',
      render: (row) => (
        <input
          aria-label="Room"
          value={row.classroom}
          placeholder="—"
          onChange={(event) => onChange(row.id, { classroom: event.target.value })}
          className="h-9 w-24 rounded-md border border-line bg-white px-2 text-sm"
        />
      ),
    },
    {
      key: 'confidence',
      header: 'Read',
      render: (row) =>
        row.confidence > 0 ? (
          <span className="whitespace-nowrap">
            <Badge tone={row.confidence >= 0.9 ? 'success' : 'warning'}>
              {Math.round(row.confidence * 100)}%
            </Badge>
          </span>
        ) : (
          <span className="text-xs text-ink-muted">By hand</span>
        ),
    },
    {
      key: 'problem',
      header: 'Check',
      render: (row) => {
        const problem = rowErrorText(row, rows, slots)
        return problem ? (
          <span className="text-xs text-danger">{problem}</span>
        ) : (
          <span className="text-xs text-success">OK</span>
        )
      },
    },
    {
      key: 'remove',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant="ghost"
          aria-label="Remove row"
          onClick={() => onRemove(row.id)}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      ),
    },
  ]

  return (
    <Table
      columns={columns}
      rows={rows}
      getRowId={(row) => row.id}
      emptyMessage="No rows yet. Use Add row manually to type a slot."
      caption="Every row is checked again when you save."
    />
  )
}

function UploadWorkspace({ semesterId }: { semesterId: string }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [phase, setPhase] = useState<Phase>('idle')
  const [percent, setPercent] = useState(0)
  const [progressMessage, setProgressMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [upload, setUpload] = useState<UploadRecord | null>(null)
  const [read, setRead] = useState<FileRead | null>(null)
  const [extracted, setExtracted] = useState<TextPage[]>([])
  const [method, setMethod] = useState<ExtractionMethod>('pdf_text')
  const [confirmed, setConfirmed] = useState(false)
  const [savedCount, setSavedCount] = useState(0)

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

  const subjects: ReviewSubject[] = useMemo(
    () =>
      (subjectsQuery.data ?? [])
        .filter((subject) => subject.archived_at === null)
        .map((subject) => ({
          id: subject.id,
          name: subject.name,
          code: subject.code,
          faculty_name: subject.faculty_name,
        })),
    [subjectsQuery.data],
  )

  const savedSlots = slotsQuery.data ?? []
  const problems = problemCount(rows, savedSlots)
  const ready = reviewIsReady(rows, savedSlots)
  const canSave =
    ready && confirmed && phase === 'review' && !slotsQuery.isPending && upload !== null

  const reset = () => {
    setPhase('idle')
    setPercent(0)
    setProgressMessage('')
    setRows([])
    setUpload(null)
    setRead(null)
    setExtracted([])
    setConfirmed(false)
    setError(null)
  }

  async function handleFile(file: File) {
    if (!user) return

    setError(null)
    setRows([])
    setUpload(null)
    setExtracted([])
    setConfirmed(false)
    setPhase('working')
    setPercent(2)
    setProgressMessage('Reading the file…')

    const type = mimeTypeOf(file)
    if (!type) {
      setPhase('idle')
      setError('Use a PDF, PNG, JPG or WebP file.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhase('idle')
      setError('The file is larger than 10 MB.')
      return
    }

    try {
      const result =
        type === 'application/pdf'
          ? await readPdf(file, (progress) => {
              setPercent(progress.percent)
              setProgressMessage(progress.message)
            })
          : readImage(file)

      const needsOcr = result.pages
        .filter((page) => page.image !== null)
        .map((page) => ({ pageNumber: page.pageNumber, image: page.image as Blob }))

      const ocrPages = new Map<number, TextPage>()
      let usedOcr = false

      if (needsOcr.length > 0) {
        const texts = await ocrImages(needsOcr, (progress) => {
          setPercent(60 + Math.round(progress.percent * 0.35))
          setProgressMessage(progress.message)
        })
        for (const item of texts) ocrPages.set(item.pageNumber, item)
        usedOcr = true
      }

      const pages: TextPage[] = result.pages.map(
        (page) =>
          ocrPages.get(page.pageNumber) ?? {
            pageNumber: page.pageNumber,
            text: page.text,
            items: page.items,
            width: page.width,
            height: page.height,
          },
      )

      const textPages = result.pages.filter(
        (page) => page.image === null && page.text.trim().length > 0,
      )
      const extractionMethod: ExtractionMethod =
        usedOcr && textPages.length > 0 ? 'hybrid' : usedOcr ? 'ocr' : 'pdf_text'

      const draftRows = rowsFromPages(pages, subjects)

      setRead(result)
      setExtracted(pages)
      setMethod(extractionMethod)
      setPercent(97)
      setProgressMessage('Saving the uploaded file…')

      const record = await saveUpload(user.id, semesterId, file, extractionMethod, {
        totalPages: result.totalPages,
        readPages: result.pages.length,
        skippedPages: result.skippedPages,
        method: extractionMethod,
        drafts: draftRows,
      })

      setUpload(record)
      setRows(draftRows)
      setPercent(100)
      setPhase('review')

      if (draftRows.length === 0) {
        toast({
          tone: 'warning',
          title: 'No rows were found automatically',
          description: 'The raw text is below. Use Add row manually to build the slots.',
        })
      }
    } catch (cause) {
      setPhase('idle')
      setError(friendlyError(cause))
    }
  }

  const updateRow = (id: string, patch: Partial<ReviewRow>) => {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    )
  }

  const removeRow = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id))
    setConfirmed(false)
  }

  const addRow = () => {
    setRows((current) => [...current, emptyRow()])
    setConfirmed(false)
  }

  async function handleDiscard() {
    if (phase === 'saving' || phase === 'discarding') return

    if (!upload) {
      reset()
      return
    }

    setPhase('discarding')
    setError(null)

    try {
      await discardUpload(upload)
      toast({
        tone: 'success',
        title: 'Upload discarded',
        description: 'The stored file was removed and the upload was marked discarded.',
      })
      reset()
    } catch (cause) {
      setPhase('review')
      toast({
        tone: 'error',
        title: 'Could not discard the upload',
        description: friendlyError(cause),
      })
    }
  }

  async function handleConfirm() {
    if (!user || !upload || !ready) return

    setPhase('saving')
    setError(null)

    try {
      const created: ReviewSubject[] = []
      const allCodes = subjects.map((subject) => subject.code)
      const resolved = new Map<string, ReviewSubject>()

      for (const row of rows) {
        if (row.subjectChoice !== NEW_SUBJECT) {
          const found = subjects.find((subject) => subject.id === row.subjectChoice)
          if (!found)
            throw new Error('One row points at a subject that no longer exists.')
          resolved.set(row.id, found)
          continue
        }

        const name = row.newSubjectName.trim()
        const code = deriveSubjectCode(name, [
          ...allCodes,
          ...created.map((row) => row.code),
        ])
        const subject = await createSubject(user.id, semesterId, {
          name,
          code,
          faculty_name: '',
          color_hex: PALETTE[created.length % PALETTE.length] ?? '#2563EB',
          custom_target_pct: null,
        })
        const createdSubject: ReviewSubject = {
          id: subject.id,
          name: subject.name,
          code: subject.code,
          faculty_name: subject.faculty_name,
        }
        created.push(createdSubject)
        allCodes.push(createdSubject.code)
        resolved.set(row.id, createdSubject)
      }

      const sequence = new Map<string, number>()
      const payload: ConfirmedSlotInput[] = rows.map((row) => {
        const subject = resolved.get(row.id)
        if (!subject) throw new Error('One row has no subject.')
        const day = Number(row.dayOfWeek)
        const key = `${day}-${subject.id}`
        const next = (sequence.get(key) ?? 0) + 1
        sequence.set(key, next)

        return {
          subjectId: subject.id,
          subjectName: subject.name,
          subjectCode: subject.code,
          facultyName: subject.faculty_name,
          dayOfWeek: day,
          startTime: toClock(row.startTime),
          endTime: toClock(row.endTime),
          classroom: row.classroom.trim(),
          lectureSequence: next,
        }
      })

      const saved = await confirmUploadSlots(upload.id, user.id, semesterId, payload)

      await queryClient.invalidateQueries({ queryKey: ['timetable', semesterId] })
      await queryClient.invalidateQueries({ queryKey: ['subjects', semesterId] })

      setSavedCount(saved.length)
      setPhase('saved')
      toast({
        tone: 'success',
        title: `${saved.length} slots saved`,
        description:
          created.length > 0 ? `${created.length} new subjects created.` : undefined,
      })
    } catch (cause) {
      setPhase('review')
      setError(friendlyError(cause))
    }
  }

  const busy = phase === 'working' || phase === 'saving' || phase === 'discarding'

  return (
    <>
      <PageHeader
        title="Timetable upload"
        description="PDF, image or screenshot. You check every row before it is saved."
        action={
          <Button variant="secondary" onClick={() => navigate('/timetable')}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to timetable
          </Button>
        }
      />
      <SetupNotice missing={missingSupabaseEnv} />

      {phase === 'saved' ? (
        <Card>
          <CardHeader
            title={`${savedCount} slots added to your timetable`}
            description="The file and its extraction are kept as provenance. Open the timetable to edit or remove a slot."
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigate('/timetable')}>
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Open timetable
            </Button>
            <Button variant="secondary" onClick={reset}>
              Upload another file
            </Button>
          </div>
        </Card>
      ) : null}

      {error ? (
        <Card className="mb-4">
          <p className="text-sm text-danger">{error}</p>
        </Card>
      ) : null}

      {phase === 'idle' ? (
        <Card>
          <CardHeader
            title="Choose a timetable file"
            description={`PDF, PNG, JPG or WebP, up to 10 MB and ${MAX_PAGES} pages. A scanned page is read with OCR on this device; nothing is sent anywhere else.`}
          />
          <label
            htmlFor="timetable-file"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line bg-surface-muted/40 px-6 py-10 text-center hover:border-brand-500"
          >
            <FileText className="size-6 text-ink-muted" aria-hidden="true" />
            <span className="text-sm font-medium">Choose a file</span>
            <span className="text-xs text-ink-muted">
              Your timetable is not saved until you confirm the rows.
            </span>
            <input
              id="timetable-file"
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void handleFile(file)
              }}
            />
          </label>
          <p className="mt-3 text-xs text-ink-muted">
            A text PDF is read directly. A scan or a photo needs OCR, which is slower and
            is loaded only for that file. Grid timetables (days across the top, times down
            the side) are read from the position of each word.
          </p>
        </Card>
      ) : null}

      {busy ? (
        <Card>
          <CardHeader
            title={
              phase === 'saving'
                ? 'Saving the rows…'
                : phase === 'discarding'
                  ? 'Discarding the upload…'
                  : 'Reading the file…'
            }
            description={progressMessage || 'This can take a moment for a scan.'}
          />
          {phase === 'discarding' ? null : (
            <>
              <Progress value={percent} label="Upload progress" />
              <p className="mt-2 text-xs text-ink-muted tabular-nums">{percent}%</p>
            </>
          )}
        </Card>
      ) : null}

      {phase === 'review' || phase === 'saving' ? (
        <>
          <Card className="mb-4">
            <CardHeader
              title="Check every row, then confirm"
              description="Fix a day, time, subject or room. Delete a row you do not need. Nothing is saved to your timetable before you press Save."
              action={
                <Button size="sm" variant="secondary" onClick={addRow}>
                  <Plus className="size-4" aria-hidden="true" />
                  Add row manually
                </Button>
              }
            />
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Badge tone="brand">{rows.length} rows</Badge>
              {read ? (
                <span>
                  {read.pages.length} of {read.totalPages} pages read
                  {read.skippedPages > 0
                    ? `, ${read.skippedPages} skipped after the ${MAX_PAGES}-page limit`
                    : ''}
                </span>
              ) : null}
              <span>
                {method === 'pdf_text'
                  ? 'PDF text layer'
                  : method === 'ocr'
                    ? 'OCR on this device'
                    : 'PDF text and OCR'}
              </span>
              {upload ? <span className="font-mono">{upload.file_name}</span> : null}
            </div>
            {rows.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">
                No rows were found in this file. The raw text is below. Use Add row
                manually to type each slot, then confirm.
              </p>
            ) : problems > 0 ? (
              <p className="mt-2 text-sm text-danger">
                {problems} {problems === 1 ? 'row needs' : 'rows need'} attention before
                saving.
              </p>
            ) : (
              <p className="mt-2 text-sm text-success">Every row is valid.</p>
            )}
          </Card>

          <ReviewTable
            rows={rows}
            subjects={subjects}
            slots={savedSlots}
            onChange={updateRow}
            onRemove={removeRow}
          />

          <Card className="mt-4">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>
                I checked these rows. Save them to my timetable.
                {rows.some((row) => row.subjectChoice === NEW_SUBJECT)
                  ? ' New subjects will be created with the codes shown.'
                  : ''}
              </span>
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void handleConfirm()} disabled={!canSave}>
                <Upload className="size-4" aria-hidden="true" />
                Save {rows.length} slots
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleDiscard()}
                disabled={phase === 'saving'}
              >
                Discard
              </Button>
            </div>
            {!confirmed ? (
              <p className="mt-2 text-xs text-ink-muted">
                Tick the box to enable saving.
              </p>
            ) : null}
            <p className="mt-2 text-xs text-ink-muted">
              Discard removes the stored file and marks this upload discarded. No slot is
              written to your timetable.
            </p>
          </Card>

          <p className="mt-3 text-xs text-ink-muted">
            A slot that overlaps a saved slot is refused, so the review stops before
            anything is written.
          </p>
        </>
      ) : null}

      {extracted.length > 0 ? <RawTextPanel pages={extracted} /> : null}
    </>
  )
}

export function TimetableUploadPage() {
  const navigate = useNavigate()
  const { user, profile, status } = useAuth()

  const semestersQuery = useQuery({
    queryKey: ['semesters', user?.id],
    queryFn: async () => (user ? fetchSemesters(user.id) : []),
    enabled: supabaseEnv.isConfigured && !!user,
  })

  const activeSemesterId = profile?.current_semester_id ?? null

  if (!supabaseEnv.isConfigured) {
    return (
      <Screen>
        <PageHeader title="Timetable upload" description="PDF, image or screenshot." />
        <SetupNotice missing={missingSupabaseEnv} />
        <EmptyState
          icon={Upload}
          title="Supabase is not connected"
          description="Add the two keys to the environment to use the upload."
        />
      </Screen>
    )
  }

  if (status === 'loading' || semestersQuery.isPending) {
    return (
      <Screen>
        <PageHeader title="Timetable upload" description="PDF, image or screenshot." />
        <Card>
          <p className="text-sm text-ink-muted">Loading…</p>
        </Card>
      </Screen>
    )
  }

  if (!activeSemesterId) {
    return (
      <Screen>
        <PageHeader title="Timetable upload" description="PDF, image or screenshot." />
        <EmptyState
          icon={Upload}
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
      <UploadWorkspace semesterId={activeSemesterId} />
    </Screen>
  )
}

import { getSupabase } from '@/lib/supabase'
import type { TimetableSlot } from '@/features/timetable/types'

export type ExtractionMethod = 'pdf_text' | 'ocr' | 'hybrid'

export type UploadRecord = {
  id: string
  user_id: string
  semester_id: string | null
  class_id: string | null
  storage_path: string
  file_name: string
  mime_type: string
  file_size_bytes: number
  extraction_method: ExtractionMethod
  status: 'pending_review' | 'confirmed' | 'discarded'
  raw_extracted_json: unknown
  created_at: string
  confirmed_at: string | null
}

export type ConfirmedSlotInput = {
  subjectId: string
  subjectName: string
  subjectCode: string
  facultyName: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  lectureSequence: number
}

const ALLOWED_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const

export function mimeTypeOf(file: File): (typeof ALLOWED_TYPES)[number] | null {
  if ((ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return file.type as (typeof ALLOWED_TYPES)[number]
  }

  // Some phones report no type for a photo or a screenshot.
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'pdf') return 'application/pdf'
  if (extension === 'png') return 'image/png'
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  if (extension === 'webp') return 'image/webp'
  return null
}

/**
 * Stores the file in the private bucket, then writes the provenance row. The
 * file path always starts with the user id, which the storage rules check.
 */
export async function saveUpload(
  userId: string,
  semesterId: string,
  file: File,
  method: ExtractionMethod,
  rawExtracted: unknown,
): Promise<UploadRecord> {
  const mimeType = mimeTypeOf(file)
  if (!mimeType) {
    throw new Error('Use a PDF, PNG, JPG or WebP file.')
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('The file is larger than 10 MB.')
  }

  const supabase = getSupabase()
  const extension = file.name.split('.').pop()?.toLowerCase() || 'bin'
  const storagePath = `${userId}/${crypto.randomUUID()}.${extension}`

  const { error: uploadError } = await supabase.storage
    .from('timetable-uploads')
    .upload(storagePath, file, { contentType: mimeType, upsert: false })

  if (uploadError) throw uploadError

  const { data, error } = await supabase
    .from('timetable_uploads')
    .insert({
      user_id: userId,
      semester_id: semesterId,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: mimeType,
      file_size_bytes: file.size,
      extraction_method: method,
      status: 'pending_review',
      raw_extracted_json: rawExtracted,
    })
    .select('*')
    .single()

  if (error) throw error
  return data as UploadRecord
}

/**
 * Discard removes the stored file first, then marks the row `discarded`, so a
 * cancelled upload leaves neither an orphan file nor a `pending_review` row.
 * A file that is already gone is not an error: the row still needs the mark.
 */
export async function discardUpload(
  upload: Pick<UploadRecord, 'id' | 'storage_path'>,
): Promise<void> {
  const supabase = getSupabase()

  const { error: storageError } = await supabase.storage
    .from('timetable-uploads')
    .remove([upload.storage_path])

  if (storageError && !/not\s*found/i.test(storageError.message)) {
    throw storageError
  }

  const { error } = await supabase
    .from('timetable_uploads')
    .update({ status: 'discarded' })
    .eq('id', upload.id)

  if (error) throw error
}

/**
 * The only path that writes timetable slots from an upload, and it runs after
 * the user confirms the review table.
 */
export async function confirmUploadSlots(
  uploadId: string,
  userId: string,
  semesterId: string,
  slots: ConfirmedSlotInput[],
): Promise<TimetableSlot[]> {
  const supabase = getSupabase()

  const { data, error } = await supabase
    .from('timetables')
    .insert(
      slots.map((slot) => ({
        user_id: userId,
        semester_id: semesterId,
        subject_id: slot.subjectId,
        subject_name_snapshot: slot.subjectName,
        subject_code_snapshot: slot.subjectCode,
        faculty_name: slot.facultyName,
        day_of_week: slot.dayOfWeek,
        start_time: slot.startTime,
        end_time: slot.endTime,
        classroom: slot.classroom.length > 0 ? slot.classroom : null,
        lecture_sequence: slot.lectureSequence,
      })),
    )
    .select('*')

  if (error) throw error

  const { error: markError } = await supabase
    .from('timetable_uploads')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
    .eq('id', uploadId)

  if (markError) throw markError

  return (data ?? []) as TimetableSlot[]
}

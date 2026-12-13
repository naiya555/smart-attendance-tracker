/**
 * OCR fallback. One Tesseract worker is shared by all pages of a file, the
 * pages are read one after another, and the worker is always terminated in
 * `finally`, even when a page fails. The worker is only created when a page
 * really needs OCR, so the text path never downloads Tesseract.
 */

import type { PositionedText } from '@/features/timetableUpload/layout'

export type OcrProgress = {
  page: number
  totalPages: number
  /** 0–100 across all pages. */
  percent: number
  message: string
}

export type OcrPage = {
  pageNumber: number
  text: string
  items: PositionedText[]
  width: number
  height: number
}

export async function ocrImages(
  images: { pageNumber: number; image: Blob }[],
  onProgress: (progress: OcrProgress) => void,
): Promise<OcrPage[]> {
  if (images.length === 0) return []

  const { createWorker } = await import('tesseract.js')
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null
  let currentPage = 0
  let pageProgress = 0

  const report = (message: string) => {
    const done = currentPage - 1 + pageProgress
    onProgress({
      page: currentPage,
      totalPages: images.length,
      percent: Math.round((done / images.length) * 100),
      message,
    })
  }

  try {
    report('Loading the OCR engine…')
    worker = await createWorker('eng', 1, {
      logger: (entry) => {
        pageProgress = typeof entry.progress === 'number' ? entry.progress : 0
        report(`Reading page ${Math.max(1, currentPage)} of ${images.length}…`)
      },
    })

    const results: OcrPage[] = []

    for (const [index, item] of images.entries()) {
      currentPage = index + 1
      pageProgress = 0
      report(`Reading page ${currentPage} of ${images.length} with OCR…`)

      // Blocks give every word a box, which a grid timetable needs.
      const result = await worker.recognize(item.image, {}, { blocks: true })
      const items: PositionedText[] = []
      let width = 0
      let height = 0

      for (const block of result.data.blocks ?? []) {
        for (const paragraph of block.paragraphs ?? []) {
          for (const line of paragraph.lines ?? []) {
            for (const word of line.words ?? []) {
              const text = word.text.trim()
              if (text.length === 0) continue

              const { x0, y0, x1, y1 } = word.bbox
              if (![x0, y0, x1, y1].every((value) => Number.isFinite(value))) continue

              items.push({
                text,
                x: x0,
                y: y0,
                width: Math.max(1, x1 - x0),
                height: Math.max(1, y1 - y0),
              })
              width = Math.max(width, x1)
              height = Math.max(height, y1)
            }
          }
        }
      }

      results.push({
        pageNumber: item.pageNumber,
        text: result.data.text,
        items,
        width,
        height,
      })
    }

    return results
  } finally {
    // Always stop the worker, including on a failed page, so it never stays
    // alive in the background holding a blob URL.
    await worker?.terminate()
  }
}

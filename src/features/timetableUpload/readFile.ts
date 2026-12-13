import type { PDFPageProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PositionedText } from '@/features/timetableUpload/layout'

/** The roadmap's limit: a timetable longer than this is cut, and the user is told. */
export const MAX_PAGES = 10

export type ReadProgress = {
  stage: 'reading' | 'ocr'
  message: string
  /** 0–100 for the whole file. */
  percent: number
}

export type ReadPage = {
  pageNumber: number
  text: string
  /** A rendered page that needs OCR, or the uploaded image itself. */
  image: Blob | null
  /** Text items with positions, so a grid timetable can be read. */
  items: PositionedText[]
  width: number
  height: number
}

export type FileRead = {
  pages: ReadPage[]
  totalPages: number
  skippedPages: number
  /** True when at least one page had too little text to be a real PDF text layer. */
  needsOcr: boolean
}

const MIN_TEXT_CHARS = 40

async function renderPageToBlob(page: PDFPageProxy): Promise<Blob | null> {
  const viewport = page.getViewport({ scale: 2 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)

  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw the PDF page.')

  await page.render({ canvas, canvasContext: context, viewport }).promise

  return await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}

export async function readPdf(
  file: File,
  onProgress: (progress: ReadProgress) => void,
): Promise<FileRead> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

  onProgress({ stage: 'reading', message: 'Opening the PDF…', percent: 5 })

  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  const document_ = await loadingTask.promise
  const totalPages = document_.numPages
  const pageCount = Math.min(totalPages, MAX_PAGES)
  const pages: ReadPage[] = []
  let needsOcr = false

  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      onProgress({
        stage: 'reading',
        message: `Reading page ${pageNumber} of ${pageCount}…`,
        percent: 5 + Math.round((pageNumber / pageCount) * 55),
      })

      const page = await document_.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()

      let text = ''
      const items: PositionedText[] = []

      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str
        text += item.hasEOL ? '\n' : ' '

        const itemText = item.str.trim()
        if (itemText.length === 0) continue

        const transform = item.transform
        const rawHeight = typeof item.height === 'number' ? item.height : 0
        const rawWidth = typeof item.width === 'number' ? item.width : 0
        const x = transform[4] ?? 0
        const bottom = transform[5] ?? 0

        items.push({
          text: itemText,
          // PDF coordinates start at the bottom left; the grid reader starts
          // at the top left, like OCR boxes.
          y: viewport.height - bottom - Math.abs(rawHeight),
          x,
          width: Math.abs(rawWidth),
          height: Math.max(4, Math.abs(rawHeight)),
        })
      }

      const compact = text.replace(/\s/g, '')
      const scanned = compact.length < MIN_TEXT_CHARS
      let image: Blob | null = null

      if (scanned) {
        needsOcr = true
        image = await renderPageToBlob(page)
      }

      pages.push({
        pageNumber,
        text,
        image,
        items,
        width: viewport.width,
        height: viewport.height,
      })
      page.cleanup()
    }
  } finally {
    // v6 destroys the worker through the loading task.
    await loadingTask.destroy()
  }

  return {
    pages,
    totalPages,
    skippedPages: Math.max(0, totalPages - pageCount),
    needsOcr,
  }
}

export function readImage(file: File): FileRead {
  return {
    pages: [
      {
        pageNumber: 1,
        text: '',
        image: file,
        items: [],
        width: 0,
        height: 0,
      },
    ],
    totalPages: 1,
    skippedPages: 0,
    needsOcr: true,
  }
}

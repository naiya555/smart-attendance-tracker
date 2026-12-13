/**
 * OCR fallback. One Tesseract worker is shared by all pages of a file, the
 * pages are read one after another, and the worker is always terminated in
 * `finally`, even when a page fails. The worker is only created when a page
 * really needs OCR, so the text path never downloads Tesseract.
 */

export type OcrProgress = {
  page: number
  totalPages: number
  /** 0–100 across all pages. */
  percent: number
  message: string
}

export async function ocrImages(
  images: { pageNumber: number; image: Blob }[],
  onProgress: (progress: OcrProgress) => void,
): Promise<{ pageNumber: number; text: string }[]> {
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

    const results: { pageNumber: number; text: string }[] = []

    for (const [index, item] of images.entries()) {
      currentPage = index + 1
      pageProgress = 0
      report(`Reading page ${currentPage} of ${images.length} with OCR…`)

      const result = await worker.recognize(item.image)
      results.push({ pageNumber: item.pageNumber, text: result.data.text })
    }

    return results
  } finally {
    // Always stop the worker, including on a failed page, so it never stays
    // alive in the background holding a blob URL.
    await worker?.terminate()
  }
}

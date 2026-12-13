/**
 * Reads a timetable that is laid out as a grid, from positioned text.
 *
 * A PDF gives every text item an x/y position, and OCR gives every word a
 * bounding box, so the same rules work for both:
 * - a header line with three or more day names gives the day columns;
 * - a line with two or more clock ranges gives time columns (transposed grid);
 * - otherwise, clock ranges down one column label the rows, and the text in
 *   each day column is the subject for that row.
 *
 * When the page does not look like a grid, the plain line parser is used.
 * Nothing here writes to the database.
 */

import {
  parseDayWord,
  parseTimetableText,
  splitRoom,
  timeRangesIn,
  type DraftRow,
  type TimedRange,
} from './parse'

export type PositionedText = {
  text: string
  /** Left edge. */
  x: number
  /** Top edge, so 0 is the top of the page. */
  y: number
  width: number
  height: number
}

export type TextPage = {
  pageNumber: number
  text: string
  items: PositionedText[]
  width: number
  height: number
}

type Word = {
  text: string
  x: number
  y: number
  width: number
  height: number
}

type Line = {
  y: number
  height: number
  words: Word[]
  text: string
}

type DayColumn = { day: number; center: number }
type TimeColumn = { startTime: string; endTime: string; center: number }

const BREAK_LINE = /^(lunch|break|recess|interval|tea|short break)\b/i

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Splits one PDF text item into words and spreads its box over them, because
 * PDF.js reports one box for a whole run of text. OCR already gives one box
 * per word, so that path stays exact.
 */
function wordsOf(item: PositionedText): Word[] {
  const parts = item.text.split(/\s+/).filter((part) => part.length > 0)
  if (parts.length === 0) return []
  if (parts.length === 1) {
    return [
      {
        text: parts[0] ?? '',
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
      },
    ]
  }

  const total = parts.join(' ').length
  const words: Word[] = []
  let offset = 0
  for (const part of parts) {
    words.push({
      text: part,
      x: item.x + (item.width * offset) / total,
      width: (item.width * part.length) / total,
      y: item.y,
      height: item.height,
    })
    offset += part.length + 1
  }
  return words
}

function toLines(items: PositionedText[]): Line[] {
  const sorted = items
    .filter((item) => item.text.trim().length > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const groups: PositionedText[][] = []
  for (const item of sorted) {
    const center = item.y + item.height / 2
    const last = groups[groups.length - 1]
    const first = last?.[0]

    if (last && first) {
      const lineCenter = first.y + first.height / 2
      const tolerance = Math.max(
        3,
        Math.min(12, Math.max(item.height, first.height) * 0.6),
      )
      if (Math.abs(center - lineCenter) <= tolerance) {
        last.push(item)
        continue
      }
    }

    groups.push([item])
  }

  return groups
    .map((group) => {
      const ordered = [...group].sort((a, b) => a.x - b.x)
      const words = ordered.flatMap(wordsOf)
      return {
        y: Math.min(...ordered.map((item) => item.y)),
        height: Math.max(...ordered.map((item) => item.height)),
        words,
        text: normalize(words.map((word) => word.text).join(' ')),
      }
    })
    .sort((a, b) => a.y - b.y)
}

/** The x position of a character offset inside a line. */
function xAt(line: Line, offset: number): number {
  const target = Math.max(0, Math.min(line.text.length, offset))
  let cursor = 0

  for (const word of line.words) {
    if (target <= cursor + word.text.length) {
      const local = (target - cursor) / Math.max(1, word.text.length)
      return word.x + word.width * Math.min(1, Math.max(0, local))
    }
    cursor += word.text.length + 1
  }

  const last = line.words[line.words.length - 1]
  return last ? last.x + last.width : 0
}

function dayColumnsOf(line: Line): DayColumn[] {
  const columns: DayColumn[] = []
  for (const word of line.words) {
    const day = parseDayWord(word.text)
    if (day === null) continue
    if (columns.some((column) => column.day === day)) continue
    columns.push({ day, center: word.x + word.width / 2 })
  }
  return columns.length >= 3 ? columns.sort((a, b) => a.center - b.center) : []
}

function timeColumnsOf(line: Line): TimeColumn[] {
  const ranges = timeRangesIn(line.text)
  if (ranges.length < 2) return []

  const columns = ranges.map((range) => ({
    startTime: range.startTime,
    endTime: range.endTime,
    center: xAt(line, range.index + range.length / 2),
  }))
  const unique = new Set(columns.map((column) => `${column.startTime}-${column.endTime}`))
  return unique.size >= 2 ? columns.sort((a, b) => a.center - b.center) : []
}

function columnBounds(
  centers: number[],
  index: number,
  pageWidth: number,
): { from: number; to: number } {
  const center = centers[index] ?? 0
  // The first and last columns stop half a gap past their header word, so a
  // clock label in the left margin is not read as part of the first column.
  const gap =
    centers.length > 1 ? (centers[1] ?? center) - (centers[0] ?? center) : pageWidth
  const half = Math.max(12, Math.abs(gap) / 2)

  const prev =
    index === 0 ? Math.max(0, center - half) : ((centers[index - 1] ?? 0) + center) / 2
  const next =
    index === centers.length - 1
      ? Math.min(pageWidth, center + half)
      : (center + (centers[index + 1] ?? pageWidth)) / 2
  return { from: prev, to: next }
}

function wordsIn(
  words: Word[],
  from: number,
  to: number,
  top: number,
  bottom: number,
  skip: (word: Word) => boolean,
): Word[] {
  return words
    .filter((word) => {
      const center = word.x + word.width / 2
      const middle = word.y + word.height / 2
      return (
        center >= from && center < to && middle > top && middle < bottom && !skip(word)
      )
    })
    .sort((a, b) => a.y - b.y || a.x - b.x)
}

function cellText(
  words: Word[],
  from: number,
  to: number,
  top: number,
  bottom: number,
  skip: (word: Word) => boolean,
): string {
  return normalize(
    wordsIn(words, from, to, top, bottom, skip)
      .map((word) => word.text)
      .join(' '),
  )
}

function isBreak(text: string): boolean {
  return BREAK_LINE.test(text) || text.length === 0
}

function rowFromCell(
  makeId: () => string,
  day: number,
  startTime: string,
  endTime: string,
  text: string,
  sourceLine: string,
): DraftRow | null {
  if (isBreak(text)) return null
  const split = splitRoom(text)
  const subjectText = split.subjectText.slice(0, 80)

  let confidence = 0.5
  if (subjectText.length > 0) confidence += 0.3
  if (day >= 0) confidence += 0.1

  return {
    id: makeId(),
    dayOfWeek: day,
    startTime,
    endTime,
    subjectText,
    classroom: split.classroom,
    confidence: Math.min(1, Number(confidence.toFixed(2))),
    sourceLine: sourceLine.slice(0, 200),
  }
}

function rowKey(row: DraftRow): string {
  return `${row.dayOfWeek ?? 'x'}-${row.startTime}-${row.endTime}`
}

/** Keeps one row per day and time, and prefers the one that names a subject. */
function mergeRows(rows: DraftRow[]): DraftRow[] {
  const kept = new Map<string, DraftRow>()
  for (const row of rows) {
    const key = rowKey(row)
    const existing = kept.get(key)
    if (!existing || (existing.subjectText.length === 0 && row.subjectText.length > 0)) {
      kept.set(key, row)
    }
  }
  return [...kept.values()]
}

function dayGridRows(
  lines: Line[],
  headerIndex: number,
  pageWidth: number,
  makeId: () => string,
): DraftRow[] {
  const header = lines[headerIndex]
  if (!header) return []

  const dayColumns = dayColumnsOf(header)
  const centers = dayColumns.map((column) => column.center)
  const rows: DraftRow[] = []
  const headerLine = header

  const skipDayHeader = (word: Word) => parseDayWord(word.text) !== null
  const isInsideDayColumn = (x: number) =>
    centers.some((_center, index) => {
      const bounds = columnBounds(centers, index, pageWidth)
      return x >= bounds.from && x < bounds.to
    })

  // Pass 1: a cell that holds its own clock range, for example "9-10 Maths".
  for (const line of lines.slice(headerIndex + 1)) {
    for (const [index, column] of dayColumns.entries()) {
      const bounds = columnBounds(centers, index, pageWidth)
      // Only the words on this line, so a cell is read line by line.
      const text = cellText(
        line.words,
        bounds.from,
        bounds.to,
        line.y - 1,
        line.y + line.height + 1,
        skipDayHeader,
      )

      for (const range of timeRangesIn(text)) {
        const after = normalize(text.slice(range.index + range.length))
        const before = normalize(text.slice(0, range.index))
        const subject = after.length > 0 ? after : before
        const row = rowFromCell(
          makeId,
          column.day,
          range.startTime,
          range.endTime,
          subject,
          line.text,
        )
        if (row) rows.push(row)
      }
    }
  }

  // Pass 2: clock ranges down one column label the rows, and each day column
  // holds only the subject, or nothing.
  type Label = { line: Line; range: TimedRange }
  const labels = lines
    .slice(headerIndex + 1)
    .map((line): Label | null => {
      const range = timeRangesIn(line.text)[0]
      if (!range) return null
      const x = xAt(line, range.index + range.length / 2)
      if (isInsideDayColumn(x)) return null
      return { line, range }
    })
    .filter((value): value is Label => value !== null)

  const allWords = lines.flatMap((line) => line.words)
  const skipHeaderWords = (word: Word) =>
    headerLine.words.includes(word) || parseDayWord(word.text) !== null

  for (const [index, label] of labels.entries()) {
    const prev = labels[index - 1]
    const next = labels[index + 1]
    const top = prev
      ? (prev.line.y + prev.line.height + label.line.y) / 2
      : headerLine.y + headerLine.height
    const bottom = next
      ? (label.line.y + label.line.height + next.line.y) / 2
      : Number.POSITIVE_INFINITY

    for (const [columnIndex, column] of dayColumns.entries()) {
      const bounds = columnBounds(centers, columnIndex, pageWidth)
      const text = cellText(
        allWords,
        bounds.from,
        bounds.to,
        top,
        bottom,
        skipHeaderWords,
      )
      const row = rowFromCell(
        makeId,
        column.day,
        label.range.startTime,
        label.range.endTime,
        text,
        text,
      )
      if (row) rows.push(row)
    }
  }

  return mergeRows(rows)
}

function transposedRows(
  lines: Line[],
  headerIndex: number,
  pageWidth: number,
  makeId: () => string,
): DraftRow[] {
  const header = lines[headerIndex]
  if (!header) return []

  const timeColumns = timeColumnsOf(header)
  const centers = timeColumns.map((column) => column.center)

  const dayLines = lines.slice(headerIndex + 1).filter((line) => {
    const first = line.words[0]
    return first ? parseDayWord(first.text) !== null : false
  })

  const rows: DraftRow[] = []
  const allWords = lines.flatMap((line) => line.words)
  const skipHeaderWords = (word: Word) =>
    header.words.includes(word) || parseDayWord(word.text) !== null

  for (const [index, dayLine] of dayLines.entries()) {
    const dayWord = dayLine.words[0]
    const day = dayWord ? parseDayWord(dayWord.text) : null
    if (day === null) continue

    const prev = dayLines[index - 1]
    const next = dayLines[index + 1]
    const top = prev ? (prev.y + prev.height + dayLine.y) / 2 : header.y + header.height
    const bottom = next
      ? (dayLine.y + dayLine.height + next.y) / 2
      : Number.POSITIVE_INFINITY

    for (const [columnIndex, column] of timeColumns.entries()) {
      const bounds = columnBounds(centers, columnIndex, pageWidth)
      const text = cellText(
        allWords,
        bounds.from,
        bounds.to,
        top,
        bottom,
        skipHeaderWords,
      )
      const row = rowFromCell(
        makeId,
        day,
        column.startTime,
        column.endTime,
        text,
        `${dayLine.text} ${text}`,
      )
      if (row) rows.push(row)
    }
  }

  return mergeRows(rows)
}

/**
 * Grid rows when the page looks like a grid. An empty result means the page is
 * not a grid, so the caller can fall back to `parseTimetableText`.
 */
export function parsePositionedText(
  items: PositionedText[],
  pageWidth: number,
  makeId: () => string,
): DraftRow[] {
  if (items.length === 0) return []

  const lines = toLines(items)
  const width =
    pageWidth > 0 ? pageWidth : Math.max(...items.map((item) => item.x + item.width))

  const headerIndex = lines.findIndex((line) => dayColumnsOf(line).length > 0)
  if (headerIndex !== -1) return dayGridRows(lines, headerIndex, width, makeId)

  const timeHeaderIndex = lines.findIndex((line) => timeColumnsOf(line).length > 0)
  if (timeHeaderIndex !== -1) return transposedRows(lines, timeHeaderIndex, width, makeId)

  return []
}

/**
 * Every page read as a grid first. A page that reads as a grid is not read
 * again as plain lines, because the header row of a grid would become a
 * lecture with no day. A page that is not a grid falls back to plain lines.
 */
export function parseTextPages(pages: TextPage[], makeId: () => string): DraftRow[] {
  const rows: DraftRow[] = []

  for (const page of pages) {
    const grid = parsePositionedText(page.items, page.width, makeId)
    if (grid.length > 0) {
      rows.push(...grid)
      continue
    }
    rows.push(...parseTimetableText(page.text, makeId))
  }

  return rows
}

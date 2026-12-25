export interface ExtractedSheet {
  sheetId: string
  title: string
  rows: string[][]
}

const getCsrfToken = (): string => {
  const match = /(?:^|;\s*)_csrf_token=([^;]+)/.exec(document.cookie)
  return match ? decodeURIComponent(match[1]) : ''
}

const cellValueToString = (cell: unknown): string => {
  if (cell === null || cell === undefined) return ''
  if (typeof cell === 'string') return cell
  if (typeof cell === 'number' || typeof cell === 'boolean') return String(cell)
  if (Array.isArray(cell)) {
    return cell.map(cellValueToString).filter(Boolean).join('')
  }
  if (typeof cell === 'object') {
    const obj = cell as Record<string, unknown>
    if (typeof obj['text'] === 'string') return obj['text']
    if (typeof obj['value'] === 'string' || typeof obj['value'] === 'number') {
      return String(obj['value'])
    }
    if (Array.isArray(obj['segment'])) {
      return (obj['segment'] as Array<Record<string, unknown>>)
        .map(s => (typeof s['text'] === 'string' ? s['text'] : ''))
        .join('')
    }
    if (typeof obj['link'] === 'string') {
      const label = typeof obj['text'] === 'string' ? obj['text'] : obj['link']
      return `[${label}](${obj['link']})`
    }
  }
  return ''
}

const detectSpreadsheetToken = (): string | null => {
  const urlMatch = /\/sheets?\/([A-Za-z0-9]+)/.exec(window.location.pathname)
  if (urlMatch?.[1]) return urlMatch[1]

  // Check embedded wiki sheet globals
  const win = window as unknown as Record<string, unknown>
  const sheetObj = win['sheet'] ?? win['SheetApp'] ?? win['DATA']
  if (sheetObj && typeof sheetObj === 'object') {
    try {
      const text = JSON.stringify(sheetObj)
      const m = /"spreadsheetToken"\s*:\s*"([A-Za-z0-9]+)"|"token"\s*:\s*"([A-Za-z0-9]{15,})"/.exec(
        text,
      )
      if (m?.[1] || m?.[2]) return m[1] || m[2] || null
    } catch {
      // ignore circular structure
    }
  }
  return null
}

/**
 * Trim completely empty trailing rows and columns from a 2D sheet matrix.
 */
const trimMatrix = (matrix: string[][]): string[][] => {
  let maxRow = -1
  let maxCol = -1
  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    for (let c = 0; c < row.length; c++) {
      if ((row[c] ?? '').trim() !== '') {
        if (r > maxRow) maxRow = r
        if (c > maxCol) maxCol = c
      }
    }
  }
  if (maxRow < 0 || maxCol < 0) return []
  return matrix
    .slice(0, maxRow + 1)
    .map(row =>
      Array.from({ length: maxCol + 1 }, (_, c) => (row[c] ?? '').trim()),
    )
}

/**
 * Extract Feishu spreadsheet data from the current browser session.
 * Uses Feishu web API first, falling back to DOM table extraction if available.
 */
export const extractLarkSheets = async (): Promise<{
  title: string
  sheets: ExtractedSheet[]
}> => {
  const title =
    document.title.replace(/\s*[-–|]\s*(飞书云文档|飞书表格|Feishu|Lark).*$/i, '').trim() ||
    'Feishu-Sheet'

  const token = detectSpreadsheetToken()
  const origin = window.location.origin
  const sheets: ExtractedSheet[] = []

  if (token) {
    try {
      const metaRes = await fetch(
        `${origin}/space/api/v3/sheet/client_vars?token=${encodeURIComponent(token)}`,
        {
          method: 'GET',
          credentials: 'include',
          headers: {
            'X-Csrftoken': getCsrfToken(),
          },
        },
      )
      if (metaRes.ok) {
        const metaJson = (await metaRes.json()) as {
          code?: number
          data?: {
            snapshot?: {
              meta?: {
                sheets?: Record<
                  string,
                  {
                    sheetId?: string
                    title?: string
                    rowCount?: number
                    columnCount?: number
                  }
                >
              }
              blocks?: Record<
                string,
                {
                  values?: Record<string, Record<string, { value?: unknown }>>
                }
              >
            }
          }
        }

        const sheetMetas = metaJson.data?.snapshot?.meta?.sheets ?? {}
        const blocks = metaJson.data?.snapshot?.blocks ?? {}

        for (const [sheetId, info] of Object.entries(sheetMetas)) {
          const block = blocks[sheetId]
          const valuesMap = block?.values ?? {}
          const matrix: string[][] = []

          for (const [rowKey, cols] of Object.entries(valuesMap)) {
            const rowIdx = Number(rowKey)
            if (!Number.isFinite(rowIdx)) continue
            matrix[rowIdx] ??= []
            for (const [colKey, cellObj] of Object.entries(cols ?? {})) {
              const colIdx = Number(colKey)
              if (!Number.isFinite(colIdx)) continue
              matrix[rowIdx][colIdx] = cellValueToString(cellObj?.value)
            }
          }

          const trimmed = trimMatrix(matrix)
          if (trimmed.length > 0) {
            sheets.push({
              sheetId,
              title: info.title || sheetId,
              rows: trimmed,
            })
          }
        }
      }
    } catch (err) {
      console.warn('[FeishuEdgePro] sheet web API extraction failed:', err)
    }
  }

  // Fallback: extract visible HTML tables if canvas/API didn't populate
  if (sheets.length === 0) {
    const tables = Array.from(document.querySelectorAll('table'))
    tables.forEach((table, idx) => {
      const rows = Array.from(table.querySelectorAll('tr')).map(tr =>
        Array.from(tr.querySelectorAll('th, td')).map(cell =>
          (cell.textContent ?? '').trim(),
        ),
      )
      const trimmed = trimMatrix(rows)
      if (trimmed.length > 0) {
        sheets.push({
          sheetId: `table_${idx + 1}`,
          title: `Sheet ${idx + 1}`,
          rows: trimmed,
        })
      }
    })
  }

  return { title, sheets }
}

const escapeMdCell = (val: string): string =>
  val.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br />')

export const sheetsToMarkdown = (
  docTitle: string,
  sheets: ExtractedSheet[],
): string => {
  const parts: string[] = [`# ${docTitle}`, '']
  for (const sheet of sheets) {
    parts.push(`## ${sheet.title}`, '')
    if (sheet.rows.length === 0) {
      parts.push('_（空工作表）_', '')
      continue
    }
    const header = sheet.rows[0]
    parts.push(`| ${header.map(escapeMdCell).join(' | ')} |`)
    parts.push(`| ${header.map(() => '---').join(' | ')} |`)
    for (let i = 1; i < sheet.rows.length; i++) {
      parts.push(`| ${sheet.rows[i].map(escapeMdCell).join(' | ')} |`)
    }
    parts.push('')
  }
  return parts.join('\n')
}

const escapeCsvCell = (val: string): string => {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`
  }
  return val
}

/**
 * Convert a sheet to UTF-8 BOM CSV so Microsoft Excel opens Chinese characters cleanly.
 */
export const sheetToCsv = (sheet: ExtractedSheet): string => {
  const bom = '﻿'
  return (
    bom +
    sheet.rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n') +
    '\r\n'
  )
}

export interface ExtractedBitable {
  tableId: string
  name: string
  headers: string[]
  records: Record<string, string>[]
}

const getCsrfToken = (): string => {
  const match = /(?:^|;\s*)_csrf_token=([^;]+)/.exec(document.cookie)
  return match ? decodeURIComponent(match[1]) : ''
}

const stringifyBitableValue = (val: unknown): string => {
  if (val === null || val === undefined) return ''
  if (typeof val === 'string') return val
  if (typeof val === 'number' || typeof val === 'boolean') return String(val)
  if (Array.isArray(val)) {
    return val
      .map(item => {
        if (typeof item === 'string' || typeof item === 'number') return String(item)
        if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>
          if (typeof o['text'] === 'string') return o['text']
          if (typeof o['name'] === 'string') return o['name']
          if (typeof o['enName'] === 'string') return o['enName']
          if (typeof o['link'] === 'string') return o['link']
        }
        return ''
      })
      .filter(Boolean)
      .join(', ')
  }
  if (typeof val === 'object') {
    const o = val as Record<string, unknown>
    if (typeof o['text'] === 'string') return o['text']
    if (typeof o['name'] === 'string') return o['name']
    if (typeof o['link'] === 'string') {
      const label = typeof o['text'] === 'string' ? o['text'] : o['link']
      return `[${label}](${o['link']})`
    }
    if (Array.isArray(o['value'])) {
      return stringifyBitableValue(o['value'])
    }
    try {
      return JSON.stringify(val)
    } catch {
      return ''
    }
  }
  return ''
}

const detectBitableToken = (): string | null => {
  const match = /\/base\/([A-Za-z0-9]+)/.exec(window.location.pathname)
  if (match?.[1]) return match[1]
  return null
}

/**
 * Extract Feishu Bitable (多维表格) tables and records using active browser session,
 * with DOM grid fallback.
 */
export const extractLarkBitables = async (): Promise<{
  title: string
  tables: ExtractedBitable[]
}> => {
  const title =
    document.title.replace(/\s*[-–|]\s*(飞书云文档|多维表格|Feishu|Lark).*$/i, '').trim() ||
    'Feishu-Bitable'
  const origin = window.location.origin
  const baseToken = detectBitableToken()
  const tables: ExtractedBitable[] = []

  if (baseToken) {
    try {
      const clientVarRes = await fetch(
        `${origin}/space/api/bitable/v2/base/${encodeURIComponent(baseToken)}/client_vars`,
        {
          method: 'GET',
          credentials: 'include',
          headers: {
            'X-Csrftoken': getCsrfToken(),
          },
        },
      )
      if (clientVarRes.ok) {
        const json = (await clientVarRes.json()) as {
          code?: number
          data?: {
            schemaMap?: Record<
              string,
              {
                name?: string
                fieldMap?: Record<
                  string,
                  { id?: string; name?: string; property?: unknown }
                >
                recordMap?: Record<
                  string,
                  {
                    id?: string
                    fields?: Record<string, unknown>
                  }
                >
              }
            >
          }
        }

        const schemaMap = json.data?.schemaMap ?? {}
        for (const [tableId, schema] of Object.entries(schemaMap)) {
          const fields = Object.values(schema.fieldMap ?? {})
          const headers = fields.map(f => f.name || f.id || '')
          const fieldIdToName = new Map(
            fields.map(f => [f.id ?? '', f.name || f.id || '']),
          )

          const records: Record<string, string>[] = []
          for (const rec of Object.values(schema.recordMap ?? {})) {
            const rowObj: Record<string, string> = {}
            for (const header of headers) {
              rowObj[header] = ''
            }
            for (const [fid, rawVal] of Object.entries(rec.fields ?? {})) {
              const name = fieldIdToName.get(fid) ?? fid
              rowObj[name] = stringifyBitableValue(rawVal)
            }
            records.push(rowObj)
          }

          if (headers.length > 0) {
            tables.push({
              tableId,
              name: schema.name || tableId,
              headers,
              records,
            })
          }
        }
      }
    } catch (err) {
      console.warn('[FeishuEdgePro] bitable web API extraction failed:', err)
    }
  }

  // Fallback: extract ARIA grid / HTML table from DOM
  if (tables.length === 0) {
    const headerCells = Array.from(
      document.querySelectorAll('[role="columnheader"], .bitable-grid-header-cell'),
    )
      .map(el => (el.textContent ?? '').trim())
      .filter(Boolean)

    const rowEls = Array.from(document.querySelectorAll('[role="row"]'))
    if (headerCells.length > 0 && rowEls.length > 1) {
      const records: Record<string, string>[] = []
      for (const rowEl of rowEls.slice(1)) {
        const cells = Array.from(rowEl.querySelectorAll('[role="gridcell"], [role="cell"]'))
        if (cells.length === 0) continue
        const rec: Record<string, string> = {}
        headerCells.forEach((h, idx) => {
          rec[h] = (cells[idx]?.textContent ?? '').trim()
        })
        records.push(rec)
      }
      if (records.length > 0) {
        tables.push({
          tableId: 'dom_table',
          name: title,
          headers: headerCells,
          records,
        })
      }
    }
  }

  return { title, tables }
}

const escapeMdCell = (val: string): string =>
  val.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br />')

export const bitablesToMarkdown = (
  docTitle: string,
  tables: ExtractedBitable[],
): string => {
  const parts: string[] = [`# ${docTitle}`, '']
  for (const table of tables) {
    parts.push(`## ${table.name}`, '')
    if (table.headers.length === 0) continue
    parts.push(`| ${table.headers.map(escapeMdCell).join(' | ')} |`)
    parts.push(`| ${table.headers.map(() => '---').join(' | ')} |`)
    for (const rec of table.records) {
      const row = table.headers.map(h => escapeMdCell(rec[h] ?? ''))
      parts.push(`| ${row.join(' | ')} |`)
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

export const bitableToCsv = (table: ExtractedBitable): string => {
  const bom = '﻿'
  const lines = [
    table.headers.map(escapeCsvCell).join(','),
    ...table.records.map(rec =>
      table.headers.map(h => escapeCsvCell(rec[h] ?? '')).join(','),
    ),
  ]
  return bom + lines.join('\r\n') + '\r\n'
}

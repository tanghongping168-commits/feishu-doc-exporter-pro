/**
 * Markdown -> Feishu Docx v1 Block converter & Dual-Mode Writer
 * Inspired by leemysw/feishu-docx md_to_blocks.py & writer.py
 */

export interface FeishuTextStyle {
  bold?: boolean
  italic?: boolean
  strikethrough?: boolean
  underline?: boolean
  inline_code?: boolean
  link?: { url: string }
}

export interface FeishuTextElement {
  text_run: {
    content: string
    text_element_style?: FeishuTextStyle
  }
}

export interface FeishuBlockPayload {
  block_type: number
  text?: { elements: FeishuTextElement[] }
  heading1?: { elements: FeishuTextElement[] }
  heading2?: { elements: FeishuTextElement[] }
  heading3?: { elements: FeishuTextElement[] }
  heading4?: { elements: FeishuTextElement[] }
  heading5?: { elements: FeishuTextElement[] }
  heading6?: { elements: FeishuTextElement[] }
  bullet?: { elements: FeishuTextElement[] }
  ordered?: { elements: FeishuTextElement[] }
  todo?: { elements: FeishuTextElement[]; style?: { done?: boolean } }
  code?: { elements: FeishuTextElement[]; style?: { language?: number } }
  quote?: { elements: FeishuTextElement[] }
  divider?: Record<string, never>
  image?: Record<string, never>
  table?: {
    property: {
      row_size: number
      column_size: number
    }
  }
}

export interface PendingImageRef {
  blockIndex: number
  src: string
  alt: string
}

export interface PendingTableRef {
  blockIndex: number
  rows: string[][]
}

export interface ConvertedFeishuDoc {
  blocks: FeishuBlockPayload[]
  images: PendingImageRef[]
  tables: PendingTableRef[]
}

const FEISHU_CODE_LANG_ID: Record<string, number> = {
  text: 1,
  plain: 1,
  abap: 2,
  ada: 3,
  apache: 4,
  apex: 5,
  asm: 6,
  bash: 7,
  sh: 7,
  shell: 7,
  csharp: 8,
  cpp: 9,
  c: 10,
  cobol: 11,
  css: 12,
  coffeescript: 13,
  d: 14,
  dart: 15,
  delphi: 16,
  django: 17,
  dockerfile: 18,
  docker: 18,
  erlang: 19,
  fortran: 20,
  go: 22,
  golang: 22,
  groovy: 23,
  html: 24,
  http: 26,
  haskell: 27,
  json: 28,
  java: 29,
  javascript: 30,
  js: 30,
  julia: 31,
  kotlin: 32,
  latex: 33,
  lisp: 34,
  lua: 36,
  matlab: 37,
  makefile: 38,
  markdown: 39,
  md: 39,
  nginx: 40,
  objc: 41,
  php: 43,
  perl: 44,
  powershell: 46,
  protobuf: 48,
  python: 49,
  py: 49,
  r: 50,
  ruby: 52,
  rust: 53,
  rs: 53,
  scss: 55,
  sql: 56,
  scala: 57,
  swift: 60,
  typescript: 63,
  ts: 63,
  tsx: 63,
  vb: 64,
  xml: 66,
  yaml: 67,
  yml: 67,
  cmake: 68,
  diff: 69,
  graphql: 71,
  toml: 75,
  mermaid: 1,
}

/**
 * Parse inline Markdown text (bold, italic, inline code, strikethrough, links)
 * into Feishu Docx v1 text_run elements.
 */
export const parseInlineToFeishuElements = (text: string): FeishuTextElement[] => {
  const elements: FeishuTextElement[] = []
  const pattern =
    /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\[([^\]]+)\]\((https?:\/\/[^)]+)\)|(?<!\*)\*[^*]+\*(?!\*))/g

  let lastIdx = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      elements.push({
        text_run: { content: text.slice(lastIdx, match.index) },
      })
    }

    const token = match[0]
    if (token.startsWith('`') && token.endsWith('`')) {
      elements.push({
        text_run: {
          content: token.slice(1, -1),
          text_element_style: { inline_code: true },
        },
      })
    } else if (token.startsWith('**') && token.endsWith('**')) {
      elements.push({
        text_run: {
          content: token.slice(2, -2),
          text_element_style: { bold: true },
        },
      })
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      elements.push({
        text_run: {
          content: token.slice(2, -2),
          text_element_style: { strikethrough: true },
        },
      })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      elements.push({
        text_run: {
          content: token.slice(1, -1),
          text_element_style: { italic: true },
        },
      })
    } else if (match[2] && match[3]) {
      elements.push({
        text_run: {
          content: match[2],
          text_element_style: {
            link: { url: encodeURI(match[3]) },
          },
        },
      })
    }

    lastIdx = pattern.lastIndex
  }

  if (lastIdx < text.length) {
    elements.push({
      text_run: { content: text.slice(lastIdx) },
    })
  }

  if (elements.length === 0) {
    elements.push({ text_run: { content: '' } })
  }

  return elements
}

/**
 * Convert Markdown string into Feishu Docx v1 block payloads, recording image & table
 * placeholders for post-creation upload/cell-fill.
 */
export const markdownToFeishuBlocks = (markdown: string): ConvertedFeishuDoc => {
  // Strip YAML frontmatter
  const stripped = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '')
  const lines = stripped.split(/\r?\n/)
  const blocks: FeishuBlockPayload[] = []
  const images: PendingImageRef[] = []
  const tables: PendingTableRef[] = []

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    const fence = /^(`{3,}|~{3,})(.*)$/.exec(trimmed)
    if (fence) {
      const marker = fence[1][0]
      const lang = fence[2].trim().toLowerCase()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(marker.repeat(3))) {
        codeLines.push(lines[i])
        i++
      }
      i++
      blocks.push({
        block_type: 14, // Code
        code: {
          elements: [{ text_run: { content: codeLines.join('\n') } }],
          style: { language: FEISHU_CODE_LANG_ID[lang] ?? 1 },
        },
      })
      continue
    }

    // Divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ block_type: 22, divider: {} })
      i++
      continue
    }

    // Standalone image line: ![alt](src)
    const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed)
    if (imgMatch) {
      const idx = blocks.length
      blocks.push({ block_type: 27, image: {} })
      images.push({
        blockIndex: idx,
        alt: imgMatch[1],
        src: imgMatch[2],
      })
      i++
      continue
    }

    // Heading 1-6 (block_type 3..8)
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length
      const key = `heading${level}` as
        | 'heading1'
        | 'heading2'
        | 'heading3'
        | 'heading4'
        | 'heading5'
        | 'heading6'
      blocks.push({
        block_type: 2 + level,
        [key]: { elements: parseInlineToFeishuElements(headingMatch[2]) },
      })
      i++
      continue
    }

    // GFM Table (block_type 31)
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map(c => c.trim())

      const rows: string[][] = [splitRow(line)]
      i += 2
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitRow(lines[i]))
        i++
      }

      const colSize = Math.max(1, Math.min(9, rows[0]?.length ?? 1))
      const rowSize = Math.max(1, Math.min(9, rows.length))
      const idx = blocks.length
      blocks.push({
        block_type: 31,
        table: {
          property: {
            row_size: rowSize,
            column_size: colSize,
          },
        },
      })
      tables.push({
        blockIndex: idx,
        rows: rows.slice(0, rowSize).map(r => r.slice(0, colSize)),
      })
      continue
    }

    // Blockquote / Callout (block_type 15)
    if (trimmed.startsWith('>')) {
      const content = trimmed.replace(/^>\s?/, '')
      if (/^\[!\w+\]/.test(content)) {
        const label = content.replace(/^\[!(\w+)\]\s*/, '[$1] ').trim()
        if (label) {
          blocks.push({
            block_type: 15,
            quote: { elements: parseInlineToFeishuElements(label) },
          })
        }
      } else if (content) {
        blocks.push({
          block_type: 15,
          quote: { elements: parseInlineToFeishuElements(content) },
        })
      }
      i++
      continue
    }

    // Todo list (block_type 17)
    const todoMatch = /^[-*+]\s+\[( |x|X)\]\s+(.*)$/.exec(trimmed)
    if (todoMatch) {
      blocks.push({
        block_type: 17,
        todo: {
          elements: parseInlineToFeishuElements(todoMatch[2]),
          style: { done: todoMatch[1].toLowerCase() === 'x' },
        },
      })
      i++
      continue
    }

    // Bullet list (block_type 12)
    const bulletMatch = /^[-*+]\s+(.*)$/.exec(trimmed)
    if (bulletMatch) {
      blocks.push({
        block_type: 12,
        bullet: { elements: parseInlineToFeishuElements(bulletMatch[1]) },
      })
      i++
      continue
    }

    // Ordered list (block_type 13)
    const orderedMatch = /^\d+\.\s+(.*)$/.exec(trimmed)
    if (orderedMatch) {
      blocks.push({
        block_type: 13,
        ordered: { elements: parseInlineToFeishuElements(orderedMatch[1]) },
      })
      i++
      continue
    }

    // Plain text paragraph (block_type 2)
    blocks.push({
      block_type: 2,
      text: { elements: parseInlineToFeishuElements(trimmed) },
    })
    i++
  }

  return { blocks, images, tables }
}

export interface OpenApiWriteConfig {
  region: 'feishu' | 'lark'
  appId?: string
  appSecret?: string
  userAccessToken?: string
  folderToken?: string
}

export interface WriteMarkdownInput {
  title: string
  markdown: string
  /**
   * Map from relative image path (e.g. `images/foo.png`) to Data URL string.
   */
  imagesDataUrl?: Record<string, string>
}

export interface WriteResult {
  documentId: string
  url: string
  mode: 'openapi' | 'browser'
  uploadedImages: number
  warning?: string
}

const getOpenApiBase = (region: 'feishu' | 'lark'): string =>
  region === 'lark'
    ? 'https://open.larksuite.com/open-apis'
    : 'https://open.feishu.cn/open-apis'

const getWebBase = (region: 'feishu' | 'lark'): string =>
  region === 'lark' ? 'https://www.larksuite.com' : 'https://feishu.cn'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export const fetchTenantAccessToken = async (
  region: 'feishu' | 'lark',
  appId: string,
  appSecret: string,
): Promise<string> => {
  const res = await fetch(
    `${getOpenApiBase(region)}/auth/v3/tenant_access_token/internal`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    },
  )
  const json = (await res.json()) as {
    code?: number
    msg?: string
    tenant_access_token?: string
  }
  if (json.code !== 0 || !json.tenant_access_token) {
    throw new Error(`获取飞书 Token 失败: ${json.msg ?? res.statusText}`)
  }
  return json.tenant_access_token
}

const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => {
  const res = await fetch(dataUrl)
  return await res.blob()
}

/**
 * Write Markdown (+ images & tables) into user's own Feishu space via Official Open Platform API.
 */
export const writeMarkdownViaOpenApi = async (
  config: OpenApiWriteConfig,
  input: WriteMarkdownInput,
): Promise<WriteResult> => {
  const apiBase = getOpenApiBase(config.region)
  const accessToken =
    config.userAccessToken?.trim() ||
    (config.appId && config.appSecret
      ? await fetchTenantAccessToken(
          config.region,
          config.appId.trim(),
          config.appSecret.trim(),
        )
      : '')

  if (!accessToken) {
    throw new Error('请先在设置中填写飞书开放平台 App ID / App Secret 或 User Access Token')
  }

  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  }

  // Step 1: Create document
  const createRes = await fetch(`${apiBase}/docx/v1/documents`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: input.title,
      ...(config.folderToken?.trim()
        ? { folder_token: config.folderToken.trim() }
        : {}),
    }),
  })
  const createJson = (await createRes.json()) as {
    code?: number
    msg?: string
    data?: { document?: { document_id?: string } }
  }
  const documentId = createJson.data?.document?.document_id
  if (createJson.code !== 0 || !documentId) {
    throw new Error(`创建飞书文档失败: ${createJson.msg ?? createRes.statusText}`)
  }

  // Step 2: Convert Markdown to Feishu Docx blocks
  const converted = markdownToFeishuBlocks(input.markdown)
  const createdBlockIds: string[] = []
  const createdBlocksRaw: Array<{
    block_id?: string
    table?: { cells?: string[] }
  }> = []

  // Step 3: Batch append children (max 45 per request to stay safely under 50 limit)
  const BATCH_SIZE = 45
  for (let offset = 0; offset < converted.blocks.length; offset += BATCH_SIZE) {
    const batch = converted.blocks.slice(offset, offset + BATCH_SIZE)
    const appendRes = await fetch(
      `${apiBase}/docx/v1/documents/${documentId}/blocks/${documentId}/children`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          children: batch,
          index: -1,
        }),
      },
    )
    const appendJson = (await appendRes.json()) as {
      code?: number
      msg?: string
      data?: {
        children?: Array<{
          block_id?: string
          table?: { cells?: string[] }
        }>
      }
    }
    if (appendJson.code !== 0) {
      throw new Error(
        `写入文档块失败 (batch ${offset}): ${appendJson.msg ?? appendRes.statusText}`,
      )
    }
    const items = appendJson.data?.children ?? []
    for (const item of items) {
      createdBlockIds.push(item.block_id ?? '')
      createdBlocksRaw.push(item)
    }
    if (offset + BATCH_SIZE < converted.blocks.length) {
      await sleep(220)
    }
  }

  // Step 4: Fill table cells
  for (const tbl of converted.tables) {
    const rawTableBlock = createdBlocksRaw[tbl.blockIndex]
    const cellIds = rawTableBlock?.table?.cells ?? []
    let cellCursor = 0
    for (const row of tbl.rows) {
      for (const cellText of row) {
        const cellId = cellIds[cellCursor++]
        if (!cellId || !cellText) continue
        await fetch(
          `${apiBase}/docx/v1/documents/${documentId}/blocks/${cellId}/children`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              children: [
                {
                  block_type: 2,
                  text: { elements: parseInlineToFeishuElements(cellText) },
                },
              ],
            }),
          },
        ).catch(() => {})
        await sleep(80)
      }
    }
  }

  // Step 5: Upload images & replace image blocks
  let uploadedImages = 0
  if (input.imagesDataUrl) {
    for (const img of converted.images) {
      const imageBlockId = createdBlockIds[img.blockIndex]
      const dataUrl = input.imagesDataUrl[img.src]
      if (!imageBlockId || !dataUrl) continue
      try {
        const blob = await dataUrlToBlob(dataUrl)
        const filename = img.src.split('/').pop() || 'image.png'
        const form = new FormData()
        form.append('file_name', filename)
        form.append('parent_type', 'docx_image')
        form.append('parent_node', imageBlockId)
        form.append('size', String(blob.size))
        form.append('file', blob, filename)

        const uploadRes = await fetch(`${apiBase}/drive/v1/medias/upload_all`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: form,
        })
        const uploadJson = (await uploadRes.json()) as {
          code?: number
          data?: { file_token?: string }
        }
        const fileToken = uploadJson.data?.file_token
        if (uploadJson.code === 0 && fileToken) {
          await fetch(
            `${apiBase}/docx/v1/documents/${documentId}/blocks/${imageBlockId}`,
            {
              method: 'PATCH',
              headers,
              body: JSON.stringify({
                replace_image: { token: fileToken },
              }),
            },
          )
          uploadedImages++
        }
        await sleep(150)
      } catch (err) {
        console.warn('[FeishuEdgePro] image upload failed:', err)
      }
    }
  }

  return {
    documentId,
    url: `${getWebBase(config.region)}/docx/${documentId}`,
    mode: 'openapi',
    uploadedImages,
  }
}

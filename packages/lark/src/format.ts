const CODE_LANG_MAP: Record<string, string> = {
  'plain text': 'text',
  plaintext: 'text',
  'c++': 'cpp',
  'c#': 'csharp',
  'objective-c': 'objc',
  'objective c': 'objc',
  'visual basic': 'vb',
  vbnet: 'vb',
  'f#': 'fsharp',
  shell: 'bash',
  sh: 'bash',
  zsh: 'bash',
  powershell: 'powershell',
  ps1: 'powershell',
  javascript: 'javascript',
  js: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'tsx',
  jsx: 'jsx',
  python: 'python',
  py: 'python',
  golang: 'go',
  go: 'go',
  rust: 'rust',
  rs: 'rust',
  java: 'java',
  kotlin: 'kotlin',
  swift: 'swift',
  dart: 'dart',
  ruby: 'ruby',
  php: 'php',
  sql: 'sql',
  mysql: 'sql',
  postgresql: 'sql',
  plsql: 'sql',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  xml: 'xml',
  html: 'html',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  markdown: 'markdown',
  md: 'markdown',
  latex: 'latex',
  tex: 'latex',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
  nginx: 'nginx',
  graphql: 'graphql',
  protobuf: 'protobuf',
  proto: 'protobuf',
  mermaid: 'mermaid',
  diff: 'diff',
  ini: 'ini',
  lua: 'lua',
  perl: 'perl',
  r: 'r',
  scala: 'scala',
  groovy: 'groovy',
  elixir: 'elixir',
  erlang: 'erlang',
  haskell: 'haskell',
  clojure: 'clojure',
  assembly: 'asm',
  makefile: 'makefile',
  cmake: 'cmake',
  groovyscript: 'groovy',
  solidity: 'solidity',
  vue: 'vue',
  svelte: 'svelte',
  http: 'http',
}

/**
 * Normalize Feishu code block language names to standard Markdown fence identifiers.
 */
export const normalizeCodeLanguage = (lang?: string): string => {
  if (!lang) return ''
  const cleaned = lang.trim().toLowerCase()
  return CODE_LANG_MAP[cleaned] ?? cleaned.replace(/\s+/g, '-')
}

const CALLOUT_BG_TO_TYPE: Record<number, string> = {
  1: 'danger',
  2: 'warning',
  3: 'warning',
  4: 'tip',
  5: 'info',
  6: 'abstract',
  7: 'note',
  8: 'danger',
  9: 'warning',
  10: 'warning',
  11: 'success',
  12: 'info',
  13: 'example',
  14: 'quote',
  15: 'note',
}

const CALLOUT_EMOJI_TO_TYPE: Record<string, string> = {
  bulb: 'tip',
  light_bulb: 'tip',
  sparkles: 'tip',
  warning: 'warning',
  exclamation: 'warning',
  heavy_exclamation_mark: 'warning',
  x: 'danger',
  no_entry: 'danger',
  fire: 'danger',
  bug: 'bug',
  question: 'question',
  grey_question: 'question',
  information_source: 'info',
  pushpin: 'note',
  memo: 'note',
  pencil: 'note',
  check: 'success',
  white_check_mark: 'success',
  tada: 'success',
  book: 'abstract',
  bookmark: 'abstract',
}

export const resolveObsidianCalloutType = (
  emojiId?: string,
  backgroundColor?: number,
): string => {
  if (emojiId) {
    const key = emojiId.toLowerCase().replace(/^:|:$/g, '')
    if (CALLOUT_EMOJI_TO_TYPE[key]) {
      return CALLOUT_EMOJI_TO_TYPE[key]
    }
  }
  if (typeof backgroundColor === 'number' && CALLOUT_BG_TO_TYPE[backgroundColor]) {
    return CALLOUT_BG_TO_TYPE[backgroundColor]
  }
  return 'info'
}

export interface FrontmatterOptions {
  title?: string
  source?: string
  exportedAt?: string
  tags?: string[]
  docType?: string
}

const escapeYamlString = (val: string): string => {
  const normalized = val.replace(/\r?\n/g, ' ').trim()
  if (/[:#[\]{}&*!|>'"%@`]/.test(normalized) || normalized.length === 0) {
    return `"${normalized.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  }
  return normalized
}

export const buildFrontmatter = (meta: FrontmatterOptions): string => {
  const lines: string[] = ['---']
  if (meta.title) {
    lines.push(`title: ${escapeYamlString(meta.title)}`)
  }
  if (meta.source) {
    lines.push(`source: ${escapeYamlString(meta.source)}`)
  }
  if (meta.docType) {
    lines.push(`type: ${escapeYamlString(meta.docType)}`)
  }
  lines.push(
    `exported_at: ${meta.exportedAt ?? new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
  )
  const tags = meta.tags && meta.tags.length > 0 ? meta.tags : ['feishu']
  lines.push(`tags:`)
  for (const tag of tags) {
    lines.push(`  - ${escapeYamlString(tag)}`)
  }
  lines.push('---', '')
  return lines.join('\n')
}

const CJK_RANGE = '\\u4e00-\\u9fff\\u3400-\\u4dbf\\uf900-\\ufaff'
const CJK_TO_ALNUM = new RegExp(`([${CJK_RANGE}])([A-Za-z0-9])`, 'g')
const ALNUM_TO_CJK = new RegExp(`([A-Za-z0-9])([${CJK_RANGE}])`, 'g')

/**
 * Add spaces between CJK characters and ASCII alphanumerics outside of
 * fenced code blocks, inline code spans, URLs, and HTML tags.
 */
export const applyAutoSpace = (markdown: string): string => {
  const lines = markdown.split('\n')
  let inFence = false
  let fenceChar = ''

  const formatLine = (line: string): string => {
    const trimmed = line.trimStart()
    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      const marker = trimmed[0]
      if (!inFence) {
        inFence = true
        fenceChar = marker
      } else if (marker === fenceChar) {
        inFence = false
        fenceChar = ''
      }
      return line
    }
    if (inFence) return line

    // Protect inline code, markdown links/images, HTML tags, and bare URLs
    const tokens: string[] = []
    const protectedLine = line.replace(
      /(`[^`]+`|!?\[[^\]]*\]\([^)]+\)|<[^>]+>|https?:\/\/\S+)/g,
      match => {
        const idx = tokens.push(match) - 1
        return `\u0000${idx}\u0000`
      },
    )

    const spaced = protectedLine
      .replace(CJK_TO_ALNUM, '$1 $2')
      .replace(ALNUM_TO_CJK, '$1 $2')

    return spaced.replace(/\u0000(\d+)\u0000/g, (_, idx: string) => {
      return tokens[Number(idx)] ?? ''
    })
  }

  return lines.map(formatLine).join('\n')
}

export interface PostProcessOptions {
  autoSpace?: boolean
  frontmatter?: FrontmatterOptions | false
}

export const postProcessMarkdown = (
  markdown: string,
  options: PostProcessOptions = {},
): string => {
  let output = markdown.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'

  if (options.autoSpace) {
    output = applyAutoSpace(output)
  }

  if (options.frontmatter) {
    output = buildFrontmatter(options.frontmatter) + '\n' + output
  }

  return output
}

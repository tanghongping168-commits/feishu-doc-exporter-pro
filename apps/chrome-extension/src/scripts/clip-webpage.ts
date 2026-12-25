import { postProcessMarkdown } from '@dolphin/lark'
import { safeNormalizeFileName } from '@/lib/utils'

const pickMainElement = (): HTMLElement => {
  const selectors = [
    'article',
    'main',
    '[role="main"]',
    '#js_content', // WeChat articles
    '.markdown-body',
    '.article-content',
    '.post-content',
    '.entry-content',
  ]
  for (const sel of selectors) {
    const el = document.querySelector<HTMLElement>(sel)
    if (el && (el.innerText?.trim().length ?? 0) > 150) {
      return el
    }
  }
  return document.body
}

const nodeToMarkdown = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\s+/g, ' ')
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()

  if (
    ['script', 'style', 'noscript', 'nav', 'footer', 'aside', 'svg', 'iframe'].includes(
      tag,
    )
  ) {
    return ''
  }

  const childrenMd = () =>
    Array.from(el.childNodes).map(nodeToMarkdown).join('')

  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const lvl = Number(tag[1])
      const text = childrenMd().trim()
      return text ? `\n\n${'#'.repeat(lvl)} ${text}\n\n` : ''
    }
    case 'p': {
      const text = childrenMd().trim()
      return text ? `\n\n${text}\n\n` : ''
    }
    case 'br':
      return '  \n'
    case 'hr':
      return '\n\n---\n\n'
    case 'strong':
    case 'b': {
      const t = childrenMd().trim()
      return t ? `**${t}**` : ''
    }
    case 'em':
    case 'i': {
      const t = childrenMd().trim()
      return t ? `*${t}*` : ''
    }
    case 'del':
    case 's': {
      const t = childrenMd().trim()
      return t ? `~~${t}~~` : ''
    }
    case 'code': {
      if (el.parentElement?.tagName.toLowerCase() === 'pre') {
        return el.textContent ?? ''
      }
      const t = (el.textContent ?? '').trim()
      return t ? `\`${t}\`` : ''
    }
    case 'pre': {
      const codeEl = el.querySelector('code')
      const langClass = codeEl?.className ?? el.className ?? ''
      const langMatch = /language-([a-z0-9_+-]+)/i.exec(langClass)
      const lang = langMatch?.[1] ?? ''
      const code = (codeEl?.textContent ?? el.textContent ?? '').trimEnd()
      return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`
    }
    case 'blockquote': {
      const inner = childrenMd()
        .trim()
        .split('\n')
        .map(line => `> ${line}`)
        .join('\n')
      return inner ? `\n\n${inner}\n\n` : ''
    }
    case 'a': {
      const href = el.getAttribute('href')
      const label = childrenMd().trim()
      if (!href || href.startsWith('javascript:')) return label
      try {
        const abs = new URL(href, window.location.href).toString()
        return label ? `[${label}](${abs})` : abs
      } catch {
        return label
      }
    }
    case 'img': {
      const src =
        el.getAttribute('data-src') ||
        el.getAttribute('src') ||
        ''
      if (!src || src.startsWith('data:image/svg')) return ''
      const alt = (el.getAttribute('alt') ?? '').replace(/[\r\n]/g, ' ').trim()
      try {
        const abs = new URL(src, window.location.href).toString()
        return `\n\n![${alt}](${abs})\n\n`
      } catch {
        return ''
      }
    }
    case 'ul': {
      const items = Array.from(el.children)
        .filter(c => c.tagName.toLowerCase() === 'li')
        .map(li => `- ${nodeToMarkdown(li).trim().replace(/\n+/g, '\n  ')}`)
      return items.length ? `\n\n${items.join('\n')}\n\n` : ''
    }
    case 'ol': {
      const items = Array.from(el.children)
        .filter(c => c.tagName.toLowerCase() === 'li')
        .map(
          (li, idx) =>
            `${idx + 1}. ${nodeToMarkdown(li).trim().replace(/\n+/g, '\n   ')}`,
        )
      return items.length ? `\n\n${items.join('\n')}\n\n` : ''
    }
    case 'table': {
      const rows = Array.from(el.querySelectorAll('tr')).map(tr =>
        Array.from(tr.querySelectorAll('th, td')).map(c =>
          (c.textContent ?? '').trim().replace(/\|/g, '\\|').replace(/\s+/g, ' '),
        ),
      )
      if (rows.length === 0) return ''
      const cols = Math.max(...rows.map(r => r.length))
      const pad = (r: string[]) =>
        Array.from({ length: cols }, (_, i) => r[i] ?? '')
      const header = pad(rows[0])
      const body = rows.slice(1).map(pad)
      const mdRows = [
        `| ${header.join(' | ')} |`,
        `| ${header.map(() => '---').join(' | ')} |`,
        ...body.map(r => `| ${r.join(' | ')} |`),
      ]
      return `\n\n${mdRows.join('\n')}\n\n`
    }
    default:
      return childrenMd()
  }
}

const showClipBanner = (text: string) => {
  const existing = document.getElementById('fep-clip-toast')
  existing?.remove()
  const div = document.createElement('div')
  div.id = 'fep-clip-toast'
  div.textContent = text
  Object.assign(div.style, {
    position: 'fixed',
    top: '18px',
    right: '18px',
    zIndex: '2147483647',
    background: '#1f2329',
    color: '#ffffff',
    padding: '10px 16px',
    borderRadius: '8px',
    fontSize: '13px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
  })
  document.body.appendChild(div)
  setTimeout(() => div.remove(), 3500)
}

const main = () => {
  const title = (document.title || 'clipped-page').trim()
  const root = pickMainElement()
  const rawMd = `# ${title}\n\n${nodeToMarkdown(root)}`
  const markdown = postProcessMarkdown(rawMd, {
    autoSpace: true,
    frontmatter: {
      title,
      source: window.location.href,
      docType: 'web-clip',
      tags: ['web-clip'],
    },
  })

  const safeName = safeNormalizeFileName(title.slice(0, 80))
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${safeName}.md`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)

  navigator.clipboard?.writeText(markdown).catch(() => {})
  showClipBanner(`Feishu Edge Pro：已剪藏为 ${safeName}.md（同时已复制）`)
}

main()

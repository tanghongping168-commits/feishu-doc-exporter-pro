const escapeHtml = (str: string): string =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const renderInlineMarkdown = (
  text: string,
  imageMap?: Map<string, string>,
): string => {
  // Preserve inline code first
  const codeSpans: string[] = []
  let out = text.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codeSpans.push(`<code>${escapeHtml(code)}</code>`) - 1
    return `\u0001CODE${idx}\u0001`
  })

  // Images: ![alt](src)
  out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt: string, src: string) => {
    const resolved = imageMap?.get(src) ?? src
    return `<figure class="doc-figure"><img src="${escapeHtml(resolved)}" alt="${escapeHtml(alt)}" loading="lazy" />${alt ? `<figcaption>${escapeHtml(alt)}</figcaption>` : ''}</figure>`
  })

  // Links: [text](url)
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, url: string) => {
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
  })

  // Bold, italic, strikethrough
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  out = out.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>')

  // Restore inline code
  out = out.replace(/\u0001CODE(\d+)\u0001/g, (_, i: string) => codeSpans[Number(i)] ?? '')
  return out
}

/**
 * Lightweight self-contained Markdown-to-HTML body renderer supporting
 * GFM tables, fenced code blocks, task lists, Obsidian callouts, blockquotes,
 * headings, raw HTML tables, and inlined images.
 */
export const renderMarkdownToHtmlBody = (
  markdown: string,
  imageMap?: Map<string, string>,
): string => {
  // Strip optional YAML frontmatter for clean visual reading
  const stripped = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '')
  const lines = stripped.split(/\r?\n/)
  const html: string[] = []

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    const fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed)
    if (fenceMatch) {
      const fence = fenceMatch[1][0]
      const lang = fenceMatch[2].trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence.repeat(3))) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing fence
      html.push(
        `<pre class="code-block"><code class="language-${escapeHtml(lang || 'text')}">${escapeHtml(codeLines.join('\n'))}</code></pre>`,
      )
      continue
    }

    // Raw HTML block (e.g., complex merged tables or iframe)
    if (/^<(table|div|iframe|details|figure|hr|p|blockquote)\b/i.test(trimmed)) {
      const rawLines: string[] = [line]
      const tagMatch = /^<([a-z0-9]+)/i.exec(trimmed)
      const tag = tagMatch?.[1]?.toLowerCase() ?? ''
      i++
      if (tag && !trimmed.includes(`</${tag}>`) && !trimmed.endsWith('/>')) {
        while (i < lines.length) {
          rawLines.push(lines[i])
          if (lines[i].toLowerCase().includes(`</${tag}>`)) {
            i++
            break
          }
          i++
        }
      }
      let blockHtml = rawLines.join('\n')
      if (imageMap) {
        for (const [relPath, dataUrl] of imageMap.entries()) {
          blockHtml = blockHtml.split(relPath).join(dataUrl)
        }
      }
      html.push(blockHtml)
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      html.push('<hr />')
      i++
      continue
    }

    // Headings
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length
      html.push(
        `<h${level}>${renderInlineMarkdown(headingMatch[2], imageMap)}</h${level}>`,
      )
      i++
      continue
    }

    // Blockquote / Obsidian Callout
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      const first = quoteLines[0] ?? ''
      const calloutMatch = /^\[!(\w+)\]\s*(.*)$/.exec(first)
      if (calloutMatch) {
        const type = calloutMatch[1].toLowerCase()
        const title = calloutMatch[2] || type.toUpperCase()
        const bodyHtml = renderMarkdownToHtmlBody(
          quoteLines.slice(1).join('\n'),
          imageMap,
        )
        html.push(
          `<div class="callout callout-${escapeHtml(type)}"><div class="callout-title">${escapeHtml(title)}</div><div class="callout-body">${bodyHtml}</div></div>`,
        )
      } else {
        html.push(
          `<blockquote>${renderMarkdownToHtmlBody(quoteLines.join('\n'), imageMap)}</blockquote>`,
        )
      }
      continue
    }

    // GFM Table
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

      const headers = splitRow(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitRow(lines[i]))
        i++
      }
      const thead = `<thead><tr>${headers.map(h => `<th>${renderInlineMarkdown(h, imageMap)}</th>`).join('')}</tr></thead>`
      const tbody = `<tbody>${rows.map(r => `<tr>${r.map(c => `<td>${renderInlineMarkdown(c, imageMap)}</td>`).join('')}</tr>`).join('')}</tbody>`
      html.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`)
      continue
    }

    // Unordered / Task / Ordered list
    if (/^(\s*)([-*+]|\d+\.)\s+/.test(line)) {
      const isOrdered = /^\s*\d+\.\s+/.test(line)
      const listTag = isOrdered ? 'ol' : 'ul'
      const items: string[] = []
      while (i < lines.length && /^(\s*)([-*+]|\d+\.)\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^(\s*)([-*+]|\d+\.)\s+/, '')
        const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(itemText)
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === 'x'
          items.push(
            `<li class="task-item"><input type="checkbox" disabled ${checked ? 'checked' : ''} /> ${renderInlineMarkdown(taskMatch[2], imageMap)}</li>`,
          )
        } else {
          items.push(`<li>${renderInlineMarkdown(itemText, imageMap)}</li>`)
        }
        i++
      }
      html.push(`<${listTag}>${items.join('')}</${listTag}>`)
      continue
    }

    // Paragraph
    const paraLines: string[] = [trimmed]
    i++
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,6}\s|>|`{3}|~{3}|[-*+]\s|\d+\.\s|<table|<div)/i.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    html.push(`<p>${renderInlineMarkdown(paraLines.join('<br />'), imageMap)}</p>`)
  }

  return html.join('\n')
}

export interface StandaloneHtmlOptions {
  title: string
  markdown: string
  sourceUrl?: string
  imageMap?: Map<string, string>
  autoPrint?: boolean
}

export const buildStandaloneHtml = (options: StandaloneHtmlOptions): string => {
  const { title, markdown, sourceUrl, imageMap, autoPrint = false } = options
  const body = renderMarkdownToHtmlBody(markdown, imageMap)
  const exportedAt = new Date().toLocaleString()

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  :root {
    --bg: #ffffff;
    --fg: #1f2329;
    --muted: #646a73;
    --border: #dee0e3;
    --code-bg: #f5f6f7;
    --accent: #3370ff;
    --callout-bg: #f0f4ff;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #16181d;
      --fg: #e8eaed;
      --muted: #9aa0a6;
      --border: #2e323b;
      --code-bg: #20232a;
      --accent: #5e92ff;
      --callout-bg: #1e2638;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 36px 20px 64px;
    background: var(--bg);
    color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    line-height: 1.75;
    font-size: 15px;
  }
  .container {
    max-width: 860px;
    margin: 0 auto;
  }
  .doc-meta {
    margin-bottom: 24px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--border);
    color: var(--muted);
    font-size: 13px;
  }
  .doc-meta a { color: var(--accent); text-decoration: none; word-break: break-all; }
  h1, h2, h3, h4, h5, h6 { margin: 1.5em 0 0.6em; line-height: 1.35; font-weight: 600; }
  h1 { font-size: 2em; border-bottom: 1px solid var(--border); padding-bottom: 0.3em; }
  h2 { font-size: 1.5em; }
  h3 { font-size: 1.25em; }
  p { margin: 0.8em 0; }
  a { color: var(--accent); }
  code {
    background: var(--code-bg);
    padding: 0.15em 0.4em;
    border-radius: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.9em;
  }
  pre.code-block {
    background: var(--code-bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px 16px;
    overflow-x: auto;
    line-height: 1.55;
  }
  pre.code-block code { background: none; padding: 0; font-size: 13px; }
  blockquote {
    margin: 1em 0;
    padding: 8px 16px;
    border-left: 4px solid var(--accent);
    background: var(--code-bg);
    border-radius: 0 6px 6px 0;
  }
  .callout {
    margin: 1em 0;
    padding: 12px 16px;
    border-left: 4px solid var(--accent);
    background: var(--callout-bg);
    border-radius: 6px;
  }
  .callout-warning { border-left-color: #f59e0b; }
  .callout-danger { border-left-color: #ef4444; }
  .callout-tip, .callout-success { border-left-color: #10b981; }
  .callout-title { font-weight: 600; margin-bottom: 4px; }
  .table-wrap { overflow-x: auto; margin: 1em 0; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { border: 1px solid var(--border); padding: 8px 12px; text-align: left; vertical-align: top; }
  th { background: var(--code-bg); font-weight: 600; }
  figure.doc-figure { margin: 1.2em 0; text-align: center; }
  figure.doc-figure img { max-width: 100%; height: auto; border-radius: 6px; border: 1px solid var(--border); }
  figure.doc-figure figcaption { color: var(--muted); font-size: 12px; margin-top: 6px; }
  ul, ol { padding-left: 1.6em; }
  li.task-item { list-style: none; margin-left: -1.2em; }
  hr { border: none; border-top: 1px solid var(--border); margin: 24px 0; }
  @media print {
    body { padding: 0; background: #fff; color: #000; }
    .container { max-width: 100%; }
    pre.code-block, blockquote, .callout, tr, figure { break-inside: avoid; }
    h1, h2, h3 { break-after: avoid; }
  }
</style>
</head>
<body>
  <article class="container">
    <header class="doc-meta">
      <div>导出时间：${escapeHtml(exportedAt)}</div>
      ${sourceUrl ? `<div>原文链接：<a href="${escapeHtml(sourceUrl)}">${escapeHtml(sourceUrl)}</a></div>` : ''}
    </header>
    ${body}
  </article>
  ${autoPrint ? '<script>window.addEventListener("load", () => { setTimeout(() => window.print(), 350); });</script>' : ''}
</body>
</html>`
}

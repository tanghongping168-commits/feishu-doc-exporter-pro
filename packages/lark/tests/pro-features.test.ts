import { describe, expect, it } from 'vitest'
import {
  normalizeCodeLanguage,
  resolveObsidianCalloutType,
  applyAutoSpace,
  buildFrontmatter,
  postProcessMarkdown,
  buildStandaloneHtml,
  markdownToFeishuBlocks,
  sheetsToMarkdown,
  sheetToCsv,
  bitablesToMarkdown,
  bitableToCsv,
} from '../src'

describe('format utilities', () => {
  it('normalizes Feishu code block languages', () => {
    expect(normalizeCodeLanguage('C++')).toBe('cpp')
    expect(normalizeCodeLanguage('C#')).toBe('csharp')
    expect(normalizeCodeLanguage('Plain Text')).toBe('text')
    expect(normalizeCodeLanguage('Shell')).toBe('bash')
    expect(normalizeCodeLanguage('Objective-C')).toBe('objc')
  })

  it('resolves Obsidian callout types from emoji and color', () => {
    expect(resolveObsidianCalloutType('bulb')).toBe('tip')
    expect(resolveObsidianCalloutType('warning')).toBe('warning')
    expect(resolveObsidianCalloutType(undefined, 1)).toBe('danger')
    expect(resolveObsidianCalloutType(undefined, undefined)).toBe('info')
  })

  it('applies CJK-Latin auto spacing while preserving code & links', () => {
    const input = [
      '使用Edge浏览器导出Feishu文档v2版本',
      '行内代码`中文Test`和链接[飞书Doc](https://feishu.cn/docx/abc123)不修改',
      '```ts',
      'const msg = "中文Test不加空格"',
      '```',
    ].join('\n')

    const out = applyAutoSpace(input)
    expect(out).toContain('使用 Edge 浏览器导出 Feishu 文档 v2 版本')
    expect(out).toContain('`中文Test`')
    expect(out).toContain('[飞书Doc](https://feishu.cn/docx/abc123)')
    expect(out).toContain('const msg = "中文Test不加空格"')
  })

  it('builds valid YAML frontmatter and post-processes markdown', () => {
    const fm = buildFrontmatter({
      title: '飞书: 测试文档',
      source: 'https://my.feishu.cn/docx/123',
      exportedAt: '2026-12-04 10:00:00',
      tags: ['feishu', 'wiki'],
    })
    expect(fm).toContain('title: "飞书: 测试文档"')
    expect(fm).toContain('exported_at: 2026-12-04 10:00:00')

    const processed = postProcessMarkdown('测试Markdown导出\n\n\n\n完成', {
      autoSpace: true,
      frontmatter: { title: '测试', exportedAt: '2026-12-04 10:00:00' },
    })
    expect(processed).toContain('---')
    expect(processed).toContain('测试 Markdown 导出\n\n完成')
  })
})

describe('standalone HTML & writer', () => {
  it('renders markdown with callouts, tables and inline images to standalone HTML', () => {
    const imgMap = new Map([['images/a.png', 'data:image/png;base64,AAAA']])
    const html = buildStandaloneHtml({
      title: '示例文档',
      markdown: [
        '# 标题',
        '',
        '> [!tip] 提示',
        '> 这是一条提示',
        '',
        '![图1](images/a.png)',
        '',
        '| 列1 | 列2 |',
        '| --- | --- |',
        '| A | B |',
      ].join('\n'),
      sourceUrl: 'https://my.feishu.cn/docx/demo',
      imageMap: imgMap,
    })

    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('callout-tip')
    expect(html).toContain('data:image/png;base64,AAAA')
    expect(html).toContain('<table>')
  })

  it('converts markdown into Feishu docx v1 block payloads', () => {
    const md = [
      '# 一级标题',
      '',
      '普通文本包含 **粗体** 和 `code` 与 [链接](https://feishu.cn)',
      '',
      '- [x] 完成任务',
      '- 普通列表项',
      '1. 有序项',
      '',
      '```python',
      'print("hi")',
      '```',
      '',
      '![示意图](images/pic.png)',
      '',
      '| A | B |',
      '| --- | --- |',
      '| 1 | 2 |',
    ].join('\n')

    const res = markdownToFeishuBlocks(md)
    expect(res.blocks[0].block_type).toBe(3) // heading1
    expect(res.blocks[1].block_type).toBe(2) // text
    expect(res.blocks.some(b => b.block_type === 17)).toBe(true) // todo
    expect(res.blocks.some(b => b.block_type === 14)).toBe(true) // code
    expect(res.images).toHaveLength(1)
    expect(res.images[0].src).toBe('images/pic.png')
    expect(res.tables).toHaveLength(1)
    expect(res.tables[0].rows).toEqual([
      ['A', 'B'],
      ['1', '2'],
    ])
  })
})

describe('sheet & bitable formatters', () => {
  it('formats sheets to Markdown and UTF-8 BOM CSV', () => {
    const sheets = [
      {
        sheetId: 's1',
        title: '销售表',
        rows: [
          ['名称', '金额'],
          ['产品,A', '100'],
        ],
      },
    ]
    const md = sheetsToMarkdown('季度报表', sheets)
    expect(md).toContain('# 季度报表')
    expect(md).toContain('| 名称 | 金额 |')
    const csv = sheetToCsv(sheets[0])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain('"产品,A",100')
  })

  it('formats bitables to Markdown and CSV', () => {
    const tables = [
      {
        tableId: 't1',
        name: '任务表',
        headers: ['任务', '状态'],
        records: [{ 任务: '升级插件', 状态: '进行中' }],
      },
    ]
    const md = bitablesToMarkdown('项目看板', tables)
    expect(md).toContain('| 升级插件 | 进行中 |')
    const csv = bitableToCsv(tables[0])
    expect(csv).toContain('升级插件,进行中')
  })
})

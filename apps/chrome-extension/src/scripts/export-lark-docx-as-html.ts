import {
  Toast,
  Docx,
  docx,
  buildStandaloneHtml,
  postProcessMarkdown,
} from '@dolphin/lark'
import { OneHundred, Second, waitFor } from '@dolphin/common'
import { safeNormalizeFileName } from '@/lib/utils'
import {
  transformMentionUsers,
  transformTableBySettings,
  UniqueFileName,
} from '../common/utils'
import { getSettings, Grid, SettingKey } from '../common/settings'

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Failed to encode blob'))
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })

const scrollUntilReady = async (): Promise<() => void> => {
  const initialTop = docx.container?.scrollTop ?? 0
  const recover = () => {
    docx.scrollTo({ top: initialTop, behavior: 'instant' })
  }
  if (docx.isReady({ checkWhiteboard: true })) return recover

  let tries = 0
  let top = 0
  while (!docx.isReady({ checkWhiteboard: true }) && tries < 80) {
    docx.scrollTo({ top, behavior: 'smooth' })
    await waitFor(0.35 * Second)
    tries++
    top = docx.container?.scrollHeight ?? 0
  }
  return recover
}

const main = async () => {
  if (!docx.isDocx) {
    Toast.warning({ content: '当前页面不是新版飞书文档，无法导出为单文件 HTML' })
    return
  }

  const toastKey = 'fep-export-html'
  Toast.loading({
    content: '正在加载文档并内联图片生成单文件 HTML...',
    keepAlive: true,
    key: toastKey,
  })

  const recoverScroll = await scrollUntilReady()

  try {
    const settings = await getSettings([
      SettingKey.Table,
      SettingKey.Grid,
      SettingKey.TextHighlight,
      SettingKey.ObsidianCallout,
      SettingKey.AutoSpace,
    ])

    const { root, images, tableWithParents, mentionUsers } =
      docx.intoMarkdownAST({
        whiteboard: true,
        diagram: true,
        file: false,
        highlight: settings[SettingKey.TextHighlight],
        flatGrid: settings[SettingKey.Grid] === Grid.Flatten,
        obsidianCallout: settings[SettingKey.ObsidianCallout],
      })

    await transformMentionUsers(mentionUsers)

    const uniqueName = new UniqueFileName()
    const imageMap = new Map<string, string>()

    for (const img of images) {
      try {
        let blob: Blob | null = null
        let name = 'image.png'

        if (img.data?.fetchBlob) {
          blob = await img.data.fetchBlob()
          name = uniqueName.generate('diagram.png')
        } else if (img.data?.fetchSources) {
          const sources = await img.data.fetchSources()
          if (sources?.src) {
            const res = await fetch(sources.src)
            if (res.ok) blob = await res.blob()
          }
          name = uniqueName.generate(img.data.name || 'image.png')
        }

        if (blob) {
          const relKey = `images/${name}`
          img.url = relKey
          imageMap.set(relKey, await blobToDataUrl(blob))
        }
      } catch (err) {
        console.warn('[FeishuEdgePro] HTML inline image skipped:', err)
      }
    }

    transformTableBySettings(tableWithParents, settings)
    const markdown = postProcessMarkdown(Docx.stringify(root), {
      autoSpace: settings[SettingKey.AutoSpace],
      frontmatter: false,
    })

    const title = docx.pageTitle || document.title || 'feishu-doc'
    const safeName = safeNormalizeFileName(title.slice(0, OneHundred))
    const html = buildStandaloneHtml({
      title,
      markdown,
      sourceUrl: window.location.href,
      imageMap,
      autoPrint: false,
    })

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${safeName}.html`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)

    Toast.success({ content: `已导出单文件 HTML：${safeName}.html` })
  } catch (err) {
    Toast.error({
      content: `导出 HTML 失败：${err instanceof Error ? err.message : String(err)}`,
    })
  } finally {
    recoverScroll()
    Toast.remove(toastKey)
  }
}

void main()

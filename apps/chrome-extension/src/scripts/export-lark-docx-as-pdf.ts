import {
  Toast,
  Docx,
  docx,
  buildStandaloneHtml,
  postProcessMarkdown,
} from '@dolphin/lark'
import { Second, waitFor } from '@dolphin/common'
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
    Toast.warning({ content: '当前页面不是新版飞书文档，无法导出 PDF' })
    return
  }

  const toastKey = 'fep-export-pdf'
  Toast.loading({
    content: '正在生成矢量 PDF 打印视图...',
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
      } catch {
        // skip single failed image
      }
    }

    transformTableBySettings(tableWithParents, settings)
    const markdown = postProcessMarkdown(Docx.stringify(root), {
      autoSpace: settings[SettingKey.AutoSpace],
      frontmatter: false,
    })

    const title = docx.pageTitle || document.title || 'feishu-doc'
    const html = buildStandaloneHtml({
      title,
      markdown,
      sourceUrl: window.location.href,
      imageMap,
      autoPrint: true,
    })

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const printUrl = URL.createObjectURL(blob)
    const win = window.open(printUrl, '_blank')
    if (!win) {
      Toast.warning({
        content: '浏览器拦截了弹窗，请允许当前站点弹窗后重试 PDF 导出',
      })
    } else {
      Toast.success({ content: '已打开 PDF 打印视图，请在打印对话框选择“另存为 PDF”' })
      setTimeout(() => URL.revokeObjectURL(printUrl), 60_000)
    }
  } catch (err) {
    Toast.error({
      content: `导出 PDF 失败：${err instanceof Error ? err.message : String(err)}`,
    })
  } finally {
    recoverScroll()
    Toast.remove(toastKey)
  }
}

void main()

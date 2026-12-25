import { Toast, Docx, docx, postProcessMarkdown } from '@dolphin/lark'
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

const extractWebpageFallback = (): { title: string; markdown: string } => {
  const title = (document.title || '网页剪藏').trim()
  const root =
    document.querySelector<HTMLElement>(
      'article, main, [role="main"], #js_content, .markdown-body',
    ) ?? document.body
  const text = (root.innerText || '').trim()
  return {
    title,
    markdown: `# ${title}\n\n> 原文链接：${window.location.href}\n\n${text}`,
  }
}

const main = async () => {
  const toastKey = 'fep-save-to-feishu'

  if (docx.isDocx) {
    Toast.loading({
      content: '正在提取当前飞书文档及图片，准备转存到你的飞书空间...',
      keepAlive: true,
      key: toastKey,
    })

    const initialTop = docx.container?.scrollTop ?? 0
    if (!docx.isReady({ checkWhiteboard: true })) {
      let tries = 0
      let top = 0
      while (!docx.isReady({ checkWhiteboard: true }) && tries < 80) {
        docx.scrollTo({ top, behavior: 'smooth' })
        await waitFor(0.35 * Second)
        tries++
        top = docx.container?.scrollHeight ?? 0
      }
    }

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
      const imagesDataUrl: Record<string, string> = {}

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
            const rel = `images/${name}`
            img.url = rel
            imagesDataUrl[rel] = await blobToDataUrl(blob)
          }
        } catch {
          // ignore individual failed image
        }
      }

      transformTableBySettings(tableWithParents, settings)
      const markdown = postProcessMarkdown(Docx.stringify(root), {
        autoSpace: settings[SettingKey.AutoSpace],
        frontmatter: false,
      })

      const title = docx.pageTitle || document.title || '转存文档'
      docx.scrollTo({ top: initialTop, behavior: 'instant' })

      window.postMessage(
        {
          type: 'FEP_WRITE_BACK_INTERNAL',
          payload: {
            title,
            markdown,
            imagesDataUrl,
            sourceUrl: window.location.href,
          },
        },
        '*',
      )
    } catch (err) {
      Toast.remove(toastKey)
      Toast.error({
        content: `提取失败：${err instanceof Error ? err.message : String(err)}`,
      })
    }
    return
  }

  // Non-Feishu webpage clip -> write back to Feishu
  const fallback = extractWebpageFallback()
  window.postMessage(
    {
      type: 'FEP_WRITE_BACK_INTERNAL',
      payload: {
        title: fallback.title,
        markdown: fallback.markdown,
        imagesDataUrl: {},
        sourceUrl: window.location.href,
      },
    },
    '*',
  )
}

void main()

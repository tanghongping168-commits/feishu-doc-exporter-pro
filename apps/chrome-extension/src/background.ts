import { Flag, type Message } from './common/message'
import {
  executeWriteBackToFeishu,
  testOpenApiConnection,
} from './lib/feishu-writeback'

const sharedDocumentUrlPatterns: string[] = [
  'https://*.feishu.cn/*',
  'https://*.feishu.net/*',
  'https://*.larksuite.com/*',
  'https://*.feishu-pre.net/*',
  'https://*.larkoffice.com/*',
  'https://*.larkenterprise.com/*',
]

const isFeishuTab = (url?: string): boolean => {
  if (!url) return false
  try {
    const h = new URL(url).hostname
    return (
      h.endsWith('.feishu.cn') ||
      h.endsWith('.feishu.net') ||
      h.endsWith('.larksuite.com') ||
      h.endsWith('.feishu-pre.net') ||
      h.endsWith('.larkoffice.com') ||
      h.endsWith('.larkenterprise.com')
    )
  } catch {
    return false
  }
}

enum MenuItemId {
  DOWNLOAD_DOCX_AS_MARKDOWN = 'download_docx_as_markdown',
  COPY_DOCX_AS_MARKDOWN = 'copy_docx_as_markdown',
  VIEW_DOCX_AS_MARKDOWN = 'view_docx_as_markdown',
  EXPORT_DOCX_AS_HTML = 'export_docx_as_html',
  EXPORT_DOCX_AS_PDF = 'export_docx_as_pdf',
  EXPORT_SHEET_OR_BITABLE = 'export_sheet_or_bitable',
  SAVE_TO_FEISHU = 'save_to_feishu',
  CLIP_WEBPAGE_AS_MARKDOWN = 'clip_webpage_as_markdown',
  OPEN_SIDEPANEL = 'open_sidepanel',
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MenuItemId.OPEN_SIDEPANEL,
      title: chrome.i18n.getMessage('open_sidepanel') || '打开 Edge 侧边栏工作台',
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.DOWNLOAD_DOCX_AS_MARKDOWN,
      title: chrome.i18n.getMessage('download_docx_as_markdown') || '下载为 Markdown',
      documentUrlPatterns: sharedDocumentUrlPatterns,
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.COPY_DOCX_AS_MARKDOWN,
      title: chrome.i18n.getMessage('copy_docx_as_markdown') || '复制为 Markdown',
      documentUrlPatterns: sharedDocumentUrlPatterns,
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.VIEW_DOCX_AS_MARKDOWN,
      title: chrome.i18n.getMessage('view_docx_as_markdown') || '查看为 Markdown',
      documentUrlPatterns: sharedDocumentUrlPatterns,
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.EXPORT_DOCX_AS_HTML,
      title: chrome.i18n.getMessage('export_docx_as_html') || '导出为单文件 HTML',
      documentUrlPatterns: sharedDocumentUrlPatterns,
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.EXPORT_DOCX_AS_PDF,
      title: chrome.i18n.getMessage('export_docx_as_pdf') || '导出为矢量 PDF',
      documentUrlPatterns: sharedDocumentUrlPatterns,
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.EXPORT_SHEET_OR_BITABLE,
      title:
        chrome.i18n.getMessage('export_sheet_or_bitable') ||
        '导出电子表格 / 多维表格',
      documentUrlPatterns: sharedDocumentUrlPatterns,
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.SAVE_TO_FEISHU,
      title:
        chrome.i18n.getMessage('save_to_feishu') || '一键转存到我的飞书空间',
      contexts: ['page', 'editable'],
    })

    chrome.contextMenus.create({
      id: MenuItemId.CLIP_WEBPAGE_AS_MARKDOWN,
      title:
        chrome.i18n.getMessage('clip_webpage_as_markdown') ||
        '剪藏当前网页为 Markdown',
      contexts: ['page'],
    })
  })
})

const openSidePanelForTab = async (tab?: chrome.tabs.Tab) => {
  try {
    const sp = (
      chrome as unknown as {
        sidePanel?: {
          open: (opts: { tabId?: number; windowId?: number }) => Promise<void>
        }
      }
    ).sidePanel
    if (!sp) return
    if (tab?.windowId !== undefined) {
      await sp.open({ windowId: tab.windowId })
    } else if (tab?.id !== undefined) {
      await sp.open({ tabId: tab.id })
    }
  } catch (err) {
    console.warn('[FeishuEdgePro] sidePanel.open failed:', err)
  }
}

const executeScriptByFlag = async (
  flag: string | number,
  tabId: number,
  tab?: chrome.tabs.Tab,
) => {
  switch (flag) {
    case MenuItemId.OPEN_SIDEPANEL:
    case Flag.OpenSidePanel:
      await openSidePanelForTab(tab)
      break
    case MenuItemId.DOWNLOAD_DOCX_AS_MARKDOWN:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/download-lark-docx-as-markdown.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.COPY_DOCX_AS_MARKDOWN:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/copy-lark-docx-as-markdown.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.VIEW_DOCX_AS_MARKDOWN:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/view-lark-docx-as-markdown.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.EXPORT_DOCX_AS_HTML:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/export-lark-docx-as-html.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.EXPORT_DOCX_AS_PDF:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/export-lark-docx-as-pdf.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.EXPORT_SHEET_OR_BITABLE:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/export-lark-sheet-or-bitable.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.CLIP_WEBPAGE_AS_MARKDOWN:
      await chrome.scripting.executeScript({
        files: ['bundles/scripts/clip-webpage.js'],
        target: { tabId },
        world: 'MAIN',
      })
      break
    case MenuItemId.SAVE_TO_FEISHU:
      if (isFeishuTab(tab?.url)) {
        await chrome.scripting.executeScript({
          files: ['bundles/scripts/save-to-feishu.js'],
          target: { tabId },
          world: 'MAIN',
        })
      } else {
        // On non-Feishu pages, extract directly via MAIN world + send result back
        const results = await chrome.scripting.executeScript({
          target: { tabId },
          world: 'MAIN',
          func: () => {
            const title = (document.title || '网页剪藏').trim()
            const root =
              document.querySelector<HTMLElement>(
                'article, main, [role="main"], #js_content, .markdown-body',
              ) ?? document.body
            const text = (root.innerText || '').trim()
            return {
              title,
              markdown: `# ${title}\n\n> 原文链接：${window.location.href}\n\n${text}`,
              sourceUrl: window.location.href,
            }
          },
        })
        const extracted = results?.[0]?.result
        if (extracted) {
          const writeRes = await executeWriteBackToFeishu({
            title: extracted.title,
            markdown: extracted.markdown,
            sourceUrl: extracted.sourceUrl,
          })
          if (writeRes.url) {
            await chrome.tabs.create({ url: writeRes.url })
          }
        }
      }
      break
    default:
      break
  }
}

chrome.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
  if (tab?.id !== undefined) {
    executeScriptByFlag(menuItemId, tab.id, tab).catch(console.error)
  }
})

// Edge / Chrome keyboard shortcuts
chrome.commands.onCommand.addListener(command => {
  void (async () => {
    const activeTabs = await chrome.tabs.query({
      currentWindow: true,
      active: true,
    })
    const activeTab = activeTabs[0]
    if (!activeTab?.id) return
    await executeScriptByFlag(command, activeTab.id, activeTab)
  })().catch(console.error)
})

chrome.runtime.onMessage.addListener((_message, sender, _sendResponse) => {
  const sendResponse = _sendResponse as unknown as (payload?: unknown) => void
  const execWithArgs = chrome.scripting.executeScript as unknown as (
    injection: Record<string, unknown>,
  ) => Promise<unknown[]>
  const raw = _message as Record<string, unknown>

  // 1. Write-back to user's own Feishu space
  if (raw['type'] === 'FEP_WRITE_BACK_REQUEST') {
    const payload = raw['payload'] as {
      title: string
      markdown: string
      imagesDataUrl?: Record<string, string>
      sourceUrl?: string
      openTab?: boolean
    }
    executeWriteBackToFeishu(payload)
      .then(async result => {
        // Notify originating tab's Toast if present
        if (sender.tab?.id !== undefined) {
          await execWithArgs({
            target: { tabId: sender.tab.id },
            world: 'MAIN',
            args: [result],
            func: (res: { url: string; warning?: string; mode: string }) => {
              const win = window as unknown as {
                Toast?: {
                  remove: (k: string) => void
                  success: (o: { content: string; duration?: number }) => void
                  info: (o: { content: string; duration?: number }) => void
                }
              }
              win.Toast?.remove('fep-save-to-feishu')
              if (res.warning) {
                win.Toast?.info({ content: res.warning, duration: 7000 })
              } else {
                win.Toast?.success({
                  content: `已成功转存到你的飞书空间！（${res.mode === 'openapi' ? 'API 模式' : '登录态模式'}）`,
                  duration: 5000,
                })
              }
            },
          }).catch(() => {})
        }
        if (payload.openTab !== false && result.url) {
          await chrome.tabs.create({ url: result.url })
        }
        sendResponse({ ok: true, result })
      })
      .catch(async err => {
        const errorMsg = err instanceof Error ? err.message : String(err)
        if (sender.tab?.id !== undefined) {
          await execWithArgs({
            target: { tabId: sender.tab.id },
            world: 'MAIN',
            args: [errorMsg],
            func: (msg: string) => {
              const win = window as unknown as {
                Toast?: {
                  remove: (k: string) => void
                  error: (o: { content: string; duration?: number }) => void
                }
              }
              win.Toast?.remove('fep-save-to-feishu')
              win.Toast?.error({ content: `转存飞书失败：${msg}`, duration: 6000 })
            },
          }).catch(() => {})
        }
        sendResponse({ ok: false, error: errorMsg })
      })
    return true
  }

  // 2. Test Feishu Open Platform API credentials
  if (raw['type'] === 'FEP_TEST_OPENAPI') {
    testOpenApiConnection()
      .then(res => sendResponse(res))
      .catch(err =>
        sendResponse({
          ok: false,
          message: err instanceof Error ? err.message : String(err),
        }),
      )
    return true
  }

  // 3. Trigger Wiki tree auto-scan on a target Feishu tab
  if (raw['type'] === 'FEP_START_WIKI_SCAN') {
    void (async () => {
      try {
        const tabId =
          typeof raw['tabId'] === 'number'
            ? raw['tabId']
            : (
                await chrome.tabs.query({
                  currentWindow: true,
                  active: true,
                })
              )[0]?.id
        if (tabId === undefined) {
          sendResponse({ ok: false, error: '未找到活动标签页' })
          return
        }
        const scanMode = raw['mode'] === 'subtree' ? 'subtree' : 'space'
        await execWithArgs({
          target: { tabId },
          world: 'MAIN',
          args: [scanMode],
          func: (m: string) => {
            ;(window as unknown as Record<string, unknown>)[
              '__FEP_WIKI_SCAN_MODE__'
            ] = m
          },
        })
        await chrome.scripting.executeScript({
          files: ['bundles/scripts/scan-wiki-tree.js'],
          target: { tabId },
          world: 'MAIN',
        })
        sendResponse({ ok: true })
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    })()
    return true
  }

  // 4. Standard Flag execution
  const message = _message as Message
  if (message?.flag) {
    const executeScript = async () => {
      const activeTabs = await chrome.tabs.query({
        currentWindow: true,
        active: true,
      })

      const activeTab = activeTabs[0]
      const activeTabId = activeTab?.id

      if (activeTabs.length >= 1 && activeTabId !== undefined) {
        await executeScriptByFlag(message.flag, activeTabId, activeTab)
      }
    }

    executeScript()
      .then(() => sendResponse({ ok: true }))
      .catch(err => {
        console.error(err)
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      })

    return true
  }

  return false
})

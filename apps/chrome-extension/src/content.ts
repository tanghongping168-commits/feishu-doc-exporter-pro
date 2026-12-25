import { EventName, Flag, portImpl } from './common/message'
import { SettingKey, fallbackSettings } from './common/settings'

let disposables: (() => void)[] = []

const dispose = (): void => {
  disposables.forEach(disposable => {
    disposable()
  })
  disposables = []
}

const STORAGE_POS_KEY = 'fep_dock_top_px'
const STORAGE_COLLAPSED_KEY = 'fep_dock_collapsed'

const initFloatingDock = async (): Promise<void> => {
  try {
    const stored = await chrome.storage.sync.get([SettingKey.FloatingToolbar])
    const enabled =
      stored[SettingKey.FloatingToolbar] ??
      fallbackSettings[SettingKey.FloatingToolbar]
    if (!enabled) return
  } catch {
    // default enabled
  }

  const root = document.body
  if (!root) return

  const existing = document.getElementById('fep-floating-dock')
  existing?.remove()

  const style = document.createElement('style')
  style.id = 'fep-floating-dock-style'
  style.textContent = `
    #fep-floating-dock {
      position: fixed;
      right: 16px;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 6px;
      border-radius: 22px;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(10px);
      border: 1px solid rgba(31, 35, 41, 0.12);
      box-shadow: 0 6px 20px rgba(31, 35, 41, 0.14);
      user-select: none;
      transition: box-shadow 0.2s ease, opacity 0.2s ease;
    }
    @media (prefers-color-scheme: dark) {
      #fep-floating-dock {
        background: rgba(28, 31, 38, 0.94);
        border-color: rgba(255, 255, 255, 0.14);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
      }
    }
    #fep-floating-dock .fep-drag-handle {
      width: 24px;
      height: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: grab;
      color: #8f959e;
      font-size: 10px;
      line-height: 1;
    }
    #fep-floating-dock .fep-drag-handle:active {
      cursor: grabbing;
    }
    #fep-floating-dock button[data-cdc-button-type] {
      width: 34px;
      height: 34px;
      border: none;
      border-radius: 50%;
      background: transparent;
      color: #1f2329;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      position: relative;
      transition: background 0.15s ease, color 0.15s ease, transform 0.15s ease;
    }
    @media (prefers-color-scheme: dark) {
      #fep-floating-dock button[data-cdc-button-type] {
        color: #e8eaed;
      }
    }
    #fep-floating-dock button[data-cdc-button-type]:hover {
      background: rgba(51, 112, 255, 0.12);
      color: #3370ff;
      transform: scale(1.06);
    }
    #fep-floating-dock.fep-collapsed .fep-collapsible {
      display: none;
    }
  `

  const dock = document.createElement('div')
  dock.id = 'fep-floating-dock'

  const savedTop = Number(localStorage.getItem(STORAGE_POS_KEY) ?? '')
  const initialTop =
    Number.isFinite(savedTop) && savedTop >= 60 && savedTop <= window.innerHeight - 80
      ? savedTop
      : Math.max(120, Math.round(window.innerHeight * 0.42))
  dock.style.top = `${initialTop}px`

  const isInitiallyCollapsed = localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1'
  if (isInitiallyCollapsed) {
    dock.classList.add('fep-collapsed')
  }

  // Drag handle
  const handle = document.createElement('div')
  handle.className = 'fep-drag-handle'
  handle.title = '上下拖拽悬浮工具栏'
  handle.textContent = '⋯'
  dock.appendChild(handle)

  let dragging = false
  let startY = 0
  let startTop = initialTop

  const onMouseMove = (e: MouseEvent) => {
    if (!dragging) return
    const nextTop = Math.min(
      window.innerHeight - 60,
      Math.max(56, startTop + (e.clientY - startY)),
    )
    dock.style.top = `${nextTop}px`
  }

  const onMouseUp = () => {
    if (!dragging) return
    dragging = false
    const finalTop = parseInt(dock.style.top, 10)
    if (Number.isFinite(finalTop)) {
      localStorage.setItem(STORAGE_POS_KEY, String(finalTop))
    }
  }

  handle.addEventListener('mousedown', e => {
    dragging = true
    startY = e.clientY
    startTop = parseInt(dock.style.top, 10) || initialTop
    e.preventDefault()
  })
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)

  const actions = [
    {
      type: 'toggle',
      title: '展开 / 收起工具栏',
      collapsible: false,
      svg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z"/></svg>`,
      onClick: () => {
        const collapsed = dock.classList.toggle('fep-collapsed')
        localStorage.setItem(STORAGE_COLLAPSED_KEY, collapsed ? '1' : '0')
      },
    },
    {
      type: 'sidepanel',
      title: '打开 Edge 侧边栏工作台 (Alt+Shift+S)',
      collapsible: true,
      svg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/></svg>`,
      onClick: () => {
        chrome.runtime.sendMessage({ flag: Flag.OpenSidePanel }).catch(console.error)
      },
    },
    {
      type: 'copy',
      title: '复制为 Markdown (Alt+Shift+C)',
      collapsible: true,
      svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
      onClick: () => {
        chrome.runtime
          .sendMessage({ flag: Flag.ExecuteCopyScript })
          .catch(console.error)
      },
    },
    {
      type: 'download',
      title: '下载为 Markdown (Alt+Shift+E)',
      collapsible: true,
      svg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`,
      onClick: () => {
        chrome.runtime
          .sendMessage({ flag: Flag.ExecuteDownloadScript })
          .catch(console.error)
      },
    },
    {
      type: 'html',
      title: '导出为单文件离线 HTML',
      collapsible: true,
      svg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
      onClick: () => {
        chrome.runtime
          .sendMessage({ flag: Flag.ExecuteExportHtmlScript })
          .catch(console.error)
      },
    },
    {
      type: 'pdf',
      title: '导出为矢量 PDF',
      collapsible: true,
      svg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/></svg>`,
      onClick: () => {
        chrome.runtime
          .sendMessage({ flag: Flag.ExecuteExportPdfScript })
          .catch(console.error)
      },
    },
    {
      type: 'save-feishu',
      title: '一键转存到我的飞书空间 (Alt+Shift+F)',
      collapsible: true,
      svg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M12 12v9"/><path d="m16 16-4-4-4 4"/></svg>`,
      onClick: () => {
        chrome.runtime
          .sendMessage({ flag: Flag.ExecuteSaveToFeishuScript })
          .catch(console.error)
      },
    },
  ]

  for (const act of actions) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.setAttribute('data-cdc-button-type', act.type)
    btn.title = act.title
    btn.innerHTML = act.svg
    if (act.collapsible) {
      btn.classList.add('fep-collapsible')
    }
    btn.addEventListener('click', act.onClick)
    dock.appendChild(btn)
  }

  document.head.appendChild(style)
  root.appendChild(dock)

  disposables.push(() => {
    window.removeEventListener('mousemove', onMouseMove)
    window.removeEventListener('mouseup', onMouseUp)
    dock.remove()
    style.remove()
  })
}

const checkCapture = async () => {
  try {
    const { manualCaptureActive } = await chrome.storage.local.get(
      'manualCaptureActive',
    )
    if (manualCaptureActive) {
      chrome.runtime
        .sendMessage({
          type: 'CDC_CAPTURED_DOCUMENT',
          url: window.location.href,
          title: document.title || 'Untitled Document',
        })
        .catch(console.error)
    }
  } catch (e) {
    console.error('Failed to report capture state:', e)
  }
}

function initContent(): void {
  void initFloatingDock()
  void checkCapture()
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  initContent()
} else {
  window.addEventListener('load', initContent, false)
}

// SPA route change watcher
let lastPathname: string = location.pathname
const urlChangeObserver: MutationObserver = new MutationObserver(() => {
  const pathname = location.pathname
  if (pathname !== lastPathname) {
    lastPathname = pathname
    dispose()
    initContent()
  }
})
urlChangeObserver.observe(document.body, { childList: true })

portImpl.receiver.on(EventName.GetSettings, async keys => {
  return await chrome.storage.sync.get(keys)
})

if (import.meta.env.DEV) {
  portImpl.receiver.on(EventName.Console, data => {
    console.log('MAIN World Console:', ...data)
  })
}

const isFeishuDocUrl = (urlStr: string): boolean => {
  try {
    const url = new URL(urlStr)
    const hostname = url.hostname
    const pathname = url.pathname

    const isFeishuDomain =
      hostname.endsWith('.feishu.cn') ||
      hostname.endsWith('.feishu.net') ||
      hostname.endsWith('.larksuite.com') ||
      hostname.endsWith('.feishu-pre.net') ||
      hostname.endsWith('.larkoffice.com') ||
      hostname.endsWith('.larkenterprise.com')

    if (!isFeishuDomain) return false

    return (
      pathname.includes('/docx/') ||
      pathname.includes('/wiki/') ||
      pathname.includes('/doc/')
    )
  } catch {
    return false
  }
}

document.addEventListener(
  'click',
  e => {
    const handle = async () => {
      try {
        const { manualCaptureActive } = await chrome.storage.local.get(
          'manualCaptureActive',
        )
        if (!manualCaptureActive) return

        const target = e.target as HTMLElement
        const anchor = target.closest('a')
        if (anchor?.href) {
          const url = anchor.href
          if (isFeishuDocUrl(url)) {
            if (anchor.target !== '_blank') {
              window.open(url, '_blank')
              e.preventDefault()
              e.stopPropagation()
            }
          }
        }
      } catch (err) {
        console.error('Error in manual capture click handler:', err)
      }
    }
    void handle()
  },
  { capture: true },
)

// Bridge MAIN-world script postMessages to extension runtime
window.addEventListener('message', event => {
  if (event.source !== window) return
  const data = event.data as Record<string, unknown> | null
  if (!data) return

  if (data['type'] === 'CDC_EXTRACTED_DATA_INTERNAL') {
    void chrome.runtime.sendMessage({
      type: data['success'] ? 'CDC_EXTRACTION_SUCCESS' : 'CDC_EXTRACTION_ERROR',
      data: data['data'],
      error: data['error'],
    })
  } else if (data['type'] === 'FEP_WRITE_BACK_INTERNAL') {
    void chrome.runtime.sendMessage({
      type: 'FEP_WRITE_BACK_REQUEST',
      payload: data['payload'],
    })
  } else if (data['type'] === 'FEP_WIKI_SCAN_PROGRESS_INTERNAL') {
    void chrome.runtime.sendMessage({
      type: 'FEP_WIKI_SCAN_PROGRESS',
      scanned: data['scanned'],
      currentTitle: data['currentTitle'],
    })
  } else if (data['type'] === 'FEP_WIKI_SCAN_SUCCESS_INTERNAL') {
    void chrome.runtime.sendMessage({
      type: 'FEP_WIKI_SCAN_SUCCESS',
      data: data['data'],
    })
  } else if (data['type'] === 'FEP_WIKI_SCAN_ERROR_INTERNAL') {
    void chrome.runtime.sendMessage({
      type: 'FEP_WIKI_SCAN_ERROR',
      error: data['error'],
    })
  }
})

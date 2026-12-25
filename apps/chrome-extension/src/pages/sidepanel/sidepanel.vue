<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  Download,
  Copy,
  Eye,
  FileCode2,
  Printer,
  Table2,
  CloudUpload,
  Scissors,
  FolderTree,
  FolderOpen,
  Archive,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  Settings,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Loader2,
  History,
  Sparkles,
  Maximize2,
} from 'lucide-vue-next'
import { fs, configure } from '@zip.js/zip.js'
import type { WikiTreeNode } from '@dolphin/lark'
import { Flag } from '@/common/message'
import { safeNormalizeFileName } from '@/lib/utils'
import {
  isDirectoryPickerSupported,
  pickExportDirectory,
  writeFilesToDirectory,
  loadBatchCheckpoints,
  markBatchCheckpoint,
  clearBatchCheckpoints,
  loadExportHistory,
  appendExportHistory,
  clearExportHistory,
  type ExportHistoryItem,
} from '@/lib/fs-exporter'
import { useInitLocale } from '../shared/i18n'
import { useInitTheme } from '../shared/theme'

configure({ useWebWorkers: false })

useInitLocale()
useInitTheme()

type TabName = 'current' | 'batch' | 'history'
const activeTab = ref<TabName>('current')

// Active browser tab state
interface PageInfo {
  tabId?: number
  title: string
  url: string
  kind: 'feishu-docx' | 'feishu-wiki' | 'feishu-sheet' | 'feishu-bitable' | 'web' | 'other'
}

const currentPage = ref<PageInfo>({
  title: '检测中...',
  url: '',
  kind: 'other',
})

const classifyUrl = (url: string): PageInfo['kind'] => {
  try {
    const u = new URL(url)
    const h = u.hostname
    const isFeishu =
      h.endsWith('.feishu.cn') ||
      h.endsWith('.feishu.net') ||
      h.endsWith('.larksuite.com') ||
      h.endsWith('.feishu-pre.net') ||
      h.endsWith('.larkoffice.com') ||
      h.endsWith('.larkenterprise.com')
    if (isFeishu) {
      if (u.pathname.includes('/wiki/')) return 'feishu-wiki'
      if (u.pathname.includes('/sheets/') || u.pathname.includes('/sheet/'))
        return 'feishu-sheet'
      if (u.pathname.includes('/base/')) return 'feishu-bitable'
      return 'feishu-docx'
    }
    if (u.protocol === 'http:' || u.protocol === 'https:') return 'web'
    return 'other'
  } catch {
    return 'other'
  }
}

const kindBadgeLabel = computed(() => {
  switch (currentPage.value.kind) {
    case 'feishu-wiki':
      return '飞书知识库 Wiki'
    case 'feishu-docx':
      return '飞书云文档 Docx'
    case 'feishu-sheet':
      return '飞书电子表格'
    case 'feishu-bitable':
      return '飞书多维表格'
    case 'web':
      return '普通网页'
    default:
      return '系统页'
  }
})

const isFeishuPage = computed(() =>
  currentPage.value.kind.startsWith('feishu-'),
)

const refreshCurrentTab = async () => {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    })
    if (tab) {
      currentPage.value = {
        tabId: tab.id,
        title: tab.title || '未命名页面',
        url: tab.url || '',
        kind: classifyUrl(tab.url || ''),
      }
    }
  } catch {
    // ignore
  }
}

const actionStatus = ref<{ ok: boolean; text: string } | null>(null)
const triggerFlag = async (flag: Flag, label: string) => {
  actionStatus.value = { ok: true, text: `已触发：${label}...` }
  try {
    await chrome.runtime.sendMessage({ flag })
    setTimeout(() => {
      void refreshHistory()
    }, 1200)
  } catch (err) {
    actionStatus.value = {
      ok: false,
      text: `执行失败：${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

// =========================================================================
// Wiki Auto-Scan & Batch Export Engine (Direct Folder + ZIP + Resume)
// =========================================================================
interface FlatBatchItem {
  id: string
  title: string
  url: string
  objType: string
  folderSegments: string[]
  selected: boolean
  status: 'pending' | 'loading' | 'success' | 'failed' | 'skipped'
  error?: string
}

interface ExtractedFile {
  path: string
  content: string
  isBinary: boolean
}

interface ExtractionResult {
  title: string
  files: ExtractedFile[]
}

const spaceName = ref('飞书知识库')
const batchItems = ref<FlatBatchItem[]>([])
const scanning = ref(false)
const scanProgressText = ref('')
const exportMode = ref<'folder' | 'zip'>(
  isDirectoryPickerSupported() ? 'folder' : 'zip',
)
const skipExported = ref(true)
const exporting = ref(false)
const isPaused = ref(false)
const logs = ref<Array<{ time: string; level: 'info' | 'ok' | 'err'; msg: string }>>([])
const checkpointCount = ref(0)

const addLog = (msg: string, level: 'info' | 'ok' | 'err' = 'info') => {
  const time = new Date().toTimeString().slice(0, 8)
  logs.value.unshift({ time, level, msg })
  if (logs.value.length > 120) logs.value.pop()
}

const normalizeUrl = (url: string): string => {
  try {
    const u = new URL(url)
    return u.origin + u.pathname
  } catch {
    return url
  }
}

const flattenWikiNodes = (
  nodes: WikiTreeNode[],
  parentSegments: string[],
  out: FlatBatchItem[],
) => {
  for (const node of nodes) {
    const safeTitle = safeNormalizeFileName(node.title || '未命名文档')
    out.push({
      id: `w_${node.wikiToken}`,
      title: node.title || '未命名文档',
      url: node.url,
      objType: node.objType,
      folderSegments: [...parentSegments],
      selected: node.objType === 'docx' || node.objType === 'wiki',
      status: 'pending',
    })
    if (node.children && node.children.length > 0) {
      flattenWikiNodes(node.children, [...parentSegments, safeTitle], out)
    }
  }
}

const startWikiScan = async (mode: 'space' | 'subtree') => {
  await refreshCurrentTab()
  if (!currentPage.value.tabId) return
  if (currentPage.value.kind !== 'feishu-wiki') {
    addLog('请先切换到飞书知识库（/wiki/...）页面后再扫描目录树', 'err')
    return
  }

  scanning.value = true
  scanProgressText.value = '正在连接知识库接口...'
  addLog(
    `开始自动扫描${mode === 'space' ? '整个知识库' : '当前节点子树'}...`,
    'info',
  )

  const res = (await chrome.runtime.sendMessage({
    type: 'FEP_START_WIKI_SCAN',
    tabId: currentPage.value.tabId,
    mode,
  })) as { ok?: boolean; error?: string }

  if (!res?.ok) {
    scanning.value = false
    scanProgressText.value = ''
    addLog(`启动扫描失败：${res?.error ?? '未知错误'}`, 'err')
  }
}

const selectedCount = computed(
  () => batchItems.value.filter(i => i.selected).length,
)
const doneCount = computed(
  () =>
    batchItems.value.filter(
      i => i.selected && (i.status === 'success' || i.status === 'skipped'),
    ).length,
)
const failedCount = computed(
  () => batchItems.value.filter(i => i.status === 'failed').length,
)

const toggleSelectAll = (checked: boolean) => {
  for (const item of batchItems.value) {
    item.selected = checked
  }
}

const waitTabLoaded = (tabId: number): Promise<void> =>
  new Promise(resolve => {
    const listener = (tid: number, info: { status?: string }) => {
      if (tid === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener)
        resolve()
      }
    }
    chrome.tabs.onUpdated.addListener(listener)
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener)
      resolve()
    }, 20_000)
  })

const waitDocxReady = async (tabId: number): Promise<boolean> => {
  for (let i = 0; i < 30; i++) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: () => {
          const w = window as unknown as {
            PageMain?: { blockManager?: { rootBlockModel?: unknown } }
          }
          return Boolean(w.PageMain?.blockManager?.rootBlockModel)
        },
      })
      if (results?.[0]?.result) return true
    } catch {
      // retry
    }
    await new Promise(r => setTimeout(r, 800))
  }
  return false
}

const extractSingleDoc = async (item: FlatBatchItem): Promise<ExtractionResult> => {
  let tabId: number | undefined
  let openedWindowId: number | undefined

  try {
    const allTabs = await chrome.tabs.query({})
    const existing = allTabs.find(
      t => t.url && normalizeUrl(t.url) === normalizeUrl(item.url),
    )

    if (existing?.id !== undefined) {
      tabId = existing.id
    } else {
      const win = await chrome.windows.create({
        url: item.url,
        focused: false,
        width: 1080,
        height: 760,
      })
      openedWindowId = win?.id
      tabId = win?.tabs?.[0]?.id
      if (tabId === undefined) throw new Error('无法创建后台解析窗口')
      await waitTabLoaded(tabId)
    }

    const ready = await waitDocxReady(tabId)
    if (!ready) throw new Error('文档加载超时（或非新版 Docx 文档）')

    const resultPromise = new Promise<ExtractionResult>((resolve, reject) => {
      const timeout = setTimeout(() => {
        chrome.runtime.onMessage.removeListener(onMsg)
        reject(new Error('提取文档超时'))
      }, 90_000)

      const onMsg = (
        msg: Record<string, unknown>,
        sender: chrome.runtime.MessageSender,
      ): undefined => {
        if (sender.tab?.id !== tabId) return undefined
        if (msg['type'] === 'CDC_EXTRACTION_SUCCESS') {
          clearTimeout(timeout)
          chrome.runtime.onMessage.removeListener(onMsg)
          resolve(msg['data'] as ExtractionResult)
        } else if (msg['type'] === 'CDC_EXTRACTION_ERROR') {
          clearTimeout(timeout)
          chrome.runtime.onMessage.removeListener(onMsg)
          reject(new Error(String(msg['error'] ?? '提取失败')))
        }
        return undefined
      }
      chrome.runtime.onMessage.addListener(onMsg)
    })

    await chrome.scripting.executeScript({
      files: ['bundles/scripts/extract-lark-docx.js'],
      target: { tabId },
      world: 'MAIN',
    })

    return await resultPromise
  } finally {
    if (openedWindowId !== undefined) {
      chrome.windows.remove(openedWindowId).catch(() => {})
    }
  }
}

const startBatchExport = async (onlyFailed = false) => {
  const targets = batchItems.value.filter(i =>
    onlyFailed ? i.status === 'failed' : i.selected,
  )
  if (targets.length === 0) {
    addLog('没有可导出的勾选文档', 'err')
    return
  }

  let dirHandle: FileSystemDirectoryHandle | null = null
  if (exportMode.value === 'folder') {
    try {
      dirHandle = await pickExportDirectory()
      addLog(`已选定本地目录：${dirHandle.name}`, 'ok')
    } catch (err) {
      addLog(
        `取消或无法选择目录：${err instanceof Error ? err.message : String(err)}`,
        'err',
      )
      return
    }
  }

  const checkpoints = skipExported.value ? await loadBatchCheckpoints() : {}
  const zipFs = exportMode.value === 'zip' ? new fs.FS() : null
  let exportedCount = 0
  let skippedCount = 0

  exporting.value = true
  isPaused.value = false

  for (const item of targets) {
    if (!exporting.value) break
    while (isPaused.value && exporting.value) {
      await new Promise(r => setTimeout(r, 300))
    }
    if (!exporting.value) break

    const normUrl = normalizeUrl(item.url)
    if (skipExported.value && checkpoints[normUrl] && !onlyFailed) {
      item.status = 'skipped'
      skippedCount++
      addLog(`增量跳过（已导出）：${item.title}`, 'info')
      continue
    }

    item.status = 'loading'
    item.error = undefined
    addLog(`正在导出：${item.title}`, 'info')

    try {
      const res = await extractSingleDoc(item)
      const rootFolder = safeNormalizeFileName(spaceName.value || 'FeishuWiki')
      const segments = [rootFolder, ...item.folderSegments]

      if (dirHandle) {
        await writeFilesToDirectory(
          dirHandle,
          segments,
          res.files.map(f => ({
            relativePath: f.path,
            content: f.content,
            isBinary: f.isBinary,
          })),
        )
      } else if (zipFs) {
        const prefix = segments.join('/')
        for (const f of res.files) {
          const fullPath = `${prefix}/${f.path}`
          if (f.isBinary) {
            const blob = await (await fetch(f.content)).blob()
            zipFs.addBlob(fullPath, blob)
          } else {
            zipFs.addText(fullPath, f.content)
          }
        }
      }

      await markBatchCheckpoint(normUrl, item.title)
      checkpointCount.value = Object.keys(await loadBatchCheckpoints()).length
      item.status = 'success'
      exportedCount++
      addLog(`导出成功：${item.title}`, 'ok')
    } catch (err) {
      item.status = 'failed'
      item.error = err instanceof Error ? err.message : String(err)
      addLog(`导出失败「${item.title}」：${item.error}`, 'err')
    }
  }

  if (zipFs && exportedCount > 0) {
    addLog(`正在打包 ${exportedCount} 篇文档为 ZIP...`, 'info')
    const blob = await zipFs.exportBlob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${safeNormalizeFileName(spaceName.value)}-${new Date().toISOString().slice(0, 10)}.zip`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  exporting.value = false
  isPaused.value = false

  addLog(
    `批量任务结束：成功 ${exportedCount} 篇，增量跳过 ${skippedCount} 篇，失败 ${failedCount.value} 篇`,
    exportedCount > 0 ? 'ok' : 'info',
  )

  await appendExportHistory({
    title: `${spaceName.value}（批量 ${exportedCount} 篇）`,
    action: 'batch',
    sourceUrl: currentPage.value.url,
    status: exportedCount > 0 || skippedCount > 0 ? 'success' : 'error',
    detail: `成功 ${exportedCount} / 跳过 ${skippedCount} / 失败 ${failedCount.value}（${exportMode.value === 'folder' ? '直写目录' : 'ZIP'}）`,
  })
  await refreshHistory()
}

const handleClearCheckpoints = async () => {
  await clearBatchCheckpoints()
  checkpointCount.value = 0
  addLog('已清空断点续传缓存，下次将全量重新导出', 'info')
}

// =========================================================================
// History
// =========================================================================
const historyList = ref<ExportHistoryItem[]>([])

const refreshHistory = async () => {
  historyList.value = await loadExportHistory()
}

const handleClearHistory = async () => {
  await clearExportHistory()
  historyList.value = []
}

const openUrl = (url: string) => {
  chrome.tabs.create({ url }).catch(() => {})
}

const openOptions = () => {
  chrome.runtime.openOptionsPage()
}

const openFullBatchPage = () => {
  chrome.tabs.create({
    url: chrome.runtime.getURL('pages/batch-download.html'),
  })
}

// Runtime message listener for wiki scan events
const onRuntimeMessage = (msg: Record<string, unknown>): undefined => {
  if (msg['type'] === 'FEP_WIKI_SCAN_PROGRESS') {
    scanProgressText.value = `已发现 ${String(msg['scanned'] ?? 0)} 篇：${String(msg['currentTitle'] ?? '')}`
  } else if (msg['type'] === 'FEP_WIKI_SCAN_SUCCESS') {
    scanning.value = false
    scanProgressText.value = ''
    const data = msg['data'] as {
      spaceName: string
      nodes: WikiTreeNode[]
      totalCount: number
    }
    spaceName.value = data.spaceName || '飞书知识库'
    const flattened: FlatBatchItem[] = []
    flattenWikiNodes(data.nodes, [], flattened)
    batchItems.value = flattened
    addLog(
      `扫描完成！共获取「${spaceName.value}」下 ${flattened.length} 个节点`,
      'ok',
    )
  } else if (msg['type'] === 'FEP_WIKI_SCAN_ERROR') {
    scanning.value = false
    scanProgressText.value = ''
    addLog(`扫描失败：${String(msg['error'] ?? '未知错误')}`, 'err')
  }
  return undefined
}

const onTabActivated = () => {
  void refreshCurrentTab()
}
const onTabUpdated = (_tabId: number, info: { status?: string; url?: string }) => {
  if (info.status === 'complete' || info.url) {
    void refreshCurrentTab()
  }
}

onMounted(async () => {
  await refreshCurrentTab()
  await refreshHistory()
  checkpointCount.value = Object.keys(await loadBatchCheckpoints()).length
  chrome.runtime.onMessage.addListener(onRuntimeMessage)
  chrome.tabs.onActivated.addListener(onTabActivated)
  chrome.tabs.onUpdated.addListener(onTabUpdated)
})

onUnmounted(() => {
  chrome.runtime.onMessage.removeListener(onRuntimeMessage)
  chrome.tabs.onActivated.removeListener(onTabActivated)
  chrome.tabs.onUpdated.removeListener(onTabUpdated)
})
</script>

<template>
  <div class="min-h-screen bg-background text-foreground flex flex-col text-sm">
    <!-- Top Header -->
    <header class="sticky top-0 z-10 border-b bg-background/95 backdrop-blur px-3.5 py-2.5">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2 min-w-0">
          <Sparkles class="size-4 text-blue-600 shrink-0" />
          <span class="font-semibold truncate">Feishu Edge Pro</span>
        </div>
        <div class="flex items-center gap-1">
          <button
            class="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
            title="刷新当前页状态"
            @click="refreshCurrentTab"
          >
            <RefreshCw class="size-3.5" />
          </button>
          <button
            class="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
            title="打开完整批量工作台"
            @click="openFullBatchPage"
          >
            <Maximize2 class="size-3.5" />
          </button>
          <button
            class="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
            title="插件设置（排版 & 写回飞书配置）"
            @click="openOptions"
          >
            <Settings class="size-3.5" />
          </button>
        </div>
      </div>

      <!-- Current Page Context Pill -->
      <div class="mt-2 rounded-md border bg-muted/40 px-2.5 py-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium truncate">{{ currentPage.title }}</span>
          <span
            class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
            :class="
              isFeishuPage
                ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300'
            "
          >
            {{ kindBadgeLabel }}
          </span>
        </div>
      </div>

      <!-- Nav Tabs -->
      <div class="mt-2.5 grid grid-cols-3 gap-1 rounded-md bg-muted p-1 text-xs">
        <button
          class="rounded py-1.5 font-medium transition"
          :class="
            activeTab === 'current'
              ? 'bg-background shadow-sm text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="activeTab = 'current'"
        >
          当前页操作
        </button>
        <button
          class="rounded py-1.5 font-medium transition"
          :class="
            activeTab === 'batch'
              ? 'bg-background shadow-sm text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="activeTab = 'batch'"
        >
          Wiki 批量 ({{ batchItems.length }})
        </button>
        <button
          class="rounded py-1.5 font-medium transition"
          :class="
            activeTab === 'history'
              ? 'bg-background shadow-sm text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="activeTab = 'history'; refreshHistory()"
        >
          历史 ({{ historyList.length }})
        </button>
      </div>
    </header>

    <!-- Tab 1: Current Page Actions -->
    <main v-if="activeTab === 'current'" class="flex-1 p-3.5 space-y-3">
      <div
        v-if="actionStatus"
        class="rounded-md border px-2.5 py-2 text-xs"
        :class="
          actionStatus.ok
            ? 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300'
            : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
        "
      >
        {{ actionStatus.text }}
      </div>

      <!-- Feishu Docx / Wiki Actions -->
      <section class="space-y-2">
        <h3 class="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          飞书文档导出
        </h3>
        <div class="grid grid-cols-2 gap-2">
          <button
            class="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs font-medium hover:bg-accent transition"
            @click="triggerFlag(Flag.ExecuteDownloadScript, '下载 Markdown')"
          >
            <Download class="size-4 text-blue-600 shrink-0" />
            <span>下载 Markdown</span>
          </button>
          <button
            class="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs font-medium hover:bg-accent transition"
            @click="triggerFlag(Flag.ExecuteCopyScript, '复制 Markdown')"
          >
            <Copy class="size-4 text-indigo-600 shrink-0" />
            <span>复制 Markdown</span>
          </button>
          <button
            class="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs font-medium hover:bg-accent transition"
            @click="triggerFlag(Flag.ExecuteExportHtmlScript, '导出单文件 HTML')"
          >
            <FileCode2 class="size-4 text-orange-600 shrink-0" />
            <span>单文件 HTML</span>
          </button>
          <button
            class="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs font-medium hover:bg-accent transition"
            @click="triggerFlag(Flag.ExecuteExportPdfScript, '导出矢量 PDF')"
          >
            <Printer class="size-4 text-rose-600 shrink-0" />
            <span>导出矢量 PDF</span>
          </button>
          <button
            class="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs font-medium hover:bg-accent transition"
            @click="triggerFlag(Flag.ExecuteViewScript, '预览 Markdown')"
          >
            <Eye class="size-4 text-teal-600 shrink-0" />
            <span>预览 Markdown</span>
          </button>
          <button
            class="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs font-medium hover:bg-accent transition"
            @click="triggerFlag(Flag.ExecuteExportSheetBitableScript, '导出表格/多维表格')"
          >
            <Table2 class="size-4 text-emerald-600 shrink-0" />
            <span>表格 / 多维表</span>
          </button>
        </div>
      </section>

      <!-- Write-back & Web Clipper -->
      <section class="space-y-2">
        <h3 class="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          转存自己空间 & 网页剪藏
        </h3>
        <button
          class="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-2.5 text-xs font-medium shadow-sm transition"
          @click="triggerFlag(Flag.ExecuteSaveToFeishuScript, '一键转存到我的飞书空间')"
        >
          <CloudUpload class="size-4" />
          <span>一键转存当前页面到我的飞书空间</span>
        </button>
        <button
          class="w-full flex items-center justify-center gap-2 rounded-lg border bg-card hover:bg-accent px-3 py-2 text-xs font-medium transition"
          @click="triggerFlag(Flag.ExecuteClipWebpageScript, '剪藏任意网页为 Markdown')"
        >
          <Scissors class="size-4 text-purple-600" />
          <span>通用网页剪藏（任意网站 → Markdown）</span>
        </button>
      </section>

      <!-- Quick Shortcuts -->
      <section class="rounded-lg border bg-muted/30 p-3 space-y-1.5 text-xs text-muted-foreground">
        <div class="font-medium text-foreground">Edge 快捷键速查</div>
        <div class="flex justify-between"><span>打开/关闭侧边栏</span><kbd class="px-1.5 py-0.5 rounded bg-background border text-[11px]">Alt+Shift+S</kbd></div>
        <div class="flex justify-between"><span>下载 Markdown</span><kbd class="px-1.5 py-0.5 rounded bg-background border text-[11px]">Alt+Shift+E</kbd></div>
        <div class="flex justify-between"><span>复制 Markdown</span><kbd class="px-1.5 py-0.5 rounded bg-background border text-[11px]">Alt+Shift+C</kbd></div>
        <div class="flex justify-between"><span>转存到我的飞书空间</span><kbd class="px-1.5 py-0.5 rounded bg-background border text-[11px]">Alt+Shift+F</kbd></div>
      </section>
    </main>

    <!-- Tab 2: Wiki Auto-Scan & Batch Export -->
    <main v-else-if="activeTab === 'batch'" class="flex-1 p-3.5 flex flex-col gap-3">
      <!-- Auto-Scan Controls -->
      <div class="rounded-lg border bg-card p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold flex items-center gap-1.5">
            <FolderTree class="size-4 text-blue-600" />
            Wiki 知识库一键抓树
          </span>
          <span class="text-[11px] text-muted-foreground">{{ spaceName }}</span>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button
            class="flex items-center justify-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-2.5 py-2 text-xs font-medium transition"
            :disabled="scanning || exporting"
            @click="startWikiScan('space')"
          >
            <Loader2 v-if="scanning" class="size-3.5 animate-spin" />
            <span>扫描整个知识库</span>
          </button>
          <button
            class="flex items-center justify-center gap-1.5 rounded-md border hover:bg-accent disabled:opacity-50 px-2.5 py-2 text-xs font-medium transition"
            :disabled="scanning || exporting"
            @click="startWikiScan('subtree')"
          >
            <span>仅扫当前子树</span>
          </button>
        </div>
        <div v-if="scanProgressText" class="text-[11px] text-blue-600 dark:text-blue-400 truncate">
          {{ scanProgressText }}
        </div>
      </div>

      <!-- Output Mode & Resume Settings -->
      <div class="rounded-lg border bg-card p-3 space-y-2.5 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-medium">保存方式</span>
          <div class="flex rounded-md border overflow-hidden">
            <button
              class="px-2.5 py-1 flex items-center gap-1 transition"
              :class="
                exportMode === 'folder'
                  ? 'bg-blue-600 text-white'
                  : 'bg-background hover:bg-accent'
              "
              :disabled="!isDirectoryPickerSupported()"
              @click="exportMode = 'folder'"
            >
              <FolderOpen class="size-3.5" />
              直写文件夹
            </button>
            <button
              class="px-2.5 py-1 flex items-center gap-1 transition"
              :class="
                exportMode === 'zip'
                  ? 'bg-blue-600 text-white'
                  : 'bg-background hover:bg-accent'
              "
              @click="exportMode = 'zip'"
            >
              <Archive class="size-3.5" />
              打包 ZIP
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between">
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input v-model="skipExported" type="checkbox" class="rounded" />
            <span>增量跳过已导出（已记录 {{ checkpointCount }} 篇）</span>
          </label>
          <button
            v-if="checkpointCount > 0"
            class="text-[11px] text-muted-foreground hover:text-destructive underline"
            @click="handleClearCheckpoints"
          >
            清断点
          </button>
        </div>

        <!-- Batch Action Buttons -->
        <div class="flex items-center gap-2 pt-1">
          <button
            v-if="!exporting"
            class="flex-1 flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-2 font-medium"
            :disabled="selectedCount === 0"
            @click="startBatchExport(false)"
          >
            <Play class="size-3.5" />
            开始导出 ({{ selectedCount }})
          </button>
          <template v-else>
            <button
              class="flex-1 flex items-center justify-center gap-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white py-2 font-medium"
              @click="isPaused = !isPaused"
            >
              <Pause v-if="!isPaused" class="size-3.5" />
              <Play v-else class="size-3.5" />
              {{ isPaused ? '继续' : '暂停' }}
            </button>
            <button
              class="rounded-md border border-destructive/40 text-destructive px-3 py-2 font-medium hover:bg-destructive/10"
              @click="exporting = false"
            >
              停止
            </button>
          </template>
          <button
            v-if="failedCount > 0 && !exporting"
            class="flex items-center gap-1 rounded-md border border-amber-500/40 text-amber-600 px-2.5 py-2 hover:bg-amber-500/10"
            title="仅重试失败文档"
            @click="startBatchExport(true)"
          >
            <RotateCcw class="size-3.5" />
            重试 ({{ failedCount }})
          </button>
        </div>

        <!-- Progress Bar -->
        <div v-if="selectedCount > 0" class="space-y-1">
          <div class="flex justify-between text-[11px] text-muted-foreground">
            <span>进度：{{ doneCount }} / {{ selectedCount }}</span>
            <span>{{ Math.round((doneCount / Math.max(1, selectedCount)) * 100) }}%</span>
          </div>
          <div class="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              class="h-full bg-emerald-500 transition-all"
              :style="{
                width: `${Math.round((doneCount / Math.max(1, selectedCount)) * 100)}%`,
              }"
            />
          </div>
        </div>
      </div>

      <!-- Scanned Nodes List -->
      <div class="flex-1 rounded-lg border bg-card flex flex-col min-h-[180px] max-h-[320px]">
        <div class="flex items-center justify-between border-b px-2.5 py-1.5 text-[11px] text-muted-foreground">
          <span>文档队列（{{ batchItems.length }}）</span>
          <div class="flex gap-2">
            <button class="hover:text-foreground" @click="toggleSelectAll(true)">全选</button>
            <button class="hover:text-foreground" @click="toggleSelectAll(false)">全不选</button>
            <button class="hover:text-destructive" @click="batchItems = []">清空</button>
          </div>
        </div>
        <div v-if="batchItems.length === 0" class="flex-1 flex items-center justify-center p-4 text-xs text-muted-foreground text-center">
          打开任意飞书知识库（/wiki/...）后，点击上方「扫描整个知识库」即可自动拉取全部文档树。
        </div>
        <div v-else class="flex-1 overflow-y-auto divide-y">
          <div
            v-for="item in batchItems"
            :key="item.id"
            class="flex items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-muted/40"
          >
            <input v-model="item.selected" type="checkbox" class="shrink-0 rounded" />
            <div class="min-w-0 flex-1">
              <div class="truncate font-medium">{{ item.title }}</div>
              <div
                v-if="item.folderSegments.length > 0"
                class="text-[10px] text-muted-foreground truncate"
              >
                {{ item.folderSegments.join(' / ') }}
              </div>
            </div>
            <span class="text-[10px] uppercase px-1 rounded bg-muted text-muted-foreground shrink-0">
              {{ item.objType }}
            </span>
            <Loader2 v-if="item.status === 'loading'" class="size-3.5 animate-spin text-blue-600 shrink-0" />
            <CheckCircle2 v-else-if="item.status === 'success'" class="size-3.5 text-emerald-600 shrink-0" />
            <XCircle
              v-else-if="item.status === 'failed'"
              class="size-3.5 text-red-500 shrink-0"
              :title="item.error"
            />
            <span v-else-if="item.status === 'skipped'" class="text-[10px] text-muted-foreground shrink-0">跳过</span>
          </div>
        </div>
      </div>

      <!-- Compact Log Console -->
      <div v-if="logs.length > 0" class="rounded-lg border bg-zinc-950 text-zinc-200 p-2 max-h-32 overflow-y-auto font-mono text-[11px] space-y-0.5">
        <div
          v-for="(log, idx) in logs.slice(0, 30)"
          :key="idx"
          :class="
            log.level === 'ok'
              ? 'text-emerald-400'
              : log.level === 'err'
                ? 'text-red-400'
                : 'text-zinc-300'
          "
        >
          [{{ log.time }}] {{ log.msg }}
        </div>
      </div>
    </main>

    <!-- Tab 3: History -->
    <main v-else class="flex-1 p-3.5 space-y-2.5">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold flex items-center gap-1.5">
          <History class="size-4 text-blue-600" />
          导出与转存历史
        </span>
        <button
          v-if="historyList.length > 0"
          class="text-xs text-muted-foreground hover:text-destructive flex items-center gap-1"
          @click="handleClearHistory"
        >
          <Trash2 class="size-3.5" />
          清空
        </button>
      </div>

      <div v-if="historyList.length === 0" class="rounded-lg border bg-card p-6 text-center text-xs text-muted-foreground">
        暂无导出或转存记录。
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="item in historyList"
          :key="item.id"
          class="rounded-lg border bg-card p-2.5 space-y-1 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium truncate">{{ item.title }}</span>
            <span
              class="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
              :class="
                item.status === 'success'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/15 text-red-700 dark:text-red-300'
              "
            >
              {{ item.action }}
            </span>
          </div>
          <div v-if="item.detail" class="text-[11px] text-muted-foreground">
            {{ item.detail }}
          </div>
          <div class="flex items-center justify-between text-[10px] text-muted-foreground pt-0.5">
            <span>{{ new Date(item.timestamp).toLocaleString() }}</span>
            <button
              v-if="item.targetUrl"
              class="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
              @click="openUrl(item.targetUrl)"
            >
              打开文档 <ExternalLink class="size-3" />
            </button>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

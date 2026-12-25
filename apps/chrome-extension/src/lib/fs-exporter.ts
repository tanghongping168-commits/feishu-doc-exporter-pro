import { safeNormalizeFileName } from './utils'

export interface ExportFileEntry {
  relativePath: string
  content: string | Blob
  isBinary: boolean
}

export interface ExportHistoryItem {
  id: string
  title: string
  action: 'markdown' | 'html' | 'pdf' | 'sheet' | 'bitable' | 'clip' | 'writeback' | 'batch'
  sourceUrl: string
  targetUrl?: string
  status: 'success' | 'error'
  detail?: string
  timestamp: number
}

const HISTORY_KEY = 'feishu_edge_pro_history'
const CHECKPOINT_KEY = 'feishu_edge_pro_batch_checkpoints'

export interface BatchCheckpoint {
  url: string
  title: string
  exportedAt: number
}

export const isDirectoryPickerSupported = (): boolean =>
  typeof window !== 'undefined' && 'showDirectoryPicker' in window

/**
 * Ask the user to pick a local directory for direct file export (no ZIP needed).
 */
export const pickExportDirectory = async (): Promise<FileSystemDirectoryHandle> => {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {
        id?: string
        mode?: 'read' | 'readwrite'
      }) => Promise<FileSystemDirectoryHandle>
    }
  ).showDirectoryPicker

  if (!picker) {
    throw new Error('当前浏览器不支持 File System Access 目录写入，请改用 ZIP 导出模式')
  }

  return await picker({
    id: 'feishu-edge-pro-export',
    mode: 'readwrite',
  })
}

const getNestedDirHandle = async (
  root: FileSystemDirectoryHandle,
  segments: string[],
): Promise<FileSystemDirectoryHandle> => {
  let current = root
  for (const rawSeg of segments) {
    const seg = safeNormalizeFileName(rawSeg).trim()
    if (!seg || seg === '.' || seg === '..') continue
    current = await current.getDirectoryHandle(seg, { create: true })
  }
  return current
}

/**
 * Write a single document's files (.md + images/* + files/*) directly into a
 * local directory handle, preserving the folder path hierarchy.
 */
export const writeFilesToDirectory = async (
  rootDir: FileSystemDirectoryHandle,
  folderSegments: string[],
  files: ExportFileEntry[],
): Promise<number> => {
  const baseDir = await getNestedDirHandle(rootDir, folderSegments)
  let written = 0

  for (const file of files) {
    const parts = file.relativePath.split('/').filter(Boolean)
    if (parts.length === 0) continue

    const lastPart = parts[parts.length - 1]
    if (!lastPart) continue
    const fileName = safeNormalizeFileName(lastPart)
    const subDirs = parts.slice(0, -1)
    const targetDir =
      subDirs.length > 0
        ? await getNestedDirHandle(baseDir, subDirs)
        : baseDir

    const fileHandle = await targetDir.getFileHandle(fileName, { create: true })
    const writable = await fileHandle.createWritable()
    try {
      if (file.isBinary && typeof file.content === 'string') {
        const res = await fetch(file.content)
        const blob = await res.blob()
        await writable.write(blob)
      } else {
        await writable.write(file.content)
      }
      written++
    } finally {
      await writable.close()
    }
  }

  return written
}

/**
 * Incremental / resume checkpoint store keyed by normalized document URL.
 */
export const loadBatchCheckpoints = async (): Promise<Record<string, BatchCheckpoint>> => {
  try {
    const res = await chrome.storage.local.get(CHECKPOINT_KEY)
    return (res[CHECKPOINT_KEY] as Record<string, BatchCheckpoint> | undefined) ?? {}
  } catch {
    return {}
  }
}

export const markBatchCheckpoint = async (
  url: string,
  title: string,
): Promise<void> => {
  const existing = await loadBatchCheckpoints()
  existing[url] = {
    url,
    title,
    exportedAt: Date.now(),
  }
  await chrome.storage.local.set({ [CHECKPOINT_KEY]: existing })
}

export const clearBatchCheckpoints = async (): Promise<void> => {
  await chrome.storage.local.remove(CHECKPOINT_KEY)
}

/**
 * Export & write-back history log (capped to latest 100 entries).
 */
export const loadExportHistory = async (): Promise<ExportHistoryItem[]> => {
  try {
    const res = await chrome.storage.local.get(HISTORY_KEY)
    return (res[HISTORY_KEY] as ExportHistoryItem[] | undefined) ?? []
  } catch {
    return []
  }
}

export const appendExportHistory = async (
  item: Omit<ExportHistoryItem, 'id' | 'timestamp'>,
): Promise<void> => {
  try {
    const list = await loadExportHistory()
    const entry: ExportHistoryItem = {
      ...item,
      id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
    }
    const next = [entry, ...list].slice(0, 100)
    await chrome.storage.local.set({ [HISTORY_KEY]: next })
  } catch (err) {
    console.warn('[FeishuEdgePro] failed to append history:', err)
  }
}

export const clearExportHistory = async (): Promise<void> => {
  await chrome.storage.local.remove(HISTORY_KEY)
}

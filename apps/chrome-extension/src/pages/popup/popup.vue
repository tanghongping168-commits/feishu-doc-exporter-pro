<script setup lang="ts">
import {
  Eye,
  Copy,
  Download,
  Settings,
  FolderDown,
  PanelRight,
  FileCode2,
  Printer,
  Table2,
  CloudUpload,
  Scissors,
} from 'lucide-vue-next'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { Flag } from '@/common/message'
import { useInitLocale } from '../shared/i18n'
import { useInitTheme } from '../shared/theme'

const { t } = useInitLocale()
useInitTheme()

const handleMessage = async (flag: Flag) => {
  if (import.meta.env.DEV) {
    console.log(`chrome.runtime.sendMessage({ flag: '${flag}'})`)
  } else {
    await chrome.runtime.sendMessage({ flag })
  }
  window.close()
}

const handleOpenSidePanel = async () => {
  if (!import.meta.env.DEV) {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    })
    const sp = (
      chrome as unknown as {
        sidePanel?: {
          open: (opts: { windowId?: number; tabId?: number }) => Promise<void>
        }
      }
    ).sidePanel
    if (sp && tab?.windowId !== undefined) {
      await sp.open({ windowId: tab.windowId })
    } else {
      await chrome.runtime.sendMessage({ flag: Flag.OpenSidePanel })
    }
  }
  window.close()
}

const handleOpenOptionsPage = () => {
  if (import.meta.env.DEV) {
    window.open('/pages/options', '_blank')
  } else {
    chrome.runtime.openOptionsPage()
  }
}

const handleOpenBatchDownloadPage = () => {
  if (import.meta.env.DEV) {
    window.open('/pages/batch-download.html', '_blank')
  } else {
    chrome.tabs.create({
      url: chrome.runtime.getURL('pages/batch-download.html'),
    })
  }
  window.close()
}
</script>

<template>
  <DropdownMenu :open="true">
    <DropdownMenuContent class="w-60 border-0 rounded-none p-1.5">
      <DropdownMenuItem
        class="font-medium text-blue-600 dark:text-blue-400"
        @select="handleOpenSidePanel"
      >
        <PanelRight class="size-4" />
        {{ t('lark.docx.sidepanel') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="() => handleMessage(Flag.ExecuteDownloadScript)">
        <Download class="size-4" />
        {{ t('lark.docx.download') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="() => handleMessage(Flag.ExecuteCopyScript)">
        <Copy class="size-4" />
        {{ t('lark.docx.copy') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="() => handleMessage(Flag.ExecuteViewScript)">
        <Eye class="size-4" />
        {{ t('lark.docx.view') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="() => handleMessage(Flag.ExecuteExportHtmlScript)">
        <FileCode2 class="size-4" />
        {{ t('lark.docx.html') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="() => handleMessage(Flag.ExecuteExportPdfScript)">
        <Printer class="size-4" />
        {{ t('lark.docx.pdf') }}
      </DropdownMenuItem>
      <DropdownMenuItem
        @select="() => handleMessage(Flag.ExecuteExportSheetBitableScript)"
      >
        <Table2 class="size-4" />
        {{ t('lark.docx.table') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        class="text-emerald-600 dark:text-emerald-400"
        @select="() => handleMessage(Flag.ExecuteSaveToFeishuScript)"
      >
        <CloudUpload class="size-4" />
        {{ t('lark.docx.save_feishu') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="() => handleMessage(Flag.ExecuteClipWebpageScript)">
        <Scissors class="size-4" />
        {{ t('lark.docx.clip_web') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="handleOpenBatchDownloadPage">
        <FolderDown class="size-4" />
        {{ t('lark.docx.batch_download') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="handleOpenOptionsPage">
        <Settings class="size-4" />
        {{ t('settings') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

import { watch } from 'vue'
import { createI18n, useI18n } from 'vue-i18n'
import { SettingKey } from '@/common/settings'
import { defaultSettings, useSettings } from './settings'

export const i18n = createI18n({
  locale:
    localStorage.getItem('cache.locale') ?? defaultSettings[SettingKey.Locale],
  fallbackLocale: 'zh-CN',
  messages: {
    'en-US': {
      general: 'General',
      save: 'Save',
      settings: 'Settings',
      home: 'Home',
      download: 'Download',
      writeback: 'Feishu Write-Back',
      'language.en-US': 'English (American)',
      'language.zh-CN': 'Chinese (Simplified)',
      'general.language': 'Language',
      'general.language.placeholder': 'Select language',
      'general.theme': 'Theme',
      'general.theme.placeholder': 'Select theme',
      'general.theme.light': 'Light',
      'general.theme.dark': 'Dark',
      'general.theme.system': 'System',
      'general.table': 'Handling of tables',
      'general.table.placeholder': 'Select handling',
      'general.table.filtered': 'Filter non-phrasing content',
      'general.table.non_phrasing_content_to_html':
        'Convert table with non-phrasing content to HTML',
      'general.table.to_html': 'Convert all tables to HTML',
      'general.grid': 'Handling of grids',
      'general.grid.placeholder': 'Select handling',
      'general.grid.flatten': 'Flatten',
      'general.grid.to_table': 'To Table',
      'general.grid.to_html': 'To HTML',
      'general.text_highlight':
        'Preserve text highlighting (font color, background color)',
      'format.obsidian_callout':
        'Convert Feishu Callout blocks to Obsidian [!info]/[!tip] syntax',
      'format.frontmatter':
        'Prepend YAML Frontmatter (title, source URL, exported time, tags)',
      'format.auto_space':
        'Auto-insert spaces between CJK and English/numbers (AutoSpace)',
      'ui.floating_toolbar':
        'Show draggable/collapsible floating toolbar on Feishu pages',
      'download.file_with_unique_name':
        'Use UUID for image and diagram filenames',
      'download.image_mode': 'Image embedding mode',
      'download.image_mode.local': 'Save as local images/ folder (recommended)',
      'download.image_mode.base64':
        'Inline as Base64 Data URI (single portable .md file)',
      'download.include_attachments':
        'Download embedded PDF/archive/media attachments',
      'download.method': 'Download Method',
      'download.method.placeholder': 'Select download method',
      'download.method.direct': 'Direct Download',
      'download.method.showSaveFilePicker': 'Show Save File Picker',
      'download.method.direct.description':
        'Saves directly using browser default download behavior.',
      'download.method.showSaveFilePicker.description':
        'Prompts a native Save As dialog to pick destination and filename.',
      'lark.docx.download': 'Download as Markdown',
      'lark.docx.copy': 'Copy as Markdown',
      'lark.docx.view': 'View as Markdown',
      'lark.docx.html': 'Export Standalone HTML',
      'lark.docx.pdf': 'Export Vector PDF',
      'lark.docx.table': 'Export Sheet / Bitable',
      'lark.docx.save_feishu': 'Save to My Feishu Space',
      'lark.docx.clip_web': 'Clip Webpage as Markdown',
      'lark.docx.sidepanel': 'Open Edge Side Panel Workbench',
      'lark.docx.batch_download': 'Batch Download Workbench',
      'help.and.feedback': 'Project Info',
      'batch_download.title': 'Batch Download Workbench',
      'batch_download.manual_capture': 'Manual Capture Links',
      'batch_download.manual_capture.active': 'Capturing Link...',
      'batch_download.manual_capture.desc':
        'In capture mode, clicking Feishu/Lark links will automatically capture them into the tree.',
      'batch_download.download_export': 'Download & Export',
      'batch_download.new_folder': 'New Folder',
      'batch_download.delete': 'Delete',
      'batch_download.rename': 'Rename',
      'batch_download.search': 'Search files/folders...',
      'batch_download.no_files':
        'No files added yet. Click "Auto-Scan Wiki" or enable "Manual Capture".',
      'batch_download.root_folder': 'Root',
      'batch_download.status.pending': 'Pending',
      'batch_download.status.loading': 'Extracting...',
      'batch_download.status.success': 'Success',
      'batch_download.status.failed': 'Failed',
      'batch_download.downloading':
        'Exporting... please do not close this tab.',
      'batch_download.complete': 'Export complete!',
      'batch_download.export_state': 'Export Tree JSON',
      'batch_download.import_state': 'Import Tree JSON',
      'batch_download.import_state.success':
        'Successfully imported tree state.',
      'batch_download.import_state.invalid':
        'Invalid tree state file format.',
    },
    'zh-CN': {
      general: '通用与排版',
      save: '保存设置',
      settings: '设置',
      home: '首页',
      download: '下载与资产',
      writeback: '写回飞书空间',
      'language.en-US': '英语（美式）',
      'language.zh-CN': '中文（简体）',
      'general.language': '界面语言',
      'general.language.placeholder': '选择语言',
      'general.theme': '主题外观',
      'general.theme.placeholder': '选择主题',
      'general.theme.light': '浅色',
      'general.theme.dark': '深色',
      'general.theme.system': '跟随系统',
      'general.table': '复杂表格处理方式',
      'general.table.placeholder': '选择处理方式',
      'general.table.filtered': '过滤块级内容（纯 Markdown 表格）',
      'general.table.non_phrasing_content_to_html':
        '含合并单元格/块级内容的表格自动转 HTML',
      'general.table.to_html': '所有表格都转换为 HTML',
      'general.grid': '分栏布局处理方式',
      'general.grid.placeholder': '选择处理方式',
      'general.grid.flatten': '平铺分栏内容',
      'general.grid.to_table': '转换成表格',
      'general.grid.to_html': '转换成 HTML',
      'general.text_highlight': '保留文本高亮（字体颜色与背景色）',
      'format.obsidian_callout':
        '高亮块（Callout）转为 Obsidian 标准 [!info]/[!tip] 语法',
      'format.frontmatter':
        '自动添加 YAML Frontmatter 元数据（标题、来源链接、导出时间、标签）',
      'format.auto_space': '中英文与数字之间自动加空格（AutoSpace 排版美化）',
      'ui.floating_toolbar': '在飞书页面显示可拖拽/可折叠的悬浮快捷工具栏',
      'download.file_with_unique_name': '图片和图表文件使用 UUID 命名',
      'download.image_mode': '图片保存策略',
      'download.image_mode.local': '保存为本地 images/ 文件夹（推荐，适合 Obsidian/Typora）',
      'download.image_mode.base64': '内联为 Base64 Data URI（单文件便携 .md）',
      'download.include_attachments': '同步打包文档内嵌附件（PDF / 压缩包 / 音视频）',
      'download.method': '单篇下载保存方式',
      'download.method.placeholder': '选择下载方式',
      'download.method.direct': '直接下载到默认下载目录',
      'download.method.showSaveFilePicker': '弹出另存为选择器',
      'download.method.direct.description':
        '使用 Edge 默认下载目录直接保存，免去每次弹窗确认。',
      'download.method.showSaveFilePicker.description':
        '弹出系统保存对话框，可每次自选目录与文件名。',
      'lark.docx.download': '下载为 Markdown',
      'lark.docx.copy': '复制为 Markdown',
      'lark.docx.view': '预览 Markdown',
      'lark.docx.html': '导出单文件离线 HTML',
      'lark.docx.pdf': '导出矢量 PDF',
      'lark.docx.table': '导出电子表格 / 多维表格',
      'lark.docx.save_feishu': '一键转存到我的飞书空间',
      'lark.docx.clip_web': '剪藏当前网页为 Markdown',
      'lark.docx.sidepanel': '打开 Edge 侧边栏工作台',
      'lark.docx.batch_download': '独立大窗批量工作台',
      'help.and.feedback': '开源说明',
      'batch_download.title': '批量下载工作台',
      'batch_download.manual_capture': '手动捕捉链接',
      'batch_download.manual_capture.active': '链接捕捉中...',
      'batch_download.manual_capture.desc':
        '开启捕捉模式后，在飞书页面点击文档链接会自动加入目录树；也可直接点击“自动扫描 Wiki 目录树”一键导入。',
      'batch_download.download_export': '打包 ZIP 导出',
      'batch_download.new_folder': '新建文件夹',
      'batch_download.delete': '删除',
      'batch_download.rename': '重命名',
      'batch_download.search': '搜索文件/文件夹...',
      'batch_download.no_files':
        '暂未添加文件。请点击“自动扫描 Wiki”一键拉取整库，或开启“手动捕捉链接”。',
      'batch_download.root_folder': '根目录',
      'batch_download.status.pending': '等待中',
      'batch_download.status.loading': '解析中...',
      'batch_download.status.success': '成功',
      'batch_download.status.failed': '失败',
      'batch_download.downloading': '正在导出，请勿关闭本页面。',
      'batch_download.complete': '导出完成！',
      'batch_download.export_state': '导出目录树 JSON',
      'batch_download.import_state': '导入目录树 JSON',
      'batch_download.import_state.success': '已成功导入目录树。',
      'batch_download.import_state.invalid': '导入的文件格式不正确。',
    },
  },
})

export const useInitLocale = () => {
  const i18n = useI18n()
  const { locale, availableLocales } = i18n

  const { query } = useSettings()
  watch(query.data, newSettings => {
    if (newSettings !== undefined) {
      const newLocale = newSettings[SettingKey.Locale]
      const isAvailable = (
        input: string,
      ): input is (typeof availableLocales.value)[number] =>
        availableLocales.value.includes(input)

      locale.value = isAvailable(newLocale)
        ? newLocale
        : defaultSettings[SettingKey.Locale]
    }
  })

  return i18n
}

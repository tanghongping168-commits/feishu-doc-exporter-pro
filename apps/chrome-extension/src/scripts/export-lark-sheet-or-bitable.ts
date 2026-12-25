import {
  Toast,
  extractLarkSheets,
  sheetsToMarkdown,
  sheetToCsv,
  extractLarkBitables,
  bitablesToMarkdown,
  bitableToCsv,
} from '@dolphin/lark'
import { fs, configure } from '@zip.js/zip.js'
import { safeNormalizeFileName } from '@/lib/utils'

configure({ useWebWorkers: false })

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

const main = async () => {
  const toastKey = 'fep-export-table'
  const pathname = window.location.pathname

  Toast.loading({
    content: '正在提取飞书电子表格 / 多维表格数据...',
    keepAlive: true,
    key: toastKey,
  })

  try {
    const isBitable = pathname.includes('/base/')
    const isSheet = pathname.includes('/sheets/') || pathname.includes('/sheet/')

    // Try Bitable first when on /base/, otherwise try Sheet then Bitable
    if (isBitable) {
      const { title, tables } = await extractLarkBitables()
      if (tables.length === 0) {
        Toast.warning({ content: '未提取到多维表格数据，请确认页面已完全加载' })
        return
      }
      const safeTitle = safeNormalizeFileName(title)
      const zipFs = new fs.FS()
      zipFs.addText(`${safeTitle}.md`, bitablesToMarkdown(title, tables))
      zipFs.addText(`${safeTitle}.json`, JSON.stringify(tables, null, 2))
      for (const tbl of tables) {
        zipFs.addText(
          `${safeNormalizeFileName(tbl.name)}.csv`,
          bitableToCsv(tbl),
        )
      }
      const blob = await zipFs.exportBlob()
      downloadBlob(blob, `${safeTitle}-bitable.zip`)
      Toast.success({
        content: `已导出多维表格（${tables.length} 张数据表：Markdown + CSV + JSON）`,
      })
      return
    }

    if (isSheet) {
      const { title, sheets } = await extractLarkSheets()
      if (sheets.length === 0) {
        Toast.warning({ content: '未提取到电子表格数据，请确认页面已完全加载' })
        return
      }
      const safeTitle = safeNormalizeFileName(title)
      const zipFs = new fs.FS()
      zipFs.addText(`${safeTitle}.md`, sheetsToMarkdown(title, sheets))
      zipFs.addText(`${safeTitle}.json`, JSON.stringify(sheets, null, 2))
      for (const sh of sheets) {
        zipFs.addText(
          `${safeNormalizeFileName(sh.title)}.csv`,
          sheetToCsv(sh),
        )
      }
      const blob = await zipFs.exportBlob()
      downloadBlob(blob, `${safeTitle}-sheet.zip`)
      Toast.success({
        content: `已导出电子表格（${sheets.length} 个工作表：Markdown + CSV + JSON）`,
      })
      return
    }

    // Wiki-embedded sheet or bitable: probe both
    const sheetRes = await extractLarkSheets()
    if (sheetRes.sheets.length > 0) {
      const safeTitle = safeNormalizeFileName(sheetRes.title)
      const zipFs = new fs.FS()
      zipFs.addText(
        `${safeTitle}.md`,
        sheetsToMarkdown(sheetRes.title, sheetRes.sheets),
      )
      for (const sh of sheetRes.sheets) {
        zipFs.addText(
          `${safeNormalizeFileName(sh.title)}.csv`,
          sheetToCsv(sh),
        )
      }
      const blob = await zipFs.exportBlob()
      downloadBlob(blob, `${safeTitle}-sheet.zip`)
      Toast.success({
        content: `已导出表格（${sheetRes.sheets.length} 个工作表）`,
      })
      return
    }

    const bitableRes = await extractLarkBitables()
    if (bitableRes.tables.length > 0) {
      const safeTitle = safeNormalizeFileName(bitableRes.title)
      const zipFs = new fs.FS()
      zipFs.addText(
        `${safeTitle}.md`,
        bitablesToMarkdown(bitableRes.title, bitableRes.tables),
      )
      for (const tbl of bitableRes.tables) {
        zipFs.addText(
          `${safeNormalizeFileName(tbl.name)}.csv`,
          bitableToCsv(tbl),
        )
      }
      const blob = await zipFs.exportBlob()
      downloadBlob(blob, `${safeTitle}-bitable.zip`)
      Toast.success({
        content: `已导出多维表格（${bitableRes.tables.length} 张表）`,
      })
      return
    }

    Toast.warning({
      content: '当前页面未检测到可导出的飞书电子表格或多维表格',
    })
  } catch (err) {
    Toast.error({
      content: `表格导出失败：${err instanceof Error ? err.message : String(err)}`,
    })
  } finally {
    Toast.remove(toastKey)
  }
}

void main()

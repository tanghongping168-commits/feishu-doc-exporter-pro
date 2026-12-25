import { scanWikiTree } from '@dolphin/lark'

const main = async () => {
  const mode = (window as unknown as Record<string, unknown>)[
    '__FEP_WIKI_SCAN_MODE__'
  ]
  const includeRoot = mode !== 'subtree'

  try {
    const result = await scanWikiTree({
      includeRoot,
      delayMs: 220,
      onProgress: info => {
        window.postMessage(
          {
            type: 'FEP_WIKI_SCAN_PROGRESS_INTERNAL',
            scanned: info.scanned,
            currentTitle: info.currentTitle,
          },
          '*',
        )
      },
    })

    window.postMessage(
      {
        type: 'FEP_WIKI_SCAN_SUCCESS_INTERNAL',
        data: result,
      },
      '*',
    )
  } catch (err) {
    window.postMessage(
      {
        type: 'FEP_WIKI_SCAN_ERROR_INTERNAL',
        error: err instanceof Error ? err.message : String(err),
      },
      '*',
    )
  }
}

void main()

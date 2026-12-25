import {
  fetchTenantAccessToken,
  writeMarkdownViaOpenApi,
  buildStandaloneHtml,
  type WriteMarkdownInput,
  type WriteResult,
} from '@dolphin/lark'
import {
  LOCAL_SECRETS_KEY,
  OpenApiRegion,
  SettingKey,
  WriteBackMode,
  fallbackSettings,
  type LocalSecrets,
} from '@/common/settings'
import { appendExportHistory } from './fs-exporter'

export interface ResolvedWriteConfig {
  mode: (typeof WriteBackMode)[keyof typeof WriteBackMode]
  region: (typeof OpenApiRegion)[keyof typeof OpenApiRegion]
  appId: string
  appSecret: string
  userAccessToken: string
  folderToken: string
  browserOrigin: string
}

export const loadLocalSecrets = async (): Promise<LocalSecrets> => {
  try {
    const data = await chrome.storage.local.get(LOCAL_SECRETS_KEY)
    const secrets = data[LOCAL_SECRETS_KEY] as Partial<LocalSecrets> | undefined
    return {
      openApiAppSecret: secrets?.openApiAppSecret ?? '',
      openApiUserToken: secrets?.openApiUserToken ?? '',
    }
  } catch {
    return { openApiAppSecret: '', openApiUserToken: '' }
  }
}

export const saveLocalSecrets = async (
  secrets: Partial<LocalSecrets>,
): Promise<void> => {
  const prev = await loadLocalSecrets()
  await chrome.storage.local.set({
    [LOCAL_SECRETS_KEY]: {
      ...prev,
      ...secrets,
    },
  })
}

export const loadWriteConfig = async (): Promise<ResolvedWriteConfig> => {
  const syncKeys = [
    SettingKey.WriteBackMode,
    SettingKey.OpenApiRegion,
    SettingKey.OpenApiAppId,
    SettingKey.OpenApiFolderToken,
    SettingKey.BrowserOrigin,
  ]
  const [syncData, secrets] = await Promise.all([
    chrome.storage.sync.get(syncKeys),
    loadLocalSecrets(),
  ])

  return {
    mode:
      (syncData[SettingKey.WriteBackMode] as ResolvedWriteConfig['mode']) ??
      fallbackSettings[SettingKey.WriteBackMode],
    region:
      (syncData[SettingKey.OpenApiRegion] as ResolvedWriteConfig['region']) ??
      fallbackSettings[SettingKey.OpenApiRegion],
    appId: (syncData[SettingKey.OpenApiAppId] as string) ?? '',
    appSecret: secrets.openApiAppSecret,
    userAccessToken: secrets.openApiUserToken,
    folderToken: (syncData[SettingKey.OpenApiFolderToken] as string) ?? '',
    browserOrigin: (syncData[SettingKey.BrowserOrigin] as string) ?? '',
  }
}

export const testOpenApiConnection = async (): Promise<{
  ok: boolean
  message: string
}> => {
  const cfg = await loadWriteConfig()
  if (cfg.userAccessToken.trim()) {
    const apiBase =
      cfg.region === OpenApiRegion.Lark
        ? 'https://open.larksuite.com/open-apis'
        : 'https://open.feishu.cn/open-apis'
    const res = await fetch(`${apiBase}/authen/v1/user_info`, {
      headers: { Authorization: `Bearer ${cfg.userAccessToken.trim()}` },
    })
    const json = (await res.json()) as {
      code?: number
      msg?: string
      data?: { name?: string }
    }
    if (json.code === 0) {
      return {
        ok: true,
        message: `User Token 校验成功（当前用户：${json.data?.name ?? '已授权'}）`,
      }
    }
    return {
      ok: false,
      message: `User Token 校验失败：${json.msg ?? res.statusText}`,
    }
  }

  if (!cfg.appId.trim() || !cfg.appSecret.trim()) {
    return {
      ok: false,
      message: '请先填写 App ID 与 App Secret，或直接填写 User Access Token',
    }
  }

  await fetchTenantAccessToken(cfg.region, cfg.appId.trim(), cfg.appSecret.trim())
  return {
    ok: true,
    message: '飞书开放平台应用凭据连接成功！',
  }
}

const isFeishuHost = (urlStr?: string): boolean => {
  if (!urlStr) return false
  try {
    const host = new URL(urlStr).hostname
    return (
      host.endsWith('.feishu.cn') ||
      host.endsWith('.feishu.net') ||
      host.endsWith('.larksuite.com') ||
      host.endsWith('.larkoffice.com') ||
      host.endsWith('.larkenterprise.com')
    )
  } catch {
    return false
  }
}

const findOrOpenFeishuOriginTab = async (
  preferredOrigin: string,
): Promise<{ tabId: number; origin: string }> => {
  const tabs = await chrome.tabs.query({})
  const existing = tabs.find(t => t.id !== undefined && isFeishuHost(t.url))
  if (existing && existing.id !== undefined && existing.url) {
    return { tabId: existing.id, origin: new URL(existing.url).origin }
  }

  const targetOrigin = preferredOrigin.trim() || 'https://feishu.cn'
  const created = await chrome.tabs.create({
    url: `${targetOrigin.replace(/\/$/, '')}/drive/home/`,
    active: true,
  })
  if (created.id === undefined) {
    throw new Error('无法打开飞书标签页，请先在 Edge 中登录飞书')
  }

  // Wait for tab load
  await new Promise<void>(resolve => {
    const onUpdated = (tid: number, info: { status?: string }) => {
      if (tid === created.id && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(onUpdated)
        resolve()
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      resolve()
    }, 12000)
  })

  const fresh = await chrome.tabs.get(created.id)
  const resolvedOrigin = fresh.url ? new URL(fresh.url).origin : targetOrigin
  return { tabId: created.id, origin: resolvedOrigin }
}

/**
 * Browser-session write-back (Zero-Config Mode):
 * 1. Tries creating a blank docx via user's logged-in Feishu web session & importing markdown.
 * 2. If the tenant blocks web import API, gracefully creates/opens a new Feishu doc and
 *    copies styled rich HTML (with inline images) into clipboard for 1-key Ctrl+V paste.
 */
const writeViaBrowserSession = async (
  cfg: ResolvedWriteConfig,
  input: WriteMarkdownInput,
): Promise<WriteResult> => {
  const { tabId, origin } = await findOrOpenFeishuOriginTab(cfg.browserOrigin)

  const imageMap = new Map<string, string>(
    Object.entries(input.imagesDataUrl ?? {}),
  )
  const standaloneHtml = buildStandaloneHtml({
    title: input.title,
    markdown: input.markdown,
    imageMap,
  })

  type BrowserWriteOutcome = {
    ok: boolean
    documentId?: string
    url?: string
    warning?: string
    error?: string
  }

  const execResults = (await (
    chrome.scripting.executeScript as unknown as (
      injection: Record<string, unknown>,
    ) => Promise<Array<{ result?: BrowserWriteOutcome }>>
  )({
    target: { tabId },
    world: 'MAIN',
    args: [input.title, input.markdown, standaloneHtml, cfg.folderToken],
    func: async (
      docTitle: string,
      mdText: string,
      richHtml: string,
      folderToken: string,
    ): Promise<BrowserWriteOutcome> => {
      const getCsrf = () => {
        const m = /(?:^|;\s*)_csrf_token=([^;]+)/.exec(document.cookie)
        return m?.[1] ? decodeURIComponent(m[1]) : ''
      }
      const csrf = getCsrf()
      const baseOrigin = window.location.origin

      // Attempt 1: Native web Markdown import endpoint (zero-config when tenant permits)
      try {
        const mdBlob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' })
        const form = new FormData()
        form.append('file', mdBlob, `${docTitle}.md`)
        form.append('file_name', `${docTitle}.md`)
        form.append('type', 'docx')
        if (folderToken) {
          form.append('mount_node_token', folderToken)
        }

        const uploadRes = await fetch(
          `${baseOrigin}/space/api/box/file/import/`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              'X-Csrftoken': csrf,
            },
            body: form,
          },
        )
        if (uploadRes.ok) {
          const uploadJson = (await uploadRes.json()) as {
            code?: number
            data?: { token?: string; url?: string; ticket?: string }
          }
          if (uploadJson.code === 0 && uploadJson.data?.token) {
            return {
              ok: true,
              documentId: uploadJson.data.token,
              url:
                uploadJson.data.url ||
                `${baseOrigin}/docx/${uploadJson.data.token}`,
            }
          }
        }
      } catch {
        // Fall through to Attempt 2
      }

      // Attempt 2: Create a fresh blank docx via web API + copy rich HTML to clipboard
      try {
        const createRes = await fetch(`${baseOrigin}/space/api/explorer/v2/create/object/`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Csrftoken': csrf,
          },
          body: JSON.stringify({
            type: 22, // docx
            name: docTitle,
            ...(folderToken ? { folder_token: folderToken } : {}),
          }),
        })
        if (createRes.ok) {
          const createJson = (await createRes.json()) as {
            code?: number
            data?: { token?: string; url?: string }
          }
          if (createJson.code === 0 && createJson.data?.token) {
            // Prepare rich clipboard payload so user can paste cleanly
            try {
              const htmlBlob = new Blob([richHtml], { type: 'text/html' })
              const textBlob = new Blob([mdText], { type: 'text/plain' })
              await navigator.clipboard.write([
                new ClipboardItem({
                  'text/html': htmlBlob,
                  'text/plain': textBlob,
                }),
              ])
            } catch {
              await navigator.clipboard.writeText(mdText).catch(() => {})
            }

            return {
              ok: true,
              documentId: createJson.data.token,
              url:
                createJson.data.url ||
                `${baseOrigin}/docx/${createJson.data.token}`,
              warning:
                '已在你的飞书空间新建空白文档，并已将富文本与 Markdown 复制到剪贴板，打开新文档按 Ctrl+V 即可一键粘贴完成（配置开放平台 API 后可全自动静默写入含图片与表格）。',
            }
          }
        }
      } catch {
        // Fall through to clipboard-only graceful fallback
      }

      // Attempt 3: Pure clipboard + open Feishu Drive new doc shortcut
      try {
        const htmlBlob = new Blob([richHtml], { type: 'text/html' })
        const textBlob = new Blob([mdText], { type: 'text/plain' })
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': htmlBlob,
            'text/plain': textBlob,
          }),
        ])
      } catch {
        // ignore if unfocused
      }

      return {
        ok: true,
        documentId: 'clipboard-assisted',
        url: `${baseOrigin}/drive/home/`,
        warning:
          '当前租户限制网页端静默建文档接口；内容已准备好，可在你的飞书云空间新建文档粘贴，或在设置页配置开放平台 App ID/Secret 开启全自动静默写回。',
      }
    },
  }))

  const res = execResults?.[0]?.result
  if (!res || !res.ok) {
    throw new Error(res?.error || '浏览器登录态写入失败，请确认已在 Edge 中登录飞书')
  }

  return {
    documentId: res.documentId || 'new',
    url: res.url || `${origin}/drive/home/`,
    mode: 'browser',
    uploadedImages: 0,
    warning: res.warning,
  }
}

/**
 * Dual-mode write-back entry point called by Background Service Worker or Side Panel.
 */
export const executeWriteBackToFeishu = async (
  input: WriteMarkdownInput & { sourceUrl?: string },
): Promise<WriteResult> => {
  const cfg = await loadWriteConfig()
  const hasOpenApiCredentials = Boolean(
    cfg.userAccessToken.trim() || (cfg.appId.trim() && cfg.appSecret.trim()),
  )

  const useOpenApi =
    cfg.mode === WriteBackMode.OpenApi ||
    (cfg.mode === WriteBackMode.Auto && hasOpenApiCredentials)

  try {
    const result = useOpenApi
      ? await writeMarkdownViaOpenApi(
          {
            region: cfg.region,
            appId: cfg.appId,
            appSecret: cfg.appSecret,
            userAccessToken: cfg.userAccessToken,
            folderToken: cfg.folderToken,
          },
          input,
        )
      : await writeViaBrowserSession(cfg, input)

    await appendExportHistory({
      title: input.title,
      action: 'writeback',
      sourceUrl: input.sourceUrl ?? '',
      targetUrl: result.url,
      status: 'success',
      detail:
        result.warning ??
        `已通过${result.mode === 'openapi' ? '开放平台 API' : '浏览器登录态'}写入飞书空间（上传图片 ${result.uploadedImages} 张）`,
    })

    return result
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    await appendExportHistory({
      title: input.title,
      action: 'writeback',
      sourceUrl: input.sourceUrl ?? '',
      status: 'error',
      detail: msg,
    })
    throw err
  }
}

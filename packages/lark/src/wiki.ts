export interface WikiTreeNode {
  wikiToken: string
  objToken: string
  objType: string
  title: string
  url: string
  hasChild: boolean
  children: WikiTreeNode[]
}

export interface WikiContext {
  origin: string
  spaceId: string
  wikiToken: string
  spaceName?: string
}

export interface ScanWikiTreeOptions {
  origin?: string
  spaceId?: string
  wikiToken?: string
  includeRoot?: boolean
  delayMs?: number
  maxDepth?: number
  maxNodes?: number
  signal?: AbortSignal
  onProgress?: (info: { scanned: number; currentTitle: string }) => void
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const getCsrfToken = (): string => {
  const match = /(?:^|;\s*)_csrf_token=([^;]+)/.exec(document.cookie)
  return match ? decodeURIComponent(match[1]) : ''
}

const mapObjTypeNumber = (objType: number | string | undefined): string => {
  if (typeof objType === 'string') {
    const lower = objType.toLowerCase()
    if (['docx', 'doc', 'sheet', 'bitable', 'mindnote', 'file', 'slides', 'wiki'].includes(lower)) {
      return lower
    }
  }
  switch (Number(objType)) {
    case 2:
      return 'doc'
    case 3:
      return 'sheet'
    case 8:
      return 'bitable'
    case 11:
      return 'mindnote'
    case 12:
      return 'file'
    case 15:
      return 'slides'
    case 22:
      return 'docx'
    default:
      return 'docx'
  }
}

const buildWikiNodeUrl = (origin: string, wikiToken: string): string =>
  `${origin.replace(/\/$/, '')}/wiki/${wikiToken}`

interface WikiTreeInfoResponse {
  code?: number
  data?: {
    space_id?: string
    space_name?: string
    wiki_token?: string
    tree?: {
      root_list?: string[]
      nodes?: Record<
        string,
        {
          wiki_token?: string
          obj_token?: string
          obj_type?: number | string
          title?: string
          has_child?: boolean
          parent_wiki_token?: string
        }
      >
      child_map?: Record<string, string[]>
    }
    node?: {
      space_id?: string
      wiki_token?: string
      obj_token?: string
      obj_type?: number | string
      title?: string
      has_child?: boolean
    }
  }
}

interface WikiNodeChildResponse {
  code?: number
  data?: {
    nodes?: Record<
      string,
      {
        wiki_token?: string
        obj_token?: string
        obj_type?: number | string
        title?: string
        has_child?: boolean
      }
    >
    child_map?: Record<string, string[]>
    items?: Array<{
      wiki_token?: string
      obj_token?: string
      obj_type?: number | string
      title?: string
      has_child?: boolean
    }>
  }
}

/**
 * Detect current Feishu Wiki space_id and wiki_token from URL, window globals,
 * or Feishu web API `/space/api/wiki/v2/tree/get_info`.
 */
export const detectWikiContext = async (): Promise<WikiContext | null> => {
  const origin = window.location.origin
  const wikiMatch = /\/wiki\/([A-Za-z0-9]+)/.exec(window.location.pathname)
  const wikiToken = wikiMatch?.[1]

  if (!wikiToken) {
    return null
  }

  // Try web API get_info first — most reliable source of space_id & root info
  try {
    const res = await fetch(
      `${origin}/space/api/wiki/v2/tree/get_info?wiki_token=${encodeURIComponent(wikiToken)}&with_space=true`,
      {
        method: 'GET',
        credentials: 'include',
        headers: {
          'X-Csrftoken': getCsrfToken(),
        },
      },
    )
    if (res.ok) {
      const json = (await res.json()) as WikiTreeInfoResponse
      const spaceId = json.data?.space_id ?? json.data?.node?.space_id
      if (spaceId) {
        return {
          origin,
          spaceId: String(spaceId),
          wikiToken,
          spaceName: json.data?.space_name,
        }
      }
    }
  } catch (err) {
    console.warn('[FeishuEdgePro] wiki get_info probe failed:', err)
  }

  // Fallback: inspect global window state objects
  const win = window as unknown as Record<string, unknown>
  const candidates = [
    win['DATA'],
    win['__INITIAL_STATE__'],
    win['User'],
  ] as Array<Record<string, unknown> | undefined>

  for (const obj of candidates) {
    if (!obj || typeof obj !== 'object') continue
    const serialized = (() => {
      try {
        return JSON.stringify(obj)
      } catch {
        return ''
      }
    })()
    const spaceMatch = /"space_id"\s*:\s*"?(\d+)"?/.exec(serialized)
    if (spaceMatch?.[1]) {
      return {
        origin,
        spaceId: spaceMatch[1],
        wikiToken,
      }
    }
  }

  // Fallback 2: extract from DOM scripts
  const scripts = Array.from(document.querySelectorAll('script'))
  for (const script of scripts) {
    const text = script.textContent ?? ''
    const m = /"space_id"\s*:\s*"?(\d{10,})"?/.exec(text)
    if (m?.[1]) {
      return {
        origin,
        spaceId: m[1],
        wikiToken,
      }
    }
  }

  return null
}

/**
 * Fetch immediate children of a wiki node using Feishu web session API.
 */
export const fetchWikiNodeChildren = async (
  origin: string,
  spaceId: string,
  wikiToken: string,
  signal?: AbortSignal,
): Promise<WikiTreeNode[]> => {
  const url = `${origin.replace(/\/$/, '')}/space/api/wiki/v2/tree/get_node_child/?space_id=${encodeURIComponent(spaceId)}&wiki_token=${encodeURIComponent(wikiToken)}`

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    signal,
    headers: {
      'X-Csrftoken': getCsrfToken(),
    },
  })

  if (!res.ok) {
    throw new Error(`Wiki API HTTP ${res.status}`)
  }

  const json = (await res.json()) as WikiNodeChildResponse
  if (json.code !== 0 || !json.data) {
    return []
  }

  const result: WikiTreeNode[] = []

  // Shape A: child_map + nodes dictionary (standard Feishu v2 response)
  if (json.data.nodes && json.data.child_map) {
    const childTokens =
      json.data.child_map[wikiToken] ??
      Object.values(json.data.child_map).flat()
    for (const token of childTokens) {
      const node = json.data.nodes[token]
      if (!node) continue
      const wt = node.wiki_token ?? token
      result.push({
        wikiToken: wt,
        objToken: node.obj_token ?? wt,
        objType: mapObjTypeNumber(node.obj_type),
        title: (node.title ?? '').trim() || '未命名文档',
        url: buildWikiNodeUrl(origin, wt),
        hasChild: Boolean(node.has_child),
        children: [],
      })
    }
    return result
  }

  // Shape B: nodes dictionary without child_map
  if (json.data.nodes) {
    for (const [token, node] of Object.entries(json.data.nodes)) {
      if (token === wikiToken) continue
      const wt = node.wiki_token ?? token
      result.push({
        wikiToken: wt,
        objToken: node.obj_token ?? wt,
        objType: mapObjTypeNumber(node.obj_type),
        title: (node.title ?? '').trim() || '未命名文档',
        url: buildWikiNodeUrl(origin, wt),
        hasChild: Boolean(node.has_child),
        children: [],
      })
    }
    return result
  }

  // Shape C: items array
  if (Array.isArray(json.data.items)) {
    for (const item of json.data.items) {
      if (!item.wiki_token) continue
      result.push({
        wikiToken: item.wiki_token,
        objToken: item.obj_token ?? item.wiki_token,
        objType: mapObjTypeNumber(item.obj_type),
        title: (item.title ?? '').trim() || '未命名文档',
        url: buildWikiNodeUrl(origin, item.wiki_token),
        hasChild: Boolean(item.has_child),
        children: [],
      })
    }
  }

  return result
}

/**
 * Fetch top-level root nodes of the entire wiki space.
 */
export const fetchWikiSpaceRoots = async (
  origin: string,
  spaceId: string,
  currentWikiToken: string,
  signal?: AbortSignal,
): Promise<{ spaceName: string; roots: WikiTreeNode[] }> => {
  const url = `${origin.replace(/\/$/, '')}/space/api/wiki/v2/tree/get_info?space_id=${encodeURIComponent(spaceId)}&wiki_token=${encodeURIComponent(currentWikiToken)}&with_space=true`
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    signal,
    headers: {
      'X-Csrftoken': getCsrfToken(),
    },
  })

  if (!res.ok) {
    throw new Error(`Wiki get_info HTTP ${res.status}`)
  }

  const json = (await res.json()) as WikiTreeInfoResponse
  const spaceName = json.data?.space_name || '飞书知识库'
  const rootList = json.data?.tree?.root_list ?? []
  const nodesMap = json.data?.tree?.nodes ?? {}

  const roots: WikiTreeNode[] = []
  for (const token of rootList) {
    const node = nodesMap[token]
    if (!node) continue
    const wt = node.wiki_token ?? token
    roots.push({
      wikiToken: wt,
      objToken: node.obj_token ?? wt,
      objType: mapObjTypeNumber(node.obj_type),
      title: (node.title ?? '').trim() || '未命名文档',
      url: buildWikiNodeUrl(origin, wt),
      hasChild: Boolean(node.has_child),
      children: [],
    })
  }

  return { spaceName, roots }
}

/**
 * Recursively scan either the entire Wiki space or the subtree under the current node.
 */
export const scanWikiTree = async (
  options: ScanWikiTreeOptions = {},
): Promise<{ spaceName: string; spaceId: string; nodes: WikiTreeNode[]; totalCount: number }> => {
  const {
    includeRoot = true,
    delayMs = 250,
    maxDepth = 12,
    maxNodes = 1000,
    signal,
    onProgress,
  } = options

  const ctx =
    options.origin && options.spaceId && options.wikiToken
      ? {
          origin: options.origin,
          spaceId: options.spaceId,
          wikiToken: options.wikiToken,
          spaceName: undefined,
        }
      : await detectWikiContext()

  if (!ctx) {
    throw new Error('未检测到飞书知识库（Wiki）上下文，请在飞书知识库页面（/wiki/...）使用此功能')
  }

  let scanned = 0
  const visited = new Set<string>()

  const populateChildren = async (node: WikiTreeNode, depth: number): Promise<void> => {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
    if (depth >= maxDepth || scanned >= maxNodes) return
    if (!node.hasChild) return
    if (visited.has(node.wikiToken)) return
    visited.add(node.wikiToken)

    if (delayMs > 0) {
      await sleep(delayMs)
    }

    const children = await fetchWikiNodeChildren(
      ctx.origin,
      ctx.spaceId,
      node.wikiToken,
      signal,
    )
    node.children = children

    for (const child of children) {
      scanned++
      onProgress?.({ scanned, currentTitle: child.title })
      if (scanned >= maxNodes) break
      if (child.hasChild) {
        await populateChildren(child, depth + 1)
      }
    }
  }

  let spaceName = ctx.spaceName || '飞书知识库'
  let topNodes: WikiTreeNode[] = []

  if (includeRoot) {
    try {
      const info = await fetchWikiSpaceRoots(
        ctx.origin,
        ctx.spaceId,
        ctx.wikiToken,
        signal,
      )
      spaceName = info.spaceName
      topNodes = info.roots
    } catch {
      topNodes = []
    }
  }

  // Fallback to current node subtree if root list wasn't returned or user asked for subtree
  if (topNodes.length === 0) {
    const currentTitle =
      document.title.replace(/\s*[-–|]\s*(飞书云文档|Feishu|Lark).*$/i, '').trim() ||
      '当前节点'
    const currentNode: WikiTreeNode = {
      wikiToken: ctx.wikiToken,
      objToken: ctx.wikiToken,
      objType: 'docx',
      title: currentTitle,
      url: buildWikiNodeUrl(ctx.origin, ctx.wikiToken),
      hasChild: true,
      children: [],
    }
    topNodes = [currentNode]
  }

  for (const root of topNodes) {
    scanned++
    onProgress?.({ scanned, currentTitle: root.title })
    if (scanned >= maxNodes) break
    await populateChildren(root, 0)
  }

  return {
    spaceName,
    spaceId: ctx.spaceId,
    nodes: topNodes,
    totalCount: scanned,
  }
}

import { pick } from 'es-toolkit'
import { defaultsDeep } from 'es-toolkit/compat'
import { supported } from 'browser-fs-access'
import { EventName, portImpl } from './message'

export enum SettingKey {
  Locale = 'general.locale',
  Theme = 'general.theme',
  DownloadMethod = 'download.method',
  Table = 'general.table',
  Grid = 'general.grid',
  TextHighlight = 'general.text_highlight',
  DownloadFileWithUniqueName = 'download.file_with_unique_name',
  ObsidianCallout = 'format.obsidian_callout',
  Frontmatter = 'format.frontmatter',
  AutoSpace = 'format.auto_space',
  ImageMode = 'format.image_mode',
  IncludeAttachments = 'download.include_attachments',
  FloatingToolbar = 'ui.floating_toolbar',
  WriteBackMode = 'writeback.mode',
  OpenApiRegion = 'writeback.openapi_region',
  OpenApiAppId = 'writeback.openapi_app_id',
  OpenApiFolderToken = 'writeback.openapi_folder_token',
  BrowserOrigin = 'writeback.browser_origin',
}

export enum Theme {
  Light = 'light',
  Dark = 'dark',
  System = 'system',
}

export enum DownloadMethod {
  Direct = 'direct',
  ShowSaveFilePicker = 'showSaveFilePicker',
}

export enum Table {
  Filtered = 'filtered',
  NonPhrasingContentToHTML = 'nonPhrasingContentToHTML',
  ToHTML = 'toHTML',
}

export enum Grid {
  Flatten = 'flatten',
  ToTable = 'toTable',
  ToHTML = 'toHTML',
}

export enum ImageMode {
  Local = 'local',
  Base64 = 'base64',
}

export enum WriteBackMode {
  Auto = 'auto',
  Browser = 'browser',
  OpenApi = 'openapi',
}

export enum OpenApiRegion {
  Feishu = 'feishu',
  Lark = 'lark',
}

export interface Settings {
  [SettingKey.Locale]: string
  [SettingKey.Theme]: (typeof Theme)[keyof typeof Theme]
  [SettingKey.DownloadMethod]: (typeof DownloadMethod)[keyof typeof DownloadMethod]
  [SettingKey.Table]: (typeof Table)[keyof typeof Table]
  [SettingKey.Grid]: (typeof Grid)[keyof typeof Grid]
  [SettingKey.TextHighlight]: boolean
  [SettingKey.DownloadFileWithUniqueName]: boolean
  [SettingKey.ObsidianCallout]: boolean
  [SettingKey.Frontmatter]: boolean
  [SettingKey.AutoSpace]: boolean
  [SettingKey.ImageMode]: (typeof ImageMode)[keyof typeof ImageMode]
  [SettingKey.IncludeAttachments]: boolean
  [SettingKey.FloatingToolbar]: boolean
  [SettingKey.WriteBackMode]: (typeof WriteBackMode)[keyof typeof WriteBackMode]
  [SettingKey.OpenApiRegion]: (typeof OpenApiRegion)[keyof typeof OpenApiRegion]
  [SettingKey.OpenApiAppId]: string
  [SettingKey.OpenApiFolderToken]: string
  [SettingKey.BrowserOrigin]: string
}

/**
 * Sensitive credentials are stored strictly in chrome.storage.local (never synced).
 */
export interface LocalSecrets {
  openApiAppSecret: string
  openApiUserToken: string
}

export const LOCAL_SECRETS_KEY = 'feishu_edge_pro_secrets'

export const fallbackSettings: Settings = {
  [SettingKey.Locale]: 'zh-CN',
  [SettingKey.Theme]: Theme.System,
  [SettingKey.DownloadMethod]: supported
    ? DownloadMethod.ShowSaveFilePicker
    : DownloadMethod.Direct,
  [SettingKey.Table]: Table.NonPhrasingContentToHTML,
  [SettingKey.Grid]: Grid.Flatten,
  [SettingKey.TextHighlight]: true,
  [SettingKey.DownloadFileWithUniqueName]: false,
  [SettingKey.ObsidianCallout]: true,
  [SettingKey.Frontmatter]: true,
  [SettingKey.AutoSpace]: true,
  [SettingKey.ImageMode]: ImageMode.Local,
  [SettingKey.IncludeAttachments]: true,
  [SettingKey.FloatingToolbar]: true,
  [SettingKey.WriteBackMode]: WriteBackMode.Auto,
  [SettingKey.OpenApiRegion]: OpenApiRegion.Feishu,
  [SettingKey.OpenApiAppId]: '',
  [SettingKey.OpenApiFolderToken]: '',
  [SettingKey.BrowserOrigin]: '',
}

export const getSettings = async <Key extends keyof Settings>(
  keys: Key[],
): Promise<Pick<Settings, Key>> => {
  try {
    const settings = await portImpl.sender.sendAsync(
      EventName.GetSettings,
      keys,
    )
    return pick(defaultsDeep(settings, fallbackSettings), keys)
  } catch (error) {
    console.error(error)

    return pick(fallbackSettings, keys)
  }
}

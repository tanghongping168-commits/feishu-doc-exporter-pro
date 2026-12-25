<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { LoaderCircle, CheckCircle2, AlertCircle, PlugZap } from 'lucide-vue-next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  OpenApiRegion,
  SettingKey,
  WriteBackMode,
  fallbackSettings,
} from '@/common/settings'
import { loadLocalSecrets, saveLocalSecrets } from '@/lib/feishu-writeback'
import { useSettings } from '../shared/settings'

const { query, mutation } = useSettings()

const mode = ref<string>(fallbackSettings[SettingKey.WriteBackMode])
const region = ref<string>(fallbackSettings[SettingKey.OpenApiRegion])
const appId = ref('')
const appSecret = ref('')
const userToken = ref('')
const folderToken = ref('')
const browserOrigin = ref('')

const saving = ref(false)
const testing = ref(false)
const statusMsg = ref<{ ok: boolean; text: string } | null>(null)

onMounted(async () => {
  const syncData = await chrome.storage.sync.get([
    SettingKey.WriteBackMode,
    SettingKey.OpenApiRegion,
    SettingKey.OpenApiAppId,
    SettingKey.OpenApiFolderToken,
    SettingKey.BrowserOrigin,
  ])
  mode.value =
    (syncData[SettingKey.WriteBackMode] as string) ??
    fallbackSettings[SettingKey.WriteBackMode]
  region.value =
    (syncData[SettingKey.OpenApiRegion] as string) ??
    fallbackSettings[SettingKey.OpenApiRegion]
  appId.value = (syncData[SettingKey.OpenApiAppId] as string) ?? ''
  folderToken.value = (syncData[SettingKey.OpenApiFolderToken] as string) ?? ''
  browserOrigin.value = (syncData[SettingKey.BrowserOrigin] as string) ?? ''

  const secrets = await loadLocalSecrets()
  appSecret.value = secrets.openApiAppSecret
  userToken.value = secrets.openApiUserToken
})

const handleSave = async () => {
  saving.value = true
  statusMsg.value = null
  try {
    await mutation.mutateAsync({
      [SettingKey.WriteBackMode]: mode.value as (typeof WriteBackMode)[keyof typeof WriteBackMode],
      [SettingKey.OpenApiRegion]: region.value as (typeof OpenApiRegion)[keyof typeof OpenApiRegion],
      [SettingKey.OpenApiAppId]: appId.value.trim(),
      [SettingKey.OpenApiFolderToken]: folderToken.value.trim(),
      [SettingKey.BrowserOrigin]: browserOrigin.value.trim(),
    })
    await saveLocalSecrets({
      openApiAppSecret: appSecret.value.trim(),
      openApiUserToken: userToken.value.trim(),
    })
    statusMsg.value = {
      ok: true,
      text: '写回飞书配置已保存（App Secret / User Token 仅保存在本地设备，不上传云同步）。',
    }
  } catch (err) {
    statusMsg.value = {
      ok: false,
      text: `保存失败：${err instanceof Error ? err.message : String(err)}`,
    }
  } finally {
    saving.value = false
  }
}

const handleTestConnection = async () => {
  await handleSave()
  testing.value = true
  statusMsg.value = null
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'FEP_TEST_OPENAPI',
    })) as { ok: boolean; message: string }
    statusMsg.value = {
      ok: Boolean(res?.ok),
      text: res?.message || '未收到响应',
    }
  } catch (err) {
    statusMsg.value = {
      ok: false,
      text: `测试失败：${err instanceof Error ? err.message : String(err)}`,
    }
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>双模式写回我的飞书空间</CardTitle>
    </CardHeader>
    <CardContent class="space-y-6 max-w-2xl">
      <div class="rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground space-y-1">
        <div><strong>模式 A（浏览器登录态 · 零配置）</strong>：直接复用你在 Edge 里登录的飞书网页会话，无需创建应用。</div>
        <div><strong>模式 B（开放平台 API · 推荐高频使用）</strong>：配置你自己的飞书自建应用 App ID / App Secret（或 User Access Token），可全自动静默建文档、填表格、上传回填所有图片。</div>
        <div>安全提示：Secret 与 Token 仅存于本机 <code>chrome.storage.local</code>，不经过任何第三方服务器。</div>
      </div>

      <div class="space-y-2">
        <label class="text-sm font-medium">写回通道模式</label>
        <Select v-model="mode">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem :value="WriteBackMode.Auto">
                自动选择（已填 API 凭据优先走开放平台 API，否则走浏览器登录态）
              </SelectItem>
              <SelectItem :value="WriteBackMode.Browser">
                仅使用浏览器登录态（零配置）
              </SelectItem>
              <SelectItem :value="WriteBackMode.OpenApi">
                仅使用飞书开放平台 API
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div class="space-y-2">
        <label class="text-sm font-medium">飞书 / Lark 区域</label>
        <Select v-model="region">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem :value="OpenApiRegion.Feishu">飞书中国版 (open.feishu.cn)</SelectItem>
              <SelectItem :value="OpenApiRegion.Lark">Lark 国际版 (open.larksuite.com)</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="space-y-1.5">
          <label class="text-sm font-medium">开放平台 App ID（可选）</label>
          <Input v-model="appId" placeholder="cli_xxxxxxxxxxxxxx" />
        </div>
        <div class="space-y-1.5">
          <label class="text-sm font-medium">开放平台 App Secret（仅存本机）</label>
          <Input v-model="appSecret" type="password" placeholder="••••••••••••" />
        </div>
      </div>

      <div class="space-y-1.5">
        <label class="text-sm font-medium">User Access Token（可选，优先于 App Secret）</label>
        <Input
          v-model="userToken"
          type="password"
          placeholder="u-xxxxxxxx（留空则使用 App ID + Secret 获取应用 Token）"
        />
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="space-y-1.5">
          <label class="text-sm font-medium">目标云空间文件夹 Token（可选）</label>
          <Input v-model="folderToken" placeholder="fldcnXXXXXXXX（留空则写入根目录）" />
        </div>
        <div class="space-y-1.5">
          <label class="text-sm font-medium">默认飞书站点域名（浏览器登录态）</label>
          <Input v-model="browserOrigin" placeholder="如 https://my.feishu.cn（留空自动识别）" />
        </div>
      </div>

      <div
        v-if="statusMsg"
        class="flex items-start gap-2 rounded-md border p-3 text-xs"
        :class="
          statusMsg.ok
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
        "
      >
        <CheckCircle2 v-if="statusMsg.ok" class="size-4 shrink-0 mt-0.5" />
        <AlertCircle v-else class="size-4 shrink-0 mt-0.5" />
        <span>{{ statusMsg.text }}</span>
      </div>

      <div class="flex items-center gap-3">
        <Button :disabled="saving || query.isPending.value" @click="handleSave">
          <LoaderCircle v-if="saving" class="size-4 animate-spin mr-1.5" />
          保存配置
        </Button>
        <Button
          variant="outline"
          :disabled="testing || saving"
          @click="handleTestConnection"
        >
          <LoaderCircle v-if="testing" class="size-4 animate-spin mr-1.5" />
          <PlugZap v-else class="size-4 mr-1.5" />
          测试开放平台连接
        </Button>
      </div>
    </CardContent>
  </Card>
</template>

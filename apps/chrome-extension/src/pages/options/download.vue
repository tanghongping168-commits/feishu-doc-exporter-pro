<script setup lang="ts">
import { computed, watch } from 'vue'
import { useForm, Field as VeeField } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod/v4'
import { pick } from 'es-toolkit'
import { useI18n } from 'vue-i18n'
import { LoaderCircle } from 'lucide-vue-next'
import { supported } from 'browser-fs-access'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { SettingKey, DownloadMethod, ImageMode } from '@/common/settings'
import { useSettings } from '../shared/settings'

const { t } = useI18n()

const schema = z.object({
  [SettingKey.DownloadMethod]: z.enum(DownloadMethod),
  [SettingKey.DownloadFileWithUniqueName]: z.boolean(),
  [SettingKey.ImageMode]: z.enum(ImageMode),
  [SettingKey.IncludeAttachments]: z.boolean(),
})

const { query, mutation } = useSettings()

const { meta, values, isSubmitting, handleSubmit, resetForm } = useForm({
  validationSchema: toTypedSchema(schema),
  initialValues: query.data.value,
})

watch(query.data, newValues => {
  if (newValues) {
    resetForm({
      values: pick(newValues, [
        SettingKey.DownloadMethod,
        SettingKey.DownloadFileWithUniqueName,
        SettingKey.ImageMode,
        SettingKey.IncludeAttachments,
      ]),
    })
  }
})

const onSubmit = handleSubmit.withControlled(async values => {
  await mutation.mutateAsync(values)
})

const downloadMethodDescription = computed(() => {
  switch (values[SettingKey.DownloadMethod]) {
    case DownloadMethod.Direct:
      return t('download.method.direct.description')
    case DownloadMethod.ShowSaveFilePicker:
      return t('download.method.showSaveFilePicker.description')
    default:
      return ''
  }
})
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        {{ t('download') }}
      </CardTitle>
    </CardHeader>
    <CardContent class="space-y-6">
      <form id="form-vee-download" class="w-full max-w-2xl space-y-6" @submit="onSubmit">
        <VeeField v-slot="{ field, errors }" :name="`[${SettingKey.DownloadMethod}]`">
          <Field orientation="responsive" :data-invalid="!!errors.length">
            <FieldContent>
              <FieldLabel for="form-vee-download-method">{{
                t('download.method')
              }}</FieldLabel>
              <FieldDescription>
                {{ downloadMethodDescription }}
              </FieldDescription>
              <FieldError v-if="errors.length" :errors="errors" />
            </FieldContent>
            <Skeleton v-if="query.isPending.value" class="h-9 w-40" />
            <Select
              v-else
              :name="field.name"
              :model-value="field.value"
              @update:model-value="field.onChange"
            >
              <SelectTrigger id="form-vee-download-method" :aria-invalid="!!errors.length">
                <SelectValue :placeholder="t('download.method.placeholder')" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem :value="DownloadMethod.Direct">{{
                    t('download.method.direct')
                  }}</SelectItem>
                  <SelectItem
                    :value="DownloadMethod.ShowSaveFilePicker"
                    :disabled="!supported"
                    >{{ t('download.method.showSaveFilePicker') }}</SelectItem
                  >
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </VeeField>

        <VeeField v-slot="{ field, errors }" :name="`[${SettingKey.ImageMode}]`">
          <Field orientation="responsive" :data-invalid="!!errors.length">
            <FieldContent>
              <FieldLabel>{{ t('download.image_mode') }}</FieldLabel>
              <FieldError v-if="errors.length" :errors="errors" />
            </FieldContent>
            <Skeleton v-if="query.isPending.value" class="h-9 w-40" />
            <Select
              v-else
              :model-value="field.value"
              @update:model-value="field.onChange"
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem :value="ImageMode.Local">{{
                    t('download.image_mode.local')
                  }}</SelectItem>
                  <SelectItem :value="ImageMode.Base64">{{
                    t('download.image_mode.base64')
                  }}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </VeeField>

        <VeeField v-slot="{ field, errors }" :name="`[${SettingKey.IncludeAttachments}]`">
          <Field orientation="horizontal" :data-invalid="!!errors.length">
            <FieldContent>
              <FieldLabel>{{ t('download.include_attachments') }}</FieldLabel>
            </FieldContent>
            <Skeleton v-if="query.isPending.value" class="h-6 w-12" />
            <Switch
              v-else
              :model-value="field.value"
              @update:model-value="field.onChange"
            />
          </Field>
        </VeeField>

        <VeeField
          v-slot="{ field, errors }"
          :name="`[${SettingKey.DownloadFileWithUniqueName}]`"
        >
          <Field orientation="horizontal" :data-invalid="!!errors.length">
            <FieldContent>
              <FieldLabel>{{ t('download.file_with_unique_name') }}</FieldLabel>
            </FieldContent>
            <Skeleton v-if="query.isPending.value" class="h-6 w-12" />
            <Switch
              v-else
              :model-value="field.value"
              @update:model-value="field.onChange"
            />
          </Field>
        </VeeField>

        <Button
          type="submit"
          class="relative"
          :disabled="query.isPending.value || isSubmitting"
        >
          <LoaderCircle v-if="isSubmitting" class="size-5 animate-spin" />
          <template v-if="meta.dirty">
            <span
              class="bg-primary absolute -right-1 -top-1 inline-flex size-3 animate-ping rounded-full opacity-75"
            ></span>
            <span
              class="bg-primary absolute -right-1 -top-1 inline-flex size-3 rounded-full"
            ></span>
          </template>
          {{ t('save') }}
        </Button>
      </form>
    </CardContent>
  </Card>
</template>

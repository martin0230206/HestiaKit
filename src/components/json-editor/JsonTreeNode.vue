<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, Trash2Icon } from '@lucide/vue'
import { toolWellClass } from '@/components/tool-page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  getJsonValueKind,
  parseJsonEditableValue,
  toJsonTreeChildPath,
  type JsonValueKind,
} from '@/utils/jsonEditor'

/**
 * JSON 樹狀檢視的一個節點：一列顯示 key、型別、value 與操作，展開時遞迴渲染子節點。
 *
 * 列本身沒有底色與框線，直接放在浮島上；可編輯的 key 與 value 是無框凹槽。
 * 欄寬必須與 `JsonEditorView` 的表頭一致。
 * key 與 value 在失焦或按 Enter 時透過對應的函式 prop 寫回文件；key 更新失敗時輸入框會還原。
 */
defineOptions({
  name: 'JsonTreeNode',
})

const props = defineProps<{
  /** 這個節點的 JSON 值。 */
  value: unknown
  /** 節點路徑，根節點為 `$`。 */
  path: string
  /** 目前展開的節點路徑。 */
  expandedPaths: ReadonlySet<string>
  /** 在指定路徑的物件或陣列新增一個項目；回傳是否成功。 */
  addItem: (path: string) => boolean
  /** 刪除指定路徑的項目；回傳是否成功。 */
  deleteItem: (path: string) => boolean
  /** 切換指定路徑的展開狀態。 */
  togglePath: (path: string) => void
  /** 重新命名指定路徑的 key；回傳是否成功。 */
  updateKey: (path: string, nextKey: string) => boolean
  /** 更新指定路徑的值；回傳是否成功。 */
  updateValue: (path: string, nextValue: unknown) => boolean
  /** 這個節點在父層的 key（物件）或索引（陣列）；根節點不傳。 */
  nodeKey?: string | number
  /** 巢狀深度，決定 key 欄的縮排；根節點為 0。 */
  depth?: number
}>()

const kind = computed(() => getJsonValueKind(props.value))
const isExpanded = computed(() => props.expandedPaths.has(props.path))
const childEntries = computed(() => {
  if (Array.isArray(props.value)) {
    return props.value.map((childValue, index) => ({
      key: index,
      path: toJsonTreeChildPath(props.path, index),
      value: childValue,
    }))
  }

  if (props.value !== null && typeof props.value === 'object') {
    return Object.entries(props.value as Record<string, unknown>).map(([key, childValue]) => ({
      key,
      path: toJsonTreeChildPath(props.path, key),
      value: childValue,
    }))
  }

  return []
})
const isExpandable = computed(() => childEntries.value.length > 0)
const keyLabel = computed(() => (props.nodeKey === undefined ? 'root' : String(props.nodeKey)))
const canEditKey = computed(() => typeof props.nodeKey === 'string')
const canEditValue = computed(() => !Array.isArray(props.value) && (props.value === null || typeof props.value !== 'object'))
const canAddItem = computed(() => Array.isArray(props.value) || (props.value !== null && typeof props.value === 'object'))
const canDeleteItem = computed(() => props.path !== '$')
const editableValueText = computed(() => String(props.value))
const summary = computed(() => getSummary(props.value, kind.value, childEntries.value.length))
const keyCellStyle = computed(() => ({ paddingInlineStart: `${(props.depth ?? 0) * 20 + 8}px` }))

/**
 * 產生不可直接編輯的值的摘要文字。
 *
 * @param value 節點的值。
 * @param valueKind 值的型別。
 * @param childCount 子項目數量。
 * @returns 陣列與物件回傳 `Array(n)`、`Object(n)`，其餘回傳值的文字表示。
 */
function getSummary(value: unknown, valueKind: JsonValueKind, childCount: number) {
  if (valueKind === 'array') {
    return `Array(${childCount})`
  }

  if (valueKind === 'object') {
    return `Object(${childCount})`
  }

  if (valueKind === 'string') {
    return JSON.stringify(value)
  }

  return String(value)
}

/**
 * 把 key 輸入框的內容寫回文件；沒有變更時不處理，更新失敗時還原輸入框。
 *
 * @param event 輸入框的 change 或 keydown 事件。
 */
function commitKey(event: Event) {
  if (!canEditKey.value) {
    return
  }

  const input = event.target as HTMLInputElement
  const nextKey = input.value

  if (nextKey === props.nodeKey) {
    return
  }

  if (!props.updateKey(props.path, nextKey)) {
    input.value = keyLabel.value
  }
}

/**
 * 把 value 輸入框的內容解析成 JSON 值後寫回文件；值沒有變更時不處理。
 *
 * @param event 輸入框的 change 或 keydown 事件。
 */
function commitValue(event: Event) {
  const input = event.target as HTMLTextAreaElement
  const nextValue = parseJsonEditableValue(input.value)

  if (!Object.is(nextValue, props.value)) {
    props.updateValue(props.path, nextValue)
  }
}
</script>

<template>
  <div>
    <div
      class="grid min-w-[46rem] grid-cols-[minmax(13rem,0.9fr)_6rem_minmax(16rem,1.2fr)_5rem] items-center rounded-lg text-sm transition-colors duration-150 ease-out hover:bg-foreground/[0.04] motion-reduce:transition-none"
      :data-kind="kind"
      :data-path="path"
    >
      <div class="flex min-w-0 items-center gap-1.5 py-1 pr-2" :style="keyCellStyle">
        <Button
          v-if="isExpandable"
          variant="ghost"
          size="icon-sm"
          class="shrink-0"
          :aria-label="isExpanded ? '收合節點' : '展開節點'"
          :aria-expanded="isExpanded"
          :title="isExpanded ? '收合' : '展開'"
          @click="togglePath(path)"
        >
          <ChevronDownIcon v-if="isExpanded" aria-hidden="true" />
          <ChevronRightIcon v-else aria-hidden="true" />
        </Button>
        <span v-else class="size-7 shrink-0" aria-hidden="true" />

        <Input
          v-if="canEditKey"
          :class="[toolWellClass(), 'h-8 font-mono']"
          type="text"
          :model-value="keyLabel"
          aria-label="編輯 key"
          spellcheck="false"
          autocomplete="off"
          @change="commitKey"
          @keydown.enter.prevent="commitKey"
        />
        <code v-else class="min-w-0 truncate font-mono font-medium text-foreground">{{ keyLabel }}</code>
      </div>

      <div class="px-2 py-1">
        <span class="font-mono text-xs text-muted-foreground">{{ kind }}</span>
      </div>

      <div class="min-w-0 px-2 py-1">
        <Textarea
          v-if="canEditValue"
          :class="[toolWellClass(), 'min-h-8 resize-y field-sizing-fixed py-1.5 font-mono leading-5']"
          :model-value="editableValueText"
          rows="1"
          aria-label="編輯 value"
          spellcheck="false"
          autocomplete="off"
          wrap="soft"
          @change="commitValue"
          @keydown.enter.prevent="commitValue"
        />
        <code v-else class="block truncate px-2.5 font-mono text-sm text-muted-foreground" :title="summary">{{ summary }}</code>
      </div>

      <div class="flex items-center justify-end gap-1 px-2 py-1">
        <Button v-if="canAddItem" variant="ghost" size="icon-sm" aria-label="新增項目" title="新增項目" @click="addItem(path)">
          <PlusIcon aria-hidden="true" />
        </Button>
        <span v-else class="size-7" aria-hidden="true" />
        <Button
          v-if="canDeleteItem"
          variant="ghost"
          size="icon-sm"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
          aria-label="刪除項目"
          title="刪除項目"
          @click="deleteItem(path)"
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
        <span v-else class="size-7" aria-hidden="true" />
      </div>
    </div>

    <div v-if="isExpandable && isExpanded">
      <JsonTreeNode
        v-for="entry in childEntries"
        :key="entry.path"
        :value="entry.value"
        :path="entry.path"
        :node-key="entry.key"
        :expanded-paths="expandedPaths"
        :add-item="addItem"
        :delete-item="deleteItem"
        :toggle-path="togglePath"
        :update-key="updateKey"
        :update-value="updateValue"
        :depth="(depth ?? 0) + 1"
      />
    </div>
  </div>
</template>

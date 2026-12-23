<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import {
  ArrowDownAZIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  ClipboardIcon,
  DownloadIcon,
  EllipsisIcon,
  FoldVerticalIcon,
  FolderOpenIcon,
  Minimize2Icon,
  SparklesIcon,
  Trash2Icon,
  UnfoldVerticalIcon,
  UploadIcon,
  WandSparklesIcon,
} from '@lucide/vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import JsonTreeNode from '@/components/json-editor/JsonTreeNode.vue'
import { ToolActionBar, ToolIsland, ToolPage, ToolStatus, ToolWell, toolWellClass, type ToolStatusTone } from '@/components/tool-page'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Textarea } from '@/components/ui/textarea'
import { useIsMobileViewport } from '@/composables/useAppViewport'
import { useJsonEditor, type JsonEditorViewMode } from '@/composables/useJsonEditor'
import { useTransientMessage } from '@/composables/useTransientMessage'

const {
  addTreeItem,
  canRepair,
  clearJson,
  collapseTree,
  compactJson,
  copyJson,
  copyState,
  deleteTreeItem,
  dismissLastAction,
  downloadJson,
  expandTree,
  expandedPaths,
  formatJson,
  importFile,
  isValid,
  issue,
  issueLocation,
  lastAction,
  lastActionVariant,
  loadSample,
  repairActions,
  repairJson,
  setViewMode,
  sortKeys,
  source,
  stats,
  statusLabel,
  toggleTreePath,
  treeValue,
  updateTreeKey,
  updateTreeValue,
  viewMode,
} = useJsonEditor()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

/** 內容改變後「已複製」不再成立，立即清掉，避免蓋住新的有效性狀態。 */
watch(source, () => clearTransientMessage())

/** 檢視模式分段控制的選項。 */
const viewModeOptions: Array<{ label: string; value: JsonEditorViewMode }> = [
  { label: '文字', value: 'text' },
  { label: '樹狀', value: 'tree' },
]

/** 工具列完整版面（檢視、檔案、整理排成一行）所需的最小內容寬度（px）。 */
const fullToolbarMinWidth = 500

const fileInput = ref<HTMLInputElement | null>(null)
const toolbarElement = ref<HTMLElement | null>(null)
const { width: toolbarWidth } = useElementSize(toolbarElement)
const isMobile = useIsMobileViewport()

/**
 * 工具列是否使用精簡版面：只留檢視切換與格式化，其餘收進「更多」選單。
 * 依工具列實際寬度判斷，確保任何視窗寬度都維持一行；尚未量到寬度時先以手機版面判斷。
 */
const isCompactToolbar = computed(() =>
  toolbarWidth.value > 0 ? toolbarWidth.value < fullToolbarMinWidth : isMobile.value,
)

const hasSource = computed(() => Boolean(source.value.trim()))

/** 是否顯示內容上方的解析錯誤與修復提示；空白內容視為等待輸入，不顯示錯誤。 */
const showIssue = computed(() => hasSource.value && Boolean(issue.value || canRepair.value))

/**
 * 內容島頁尾顯示的狀態，依序為：最近一次操作的結果、「已複製」暫時訊息、等待輸入、JSON 有效性。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (lastAction.value) {
    return { tone: lastActionVariant.value === 'destructive' ? 'error' : 'success', text: lastAction.value }
  }

  if (transientMessage.value) {
    return transientMessage.value
  }

  if (!hasSource.value) {
    return { tone: 'neutral', text: '等待輸入' }
  }

  return { tone: isValid.value ? 'success' : 'error', text: statusLabel.value }
})

/** 開啟系統的檔案選擇視窗。 */
function openFilePicker() {
  fileInput.value?.click()
}

/**
 * 讀取使用者選擇的 JSON 檔案，並清空 input，讓同一個檔案可以再選一次。
 *
 * @param event 檔案 input 的 change 事件。
 */
function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (file) {
    void importFile(file)
  }

  input.value = ''
}

/**
 * 複製目前的 JSON 內容，並在狀態區短暫顯示「已複製」。
 * 會先清掉上一個操作訊息，避免蓋住複製結果；複製失敗的訊息由 composable 的操作訊息提供。
 */
async function handleCopy() {
  dismissLastAction()
  clearTransientMessage()
  await copyJson()

  if (copyState.value === 'copied') {
    showTransientMessage({ tone: 'success', text: '已複製' })
  }
}
</script>

<template>
  <ToolPage title="JSON 編輯器" description="格式化、修復 JSON，並以文字或樹狀檢視編輯" fill wide>
    <!-- 浮動工具列：檢視、檔案、整理三組，任何寬度都只佔一行，捲動時黏在頂端（手機在應用程式頂列下方）。「複製」在內容島頁尾的動作列。 -->
    <div
      ref="toolbarElement"
      role="group"
      aria-label="JSON 編輯工具"
      class="sticky top-14 z-10 flex min-w-0 items-center gap-1.5 rounded-2xl bg-card p-1.5 text-card-foreground shadow-island md:top-4 dark:ring-1 dark:ring-foreground/5"
    >
      <SegmentedControl
        :model-value="viewMode"
        label="檢視模式"
        :options="viewModeOptions"
        hide-label
        fit
        @update:model-value="setViewMode"
      />

      <template v-if="!isCompactToolbar">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="ghost" size="lg" class="px-3 max-[768px]:h-10">
              <FolderOpenIcon aria-hidden="true" />
              檔案
              <ChevronDownIcon class="text-muted-foreground" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="w-44">
            <DropdownMenuItem @select="openFilePicker">
              <UploadIcon aria-hidden="true" />
              開啟檔案…
            </DropdownMenuItem>
            <DropdownMenuItem :disabled="!source" @select="downloadJson">
              <DownloadIcon aria-hidden="true" />
              下載
            </DropdownMenuItem>
            <DropdownMenuItem @select="loadSample">
              <SparklesIcon aria-hidden="true" />
              載入範例
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" :disabled="!source" @select="clearJson">
              <Trash2Icon aria-hidden="true" />
              清空
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <ButtonGroup aria-label="整理">
          <Button variant="outline" size="lg" class="pr-3 pl-3.5" :disabled="!source" @click="formatJson">
            <WandSparklesIcon aria-hidden="true" />
            格式化
          </Button>
          <Button variant="outline" size="lg" class="px-3" :disabled="!source" @click="compactJson">
            <Minimize2Icon aria-hidden="true" />
            壓縮
          </Button>
          <Button variant="outline" size="lg" class="pr-3.5 pl-3" title="依 key 排序" :disabled="!source" @click="sortKeys">
            <ArrowDownAZIcon aria-hidden="true" />
            排序
          </Button>
        </ButtonGroup>
      </template>

      <Button v-else variant="outline" size="lg" class="px-3.5 max-[768px]:h-10" :disabled="!source" @click="formatJson">
        <WandSparklesIcon aria-hidden="true" />
        格式化
      </Button>

      <DropdownMenu v-if="isCompactToolbar">
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon-lg" class="ml-auto max-[768px]:size-10" aria-label="更多動作">
            <EllipsisIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-44">
          <DropdownMenuItem :disabled="!source" @select="compactJson">
            <Minimize2Icon aria-hidden="true" />
            壓縮
          </DropdownMenuItem>
          <DropdownMenuItem :disabled="!source" @select="sortKeys">
            <ArrowDownAZIcon aria-hidden="true" />
            依 key 排序
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem @select="openFilePicker">
            <UploadIcon aria-hidden="true" />
            開啟檔案…
          </DropdownMenuItem>
          <DropdownMenuItem :disabled="!source" @select="downloadJson">
            <DownloadIcon aria-hidden="true" />
            下載
          </DropdownMenuItem>
          <DropdownMenuItem @select="loadSample">
            <SparklesIcon aria-hidden="true" />
            載入範例
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" :disabled="!source" @select="clearJson">
            <Trash2Icon aria-hidden="true" />
            清空
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <input ref="fileInput" class="hidden" type="file" accept=".json,application/json,text/json" @change="handleFileChange" />
    </div>

    <ToolIsland :title="viewMode === 'text' ? 'JSON 內容' : '樹狀內容'" class="lg:flex-1">
      <template v-if="viewMode === 'tree'" #actions>
        <Button variant="ghost" :disabled="!isValid" @click="expandTree">
          <UnfoldVerticalIcon aria-hidden="true" />
          展開
        </Button>
        <Button variant="ghost" :disabled="!isValid" @click="collapseTree">
          <FoldVerticalIcon aria-hidden="true" />
          收合
        </Button>
      </template>

      <Alert v-if="showIssue" variant="destructive" class="border-transparent bg-destructive/10 px-3 py-2.5 dark:bg-destructive/15">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>{{ issueLocation || '解析失敗' }}</AlertTitle>
        <AlertDescription>
          <span v-if="issue" class="block">{{ issue.message }}</span>
          <div v-if="canRepair" class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <ul class="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
              <li v-for="action in repairActions" :key="action.kind">{{ action.label }}：{{ action.count }} 處</li>
            </ul>
            <Button variant="outline" class="bg-card text-foreground dark:bg-card" @click="repairJson">
              <WandSparklesIcon aria-hidden="true" />
              自動修復
            </Button>
          </div>
        </AlertDescription>
      </Alert>

      <Textarea
        v-if="viewMode === 'text'"
        v-model="source"
        :class="[toolWellClass(), 'min-h-[60svh] flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed lg:min-h-48']"
        name="json-editor-source"
        placeholder="貼上或輸入 JSON…"
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        aria-label="JSON 內容"
        :aria-invalid="(hasSource && !isValid) || undefined"
      />

      <!-- 高度由 flex 分配（basis 為 0），節點再多也只在這一區捲動；未填滿視窗的窄版面以 min-h 作為固定高度。 -->
      <div
        v-else-if="isValid"
        class="min-h-[60svh] flex-1 basis-0 overflow-auto overscroll-contain lg:min-h-48"
        role="region"
        aria-label="JSON 樹狀內容"
      >
        <div class="min-w-[46rem]">
          <div
            class="sticky top-0 z-10 grid grid-cols-[minmax(13rem,0.9fr)_6rem_minmax(16rem,1.2fr)_5rem] bg-card pb-1 text-xs text-muted-foreground"
          >
            <span class="px-2 py-1.5">key</span>
            <span class="px-2 py-1.5">type</span>
            <span class="px-2 py-1.5">value</span>
            <span class="px-2 py-1.5 text-right">操作</span>
          </div>

          <JsonTreeNode
            :value="treeValue"
            path="$"
            :expanded-paths="expandedPaths"
            :add-item="addTreeItem"
            :delete-item="deleteTreeItem"
            :toggle-path="toggleTreePath"
            :update-key="updateTreeKey"
            :update-value="updateTreeValue"
          />
        </div>
      </div>

      <ToolWell v-else class="grid min-h-[60svh] flex-1 place-items-center px-6 lg:min-h-48">
        <p class="text-center text-sm text-pretty text-muted-foreground">
          {{ hasSource ? '修正 JSON 格式後，這裡會顯示樹狀結構' : '切換到文字檢視貼上 JSON，這裡會顯示樹狀結構' }}
        </p>
      </ToolWell>

      <template #footer>
        <ToolActionBar>
          <ToolStatus
            :tone="status.tone"
            :text="status.text"
            :stats="[`${stats.lines} 行`, `${stats.characters} 字元`]"
          />
          <template #actions>
            <Button size="lg" class="px-4" :disabled="!source" @click="handleCopy">
              <CheckIcon v-if="transientMessage?.text === '已複製'" aria-hidden="true" />
              <ClipboardIcon v-else aria-hidden="true" />
              複製
            </Button>
          </template>
        </ToolActionBar>
      </template>
    </ToolIsland>
  </ToolPage>
</template>

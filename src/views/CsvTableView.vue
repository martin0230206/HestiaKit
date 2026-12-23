<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CheckIcon, ClipboardIcon, UploadIcon } from '@lucide/vue'
import SwitchControl from '@/components/forms/SwitchControl.vue'
import {
  ToolActionBar,
  ToolIsland,
  ToolPage,
  ToolSplit,
  ToolStats,
  ToolStatus,
  ToolWell,
  toolWellClass,
  type ToolStatusTone,
} from '@/components/tool-page'
import { Button } from '@/components/ui/button'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useCsvTable } from '@/composables/useCsvTable'
import { useTransientMessage } from '@/composables/useTransientMessage'

const fileInput = ref<HTMLInputElement | null>(null)

const {
  clearSource,
  copyState,
  copyTable,
  fileState,
  hasHeader,
  hasTable,
  isValid,
  issue,
  loadFile,
  loadSample,
  source,
  sourceStats,
  table,
  tableStats,
} = useCsvTable()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

/** 輸入或選項改變時 composable 會把複製狀態重設為 idle；此時一併清掉暫時訊息，避免「已複製」蓋住新的狀態或錯誤。 */
watch(copyState, (state) => {
  if (state === 'idle') {
    clearTransientMessage()
  }
})

const hasSource = computed(() => Boolean(source.value.trim()))
const canCopyTable = computed(() => hasTable.value && isValid.value)

/**
 * 錯誤訊息：解析器有回報位置時，在訊息前加上「第 N 行，第 N 欄」。
 */
const issueText = computed(() => {
  if (!issue.value) {
    return ''
  }

  const { column, line, message } = issue.value

  return line && column ? `第 ${line} 行，第 ${column} 欄：${message}` : message
})

/**
 * 結果島頁尾顯示的狀態，依序為：暫時訊息、檔案讀取中或讀取失敗、等待輸入、格式錯誤、沒有欄位、已解析。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  if (fileState.value === 'loading') {
    return { tone: 'neutral', text: '讀取檔案中…' }
  }

  if (fileState.value === 'failed') {
    return { tone: 'error', text: '無法讀取這個檔案，請確認檔案格式後再試一次' }
  }

  if (!hasSource.value) {
    return { tone: 'neutral', text: '等待輸入' }
  }

  if (!isValid.value) {
    return { tone: 'error', text: issueText.value || 'CSV 格式錯誤' }
  }

  return hasTable.value ? { tone: 'success', text: '已解析' } : { tone: 'neutral', text: '沒有可顯示的欄位' }
})

/** 開啟系統的檔案選擇視窗。 */
function openFilePicker() {
  fileInput.value?.click()
}

/**
 * 讀取使用者選擇的 CSV 檔案，完成後清空 input，讓同一個檔案可以再選一次。
 *
 * @param event 檔案 input 的 change 事件。
 */
async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (file) {
    await loadFile(file)
  }

  input.value = ''
}

/**
 * 以 Tab 分隔格式複製表格，並在狀態區短暫顯示結果。
 * 剪貼簿無法使用時顯示較久的錯誤訊息，提示改用手動選取。
 */
async function handleCopy() {
  await copyTable()

  if (copyState.value === 'copied') {
    showTransientMessage({ tone: 'success', text: '已複製' })
  } else if (copyState.value === 'failed') {
    showTransientMessage({ tone: 'error', text: '無法存取剪貼簿，請手動選取表格內容複製' }, 6000)
  }
}
</script>

<template>
  <ToolPage title="CSV 表格檢視器" description="貼上或開啟 CSV，解析成可捲動檢視的表格" fill>
    <ToolSplit>
      <template #start>
        <ToolIsland title="CSV 內容">
          <template #actions>
            <Button variant="outline" :disabled="fileState === 'loading'" @click="openFilePicker">
              <UploadIcon aria-hidden="true" />
              {{ fileState === 'loading' ? '讀取中…' : '開啟 CSV' }}
            </Button>
            <Button variant="ghost" @click="loadSample">載入範例</Button>
            <Button
              variant="ghost"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
              :disabled="!source"
              @click="clearSource"
            >
              清空
            </Button>
            <input ref="fileInput" class="hidden" type="file" accept=".csv,text/csv" @change="handleFileChange" />
          </template>

          <SwitchControl v-model="hasHeader" label="第一列作為標題" description="關閉時會自動產生欄位名稱" />

          <Textarea
            v-model="source"
            :class="[toolWellClass(), 'min-h-56 flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed md:min-h-[30svh] lg:min-h-48']"
            name="csv-table-source"
            placeholder="貼上 CSV 內容，支援引號與多行欄位…"
            wrap="off"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="CSV 輸入內容"
            :aria-invalid="(hasSource && !isValid) || undefined"
          />

          <template #footer>
            <ToolStats :items="[`${sourceStats.lines} 行`, `${sourceStats.characters} 字元`]" />
          </template>
        </ToolIsland>
      </template>

      <template #end>
        <ToolIsland variant="result" title="表格預覽">
          <!-- 高度由 flex 分配（basis 為 0），內容再長也只在凹槽內捲動；未填滿視窗的窄版面以 min-h 作為固定高度。 -->
          <ToolWell class="flex min-h-80 flex-1 basis-0 flex-col overflow-hidden p-0 lg:min-h-48">
            <div
              v-if="canCopyTable"
              class="min-h-0 flex-1 overflow-auto overscroll-contain rounded-[inherit] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset"
              tabindex="0"
              role="region"
              aria-label="CSV 表格預覽"
            >
              <table class="w-max min-w-full caption-bottom text-sm">
                <TableHeader class="[&_tr]:border-b-0">
                  <TableRow class="hover:bg-transparent">
                    <TableHead
                      v-for="(header, columnIndex) in table.headers"
                      :key="`${columnIndex}-${header}`"
                      scope="col"
                      class="sticky top-0 z-10 bg-well-result px-3 shadow-[inset_0_-1px_0_var(--border)]"
                    >
                      {{ header }}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody class="[&_tr:last-child]:border-b-0">
                  <TableRow v-for="(row, rowIndex) in table.rows" :key="rowIndex" class="border-foreground/[0.06] hover:bg-foreground/[0.04]">
                    <TableCell
                      v-for="(cell, columnIndex) in row"
                      :key="`${rowIndex}-${columnIndex}`"
                      class="max-w-80 px-3 align-top wrap-break-word whitespace-pre-wrap"
                    >
                      {{ cell }}
                    </TableCell>
                  </TableRow>
                  <TableRow v-if="table.rows.length === 0" class="hover:bg-transparent">
                    <TableCell :colspan="table.headers.length" class="h-32 text-center text-muted-foreground">
                      沒有資料列
                    </TableCell>
                  </TableRow>
                </TableBody>
              </table>
            </div>
            <p v-else class="grid flex-1 place-items-center px-6 text-center text-sm text-pretty text-muted-foreground">
              {{
                !hasSource
                  ? '貼上 CSV 或開啟檔案後，表格會顯示在這裡'
                  : isValid
                    ? 'CSV 內容沒有可顯示的欄位'
                    : '修正 CSV 內容後會顯示表格'
              }}
            </p>
          </ToolWell>

          <template #footer>
            <ToolActionBar>
              <ToolStatus
                :tone="status.tone"
                :text="status.text"
                :stats="[`${tableStats.columns} 欄`, `${tableStats.rows} 列`]"
              />
              <template #actions>
                <Button size="lg" class="px-4" :disabled="!canCopyTable" @click="handleCopy">
                  <CheckIcon v-if="transientMessage?.text === '已複製'" aria-hidden="true" />
                  <ClipboardIcon v-else aria-hidden="true" />
                  複製表格
                </Button>
              </template>
            </ToolActionBar>
          </template>
        </ToolIsland>
      </template>
    </ToolSplit>
  </ToolPage>
</template>

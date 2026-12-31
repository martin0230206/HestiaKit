# HestiaKit 開發規格

本文件是 HestiaKit 後續開發與自動化代理協作的依據。新增功能、調整架構、整理檔案或由 AI agent 修改程式碼時，應優先符合這裡定義的分層、檔案結構與驗證規則。

## 代理協作規則

- 修改前先理解現有檔案與模式，不引入與既有架構不一致的新抽象。
- 不得覆蓋、還原或刪除使用者既有變更，除非使用者明確要求。
- 變更應保持聚焦，避免順手重構無關檔案。
- 若修改行為，回覆中應說明已驗證的命令；若無法驗證，也要明確說明原因。
- 優先使用 repo 既有工具、元件與 helper；只有在能降低實際複雜度或符合既有模式時才新增抽象。
- 新增套件前應確認必要性，並確保符合純前端與隱私優先定位。

## 專案定位

HestiaKit 是隱私優先的純前端瀏覽器工具箱。所有工具必須在使用者瀏覽器內完成處理，不應把使用者輸入、剪貼簿內容、上傳資料或產生結果送出裝置。

專案採用：

- Vite
- Vue 3
- TypeScript
- Vue Router hash mode
- Tailwind CSS 4（透過 `@tailwindcss/vite`）
- shadcn-vue 元件（`reka-ui` 為基礎，設定於 `components.json`）
- `@lucide/vue` 圖示
- Vitest（需要 DOM 的測試使用 jsdom）
- GitHub Pages 靜態部署

工具專用的第三方函式庫：

- `pdfjs-dist`：讀取與轉譯 PDF。
- `@pdfme/pdf-lib`：寫入 PDF 浮水印，以及產生 Markdown 轉 PDF 的文件。
- `fflate`：壓縮打包輸出檔，以及解開 WOFF 字型。
- `marked`：解析 Markdown（只用 lexer，不產生 HTML）。
- `fontkit`：讀取字型並把用到的字形子集化後嵌入 PDF。
- `@fontsource/noto-sans-tc`、`@fontsource/noto-sans-mono`：Markdown 轉 PDF 使用的字型，隨站提供，只在用到時載入。固定使用 5.x，6.x 只提供 WOFF2，`fontkit` 無法正確子集化。
- `turndown`、`turndown-plugin-gfm`：把剪貼簿 HTML 轉成 Markdown。

## 核心原則

- 使用者資料預設不離開瀏覽器。
- 不得為工具核心功能新增遠端 API、遙測、追蹤或外部資料傳輸，除非使用者明確要求並理解影響。
- 工具邏輯應盡量寫成純函式，放在 `src/utils/`，方便測試。
- 頁面只負責組合畫面、串接 composable 與處理頁面專屬 DOM 行為。
- 共用互動狀態應放在 `src/composables/`。
- 共用 UI 控制元件應放在 `src/components/` 下的對應分類。
- 新增工具時，路由與側欄不得各自手寫一份資料，必須透過 `src/tools/index.ts` 註冊，並指定工具分類。
- `dist/` 僅由 CI 建置產出，本機產物不得進入 Git。
- 使用 `localStorage`、clipboard、matchMedia 等瀏覽器 API 時，要處理不可用、權限拒絕或私密瀏覽情境。
- 本機轉換紀錄應限制數量，避免無界成長；既有工具多以 `hestiakit-*` 作為 storage key 前綴。

## 檔案結構規格

目前主要結構如下：

```text
src/
  App.vue
  main.ts
  router/
    index.ts
  tools/
    index.ts
  layouts/
    AppLayout.vue
  views/
    <ToolName>View.vue          # 每個工具一個，例如 JsonEditorView.vue
  components/
    ui/                         # shadcn-vue 元件，每個元件一個資料夾
      button/
      card/
      sidebar/
      ...
    forms/
      RangeControl.vue
      SegmentedControl.vue
      SwitchControl.vue
    tool-page/                  # 工具頁共用版面元件
      ToolPage.vue
      ToolIsland.vue
      ToolSplit.vue
      ToolWell.vue
      ToolStatus.vue
      ToolStats.vue
      ToolActionBar.vue
      context.ts
      index.ts
    navigation/
      AppTopBar.vue
      SidebarNav.vue
    theme/
      ThemeToggle.vue
    base64/
      Base64HistoryDrawer.vue
    json-editor/
      JsonTreeNode.vue
    markdown-pdf/
      MarkdownPdfPreview.vue
      MarkdownPdfPreviewPage.vue
    pdf-image-converter/
      ConversionRiskDialog.vue
    pdf-watermark/
      WatermarkPreview.vue
  composables/
    use<ToolName>.ts            # 每個工具一個，例如 useJsonEditor.ts
    useTheme.ts
    useAppViewport.ts           # 手機斷點與頂列動作容器
    useTransientMessage.ts      # 「已複製」這類暫時狀態訊息
  utils/
    <tool>.ts                   # 每個工具的核心邏輯，例如 jsonEditor.ts
    <tool>.test.ts
    toolSearch.ts               # 側欄工具搜尋的過濾邏輯
  workers/
    markdownPdf.worker.ts
    pdfWatermark.worker.ts
  lib/
    utils.ts                    # shadcn-vue 的 cn() class 合併 helper
  types/
    fontkit.d.ts
    turndown-plugin-gfm.d.ts
  styles/
    theme.css
    global.css
public/
  pdfjs/                        # PDF.js 執行期資源：cmaps、iccs、standard_fonts、wasm
  THIRD_PARTY_NOTICES.txt
docs/                           # 工具選型與研究紀錄
```

`src/` 內的匯入使用 `@/` 別名（對應 `src/`），例如 `@/components/ui/button`。

各資料夾責任：

- `src/router/`：只負責建立 router 與套用路由模式。
- `src/tools/`：工具 metadata 的唯一來源，包含工具分類、工具名稱、路徑、導覽標籤、圖示與頁面 component。
- `src/layouts/`：應用程式骨架，例如側欄與主內容區。
- `src/views/`：頁面級元件，一個工具原則上對應一個 view。
- `src/components/ui/`：以 shadcn-vue CLI 產生的基礎元件（Button、Card、Textarea、Sidebar 等），依 `components.json` 設定管理。
- `src/components/forms/`：可跨工具重用的表單控制元件，內部包裝 `ui/` 的 Slider、ToggleGroup、Switch。
- `src/components/tool-page/`：工具頁共用版面元件，所有工具頁都以它們組成，詳見「工具頁版面規格」。
- `src/components/navigation/`：導覽元件，包含側欄（含工具搜尋）與手機頂列。
- `src/components/theme/`：主題相關 UI 元件。
- `src/components/<tool>/`：特定工具專用但可拆分的子元件。
- `src/composables/`：Vue reactive 狀態、瀏覽器 API 串接、跨元件互動邏輯。
- `src/utils/`：不依賴 Vue 的純邏輯、資料轉換、解析、產生器與測試。
- `src/workers/`：Web Worker 進入點，用於會阻塞主執行緒的重運算，例如 PDF 浮水印寫入、Markdown 排版與 PDF 產生。
- `src/lib/`：shadcn-vue 元件共用的 helper，不放工具邏輯。
- `src/types/`：缺少型別宣告的第三方套件補充宣告。
- `src/styles/`：全域樣式與設計 token。
- `public/pdfjs/`：PDF.js 執行期需要的 cmaps、ICC、標準字型與 wasm，由程式以 `import.meta.env.BASE_URL` 組出路徑載入，不從 CDN 取得。升級 `pdfjs-dist` 時要同步更新這些檔案與 `public/THIRD_PARTY_NOTICES.txt`。

## 新增工具流程

新增工具時，請依序建立或更新以下檔案：

1. 在 `src/utils/` 新增工具核心邏輯。
2. 在 `src/utils/` 新增對應測試，檔名使用 `<tool>.test.ts`。
3. 若工具有較多互動狀態，在 `src/composables/` 新增 `use<ToolName>.ts`。
4. 在 `src/views/` 新增 `<ToolName>View.vue`，以 `src/components/tool-page/` 的元件組成版面。
5. 若頁面需要拆分專用子元件，放在 `src/components/<tool>/`。
6. 若有會阻塞主執行緒的重運算，在 `src/workers/` 新增 worker。
7. 在 `src/tools/index.ts` 註冊工具。

工具註冊範例：

```ts
{
  name: 'password-generator',
  path: '',
  label: '密碼產生器',
  icon: KeyRoundIcon,
  categoryId: 'security',
  component: PasswordGeneratorView,
}
```

`name` 應穩定且唯一，供 router named route 與側欄使用。`path` 不應以 `/` 開頭，首頁工具使用空字串。`icon` 是從 `@lucide/vue` 匯入的圖示元件，不使用字串或 emoji。`categoryId` 必須對應 `toolCategories` 中已定義的分類。

目前工具分類：

- `security`（安全工具）：密碼產生器、金鑰或安全輔助工具。
- `encoding`（編碼與雜湊）：Base64、MD5、URL、Hex、SHA 等編碼、解碼、雜湊工具。
- `data-text`（資料與文字）：JSON、CSV、Markdown、清單等資料與文字的編輯、轉換、檢視工具。
- `pdf`（PDF 工具）：Markdown 轉 PDF、PDF 轉圖片、浮水印等 PDF 產生與處理工具。

目前已註冊的工具：

| `name` | 標籤 | 分類 |
| --- | --- | --- |
| `password-generator` | 密碼產生器（首頁） | `security` |
| `base64` | Base64 | `encoding` |
| `md5` | MD5 | `encoding` |
| `json-editor` | JSON 編輯器 | `data-text` |
| `duplicate-items` | 去除重複項目 | `data-text` |
| `json-markdown-table` | JSON 轉表格 | `data-text` |
| `csv-table` | CSV 表格檢視器 | `data-text` |
| `clipboard-markdown` | 剪貼簿轉 Markdown | `data-text` |
| `markdown-pdf` | Markdown 轉 PDF | `pdf` |
| `pdf-image-converter` | PDF 轉圖片 | `pdf` |
| `pdf-watermark` | PDF 增加浮水印 | `pdf` |

## View 與 Composable 分工

View 應保留：

- 頁面 template
- 頁面專屬樣式
- DOM 尺寸、焦點、捲動等畫面行為
- 組合元件與 composable

Composable 應承擔：

- reactive 狀態
- computed 衍生資料
- watch 產生的狀態同步
- 使用者操作函式
- 瀏覽器 API 串接，例如 clipboard、localStorage、matchMedia

Utils 應承擔：

- 純資料處理
- 產生器
- parser / formatter / serializer
- 不依賴 Vue 的可測邏輯

## UI 與樣式規格

- 版面與樣式以 Tailwind utility class 為主，色彩與尺寸透過既有 CSS variables 取用，不在單一元件內硬寫大量新色票。
- 共用尺寸、間距、圓角與色彩 token 應放在 `src/styles/theme.css`，淺色與深色主題以 `:root[data-theme]` 區分。
- Tailwind 匯入、`@theme` 對應、基礎 reset 與全域 HTML/body 行為放在 `src/styles/global.css`。
- 按鈕、卡片、輸入框、表格、提示等基礎元件優先使用 `src/components/ui/` 既有元件；缺少時以 shadcn-vue CLI 依 `components.json` 新增，不另外手寫一套。
- 表單控制優先使用 `src/components/forms/` 內既有元件。
- 圖示統一使用 `@lucide/vue`。
- 工具頁面應維持工作型介面，避免 landing page 式的大篇幅介紹。
- 側欄導覽必須由 `src/tools/index.ts` 產生，不在 `SidebarNav.vue` 手寫工具清單。
- 介面文字使用正體中文；技術縮寫或標準名稱可保留原文。
- 確保桌面與手機寬度下文字不重疊、不溢出主要控制項。

## 工具頁版面規格

所有工具頁採用同一套「浮島」版面：每個工具是畫布上兩三張浮起的圓角卡片，只有結果那一張帶主色。新增或修改工具頁時應沿用，不另起一套排法。可參考 `Base64View.vue`（輸入與輸出兩島填滿高度）與 `Md5View.vue`（下方多一張島）。

區塊順序固定為：頁內標題與一行說明、選項、輸入島、結果島。

共用元件（由 `@/components/tool-page` 匯入，各檔案有 JSDoc）：

- `ToolPage`：頁內標題、說明、`#actions`（頁面動作，手機會移到頂列，以 slot prop `compact` 切成圖示按鈕）、`#options`（選項，不包卡片）。`fill` 用於輸入與輸出兩島的頁面，`lockHeight` 用於需要島內捲動的工作區。
- `ToolIsland`：浮島。`variant="result"` 是結果島；`#actions` 是標題列右側動作，`#footer` 是頁尾。
- `ToolSplit`：輸入與結果兩島並排（`lg` 以上），`#divider` 放兩島之間的控制。
- `ToolWell`、`toolWellClass()`：凹槽，用於文字區、唯讀輸出、開關格與上傳區。
- `ToolStatus`、`ToolStats`：狀態與統計。
- `ToolActionBar`：結果島頁尾的動作列，左側狀態、右側主要動作；手機會成為底部浮動動作條。每頁只放一個。

版面規則：

- 表面只有三層：畫布、浮島、凹槽，靠底色差區分。凹槽不加框線，浮島內不再放浮島或有框卡片。上傳區的虛線框與 `Alert` 是例外。
- 每頁只有一顆實心主色按鈕，放在 `ToolActionBar` 右側。次要動作用 outline 或 ghost；清空、移除等破壞性動作用 ghost 加 destructive 文字色。同一個動作不提供兩個入口。
- 有效性、統計、進度與「已複製」這類暫時訊息集中在 `ToolStatus`，不使用散落的 Badge 或獨立狀態卡。狀態以圖示或圓點加文字呈現，不只靠顏色。統計以間距分隔，每項是數字加單位。
- 圓角：浮島 `rounded-2xl`，凹槽與按鈕 `rounded-lg`；`rounded-full` 只用於分段控制、搜尋框、側欄項目、膠囊開關與計數。
- 字級：內文、按鈕與輸入至少 `text-sm`，`text-xs` 只用於統計與輔助說明。不使用 `uppercase` 與加寬字距。等寬字只用於結果與編輯區。
- 頁面說明維持一行。隱私說明只出現在側欄底部與檔案上傳區。
- 手機上可點擊目標至少 40px 高，主要動作與頂列按鈕至少 44px。
- DOM 順序要與視覺順序一致，不以 CSS `order` 調換區塊。
- 過場只用於回應操作，時間 150 至 200ms，並加上 `motion-reduce:transition-none`。
- 1280×800 下不捲動就要同時看到輸入、結果與主要動作。

## 測試規格

新增或修改 `src/utils/` 的行為時，必須補或更新 Vitest 測試。

測試檔與受測檔放在同一個資料夾。元件或 composable 的測試若需要 DOM，在檔案第一行加上 `// @vitest-environment jsdom`，並使用 `@vue/test-utils` 掛載元件。

常用命令：

```powershell
npm run test
npm run build
```

修改 UI-only 樣式時可視情況只跑 build；修改核心工具邏輯、parser、formatter、generator 時必須跑 test。

若因環境限制無法執行測試或建置，必須在回覆中明確說明未驗證項目與原因。

## 建置與部署

本專案使用 GitHub Pages 靜態部署：

- Router 使用 hash mode。
- Vite `base` 使用相對路徑設定。
- GitHub Actions 會執行 `npm ci`、`npm run test`、`npm run build` 並上傳 `dist/`。

`dist/` 是 CI 產物，已列入 `.gitignore`。本機 build 產生的 `dist/` 不應加入 Git。

## Docker 規格

Docker 只用於本機啟動與預覽，不作為線上部署方式。線上部署仍以 GitHub Pages 為準。

容器化規格：

- `Dockerfile` 使用 Node.js image。
- image build 時執行 `npm ci`、`npm run test` 與 `npm run build`。
- container 啟動時使用 `npm run preview` serve 已建置的 `dist/`。
- 本地啟動入口使用 `compose.yaml`，固定對外開放 `http://localhost:8080`。
- 不使用 Nginx；避免讓本機 Docker 與正式部署路徑產生額外差異。
- `.dockerignore` 必須排除 `node_modules/`、`dist/`、log 與本機 IDE 設定。

常用命令：

```powershell
docker compose up --build
docker compose down
```

## 提交前檢查

提交前至少確認：

- 新工具已在 `src/tools/index.ts` 註冊。
- 側欄與路由沒有重複手寫工具 metadata。
- 核心邏輯有對應測試。
- `npm run test` 通過。
- `npm run build` 通過。
- 若修改 Dockerfile 或 Compose 設定，`docker compose up --build` 可正常啟動。
- `dist/` 沒有被 staged。
- `node_modules/`、log 與本機 IDE 設定沒有被 staged。

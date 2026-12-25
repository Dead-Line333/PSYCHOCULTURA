# PSYCHOCULTURA

**精神活性文化 · 獨立的開放檔案**
*The collected states · An independent research archive*

線上閱讀：https://psychocultura-production.up.railway.app

PSYCHOCULTURA 是一份雙語（繁體中文／English）的精神活性文化檔案。它記錄這些分子如何進入歷史、醫學、法律與藝術——而不是如何服用它們。

如果你在藥物社群待過，會發現關於物質本身的討論已經很多：化學結構、劑量、體驗報告，英文和中文都不缺。缺的是它們的歷史：誰在什麼時候、為了什麼理由，把一種分子送進診所、法庭、實驗室或街頭；政策如何形成；恐慌如何被製造；研究又如何在一紙禁令之外，慢慢地死去、再慢慢地回來。

這份檔案試圖補上那一塊。

## 編輯立場

- **史學，而非獵奇。** 每篇條目盡量回到一手文獻與可靠的二手研究，引用可查（`[[cite:N]]` 指向條目末的參考文獻）。
- **不提供服用指導。** 本站不刊登劑量建議、取得管道或體驗報告式的內容。
- **減少傷害是常識，不是灰色地帶。** 討論政策與風險時，以證據為準，不以道德恐慌為準。
- **雙語並行。** 中文與英文條目互為對照；翻譯是一種編輯行為，不是附屬品。

## 內容

條目按分類組織：歷史與人類學、醫學與科學、法律與政策、藝術與文學、社會與文化等，並附年表。

代表條目：〈LSD 簡史〉——從 1938 年的實驗室、薩斯喀徹溫的診所、冷戰的暗房，到今天的臨床試驗，一枚分子的出走與返鄉。

## 技術

Node.js + SQLite，單一管理員（暫時），Markdown 編輯。無框架、無追蹤、無廣告；整份檔案可一鍵匯出為 JSON（含內嵌圖片，不含帳號與密碼），也可匯入還原。

### 環境變數

| 變數 | 預設 | 用途 |
| --- | --- | --- |
| `PORT` | `4173` | 監聽的埠 |
| `PSYCHOCULTURA_HOST` | `127.0.0.1` | 監聽位址；容器／平台用 `0.0.0.0`（Dockerfile 已設定） |
| `PSYCHOCULTURA_DATA_DIR` | `./data` | 資料庫、上傳圖片、備份所在的資料夾（上線時指到 volume） |
| `PSYCHOCULTURA_DB` | `<資料夾>/psychocultura.db` | 直接指定資料庫檔案 |
| `PSYCHOCULTURA_SETUP_TOKEN` | 空 | 建立第一個管理員所需的「安裝暗號」；上線時務必設定 |
| `PSYCHOCULTURA_RESET_TOKEN` | 空 | 緊急重設管理員密碼的暗號；設定後 `/zh/reset-password` 才存在，用完請移除 |
| `PSYCHOCULTURA_SECURE_COOKIE` | 空 | 設 `1`：登入 cookie 加上 Secure（HTTPS 時使用） |
| `PSYCHOCULTURA_TRUST_PROXY` | `0` | 前面有幾層代理（平台上通常是 `1`），用來辨識真實訪客位址 |

### 常用位置

| 想做的事 | 去哪 |
| --- | --- |
| 新增條目 | 頁首「新增條目」或 `/zh/editor/new` |
| 管理條目、分類、年表、首頁與頁尾文字 | `/zh/desk` |
| 匯出／匯入整份檔案 | `/zh/desk?tab=data` |

匯入可選「合併」（以 slug 更新）或「取代」；取代前會自動備份到 `data/backups/`。

### Markdown 語法

```md
## 小標題

**粗體**、*斜體*、[外部連結](https://example.com)

> 引文

[[some-entry-slug]]            站內連結
[[some-entry-slug|顯示文字]]    站內連結（自訂文字）
[[cite:1]]                     指向第 1 筆參考文獻
```

參考文獻在編輯器中以欄位填寫；內文的 `[[cite:1]]` 會變成上標連結。

### 資料與結構

- 資料庫：`data/psychocultura.db`（SQLite）；上傳圖片：`data/uploads/`；匯入前備份：`data/backups/`
- 初始範例內容：`server/seed/`，只在建立全新資料庫時使用

```text
server/
  index.js        HTTP 伺服器、API 路由、靜態檔與頁面
  db.js           SQLite 結構與首次啟動的範例內容
  repo.js         文章／分類／年表／設定的存取
  permissions.js  權限與角色定義
  auth.js         帳號、密碼（scrypt）、登入狀態
  policy.js       權限檢查與同源檢查
  paths.js        資料、上傳、備份的位置
  editorial.js    編輯服務（含權限檢查與稽核紀錄）
  audit.js        稽核紀錄
  transfer.js     匯出／匯入（含圖片與備份）
  markdown.js     Markdown、引用、站內連結、目錄
  seed/           範例內容
public/           前端（頁面、樣式、字型、封面圖）
test/             自動測試（pnpm test）
Dockerfile        上線用的容器設定
```

## 字型與來源

- Instrument Serif、Newsreader、Space Mono：SIL Open Font License，已隨附。
- Noto Serif TC 與芫荽（Iansui）的子集字型：開源授權，已隨附；子集以外的字會退回系統字型。
- 背景動畫 `public/assets/js/trip.js` 
- 範例條目為本專案原創。

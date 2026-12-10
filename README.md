# PSYCHOCULTURA 網站

雙語（繁中／English）精神活性文化檔案。Node.js + SQLite，單一管理員，Markdown 編輯。

## 在自己電腦跑

需要 **Node 24+** 與 pnpm。

```bash
pnpm install
pnpm start
```

打開 <http://localhost:4173>（英文版是 `/en`）。

第一次啟動會建立一個只含範例條目的新資料庫。接著：

1. 打開 `/zh/login`，建立管理員（沒有預設密碼，也沒有公開註冊）。
2. 到 **編輯桌 → 資料**，匯入 `../archive/psychocultura-archive.json`，選「取代」，就會得到你完整的文章。

## 設定（環境變數）

| 變數 | 預設 | 用途 |
| --- | --- | --- |
| `PORT` | `4173` | 監聽的埠 |
| `PSYCHOCULTURA_HOST` | `127.0.0.1` | 監聽位址；容器／平台用 `0.0.0.0`（Dockerfile 已設定） |
| `PSYCHOCULTURA_DATA_DIR` | `./data` | 資料庫、上傳圖片、備份所在的資料夾（上線時指到 volume） |
| `PSYCHOCULTURA_DB` | `<資料夾>/psychocultura.db` | 直接指定資料庫檔案 |
| `PSYCHOCULTURA_SETUP_TOKEN` | 空 | 建立第一個管理員所需的「安裝暗號」；上線時務必設定 |
| `PSYCHOCULTURA_SECURE_COOKIE` | 空 | 設 `1`：登入 cookie 加上 Secure（HTTPS 時使用） |
| `PSYCHOCULTURA_TRUST_PROXY` | `0` | 前面有幾層代理（平台上通常是 `1`），用來辨識真實訪客位址 |

## 常用位置

| 想做的事 | 去哪 |
| --- | --- |
| 新增條目 | 頁首「新增條目」或 `/zh/editor/new` |
| 管理條目、分類、年表、首頁與頁尾文字 | `/zh/desk` |
| 匯出／匯入整份檔案 | `/zh/desk?tab=data` |

匯出的 JSON 含文章、分類、年表、站內文字與內嵌圖片，不含帳號、密碼與登入紀錄。
匯入可選「合併」（以 slug 更新）或「取代」；取代前會自動備份到 `data/backups/`。

## Markdown 語法

```md
## 小標題

**粗體**、*斜體*、[外部連結](https://example.com)

> 引文

[[some-entry-slug]]            站內連結
[[some-entry-slug|顯示文字]]    站內連結（自訂文字）
[[cite:1]]                     指向第 1 筆參考文獻
```

參考文獻在編輯器中以欄位填寫；內文的 `[[cite:1]]` 會變成上標連結。

## 資料

- 資料庫：`data/psychocultura.db`（SQLite）
- 上傳的圖片：`data/uploads/`
- 匯入前的自動備份：`data/backups/`
- 初始範例內容：`server/seed/`，只在建立全新資料庫時使用

## 程式結構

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
- 背景動畫 `public/assets/js/trip.js` 取自 **Quit Days / 戒斷打卡**，未修改。
- 範例條目為本專案原創。

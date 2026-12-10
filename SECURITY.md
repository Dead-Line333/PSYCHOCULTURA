# 安全說明

PSYCHOCULTURA 是單一管理員的小型 wiki。預設只監聽 `127.0.0.1`，只有本機連得到。

## 公開與私有的界線

- 公開的列表、搜尋、直接讀文章、相關條目、站內連結 `[[…]]`、統計與分類數量，一律只含 **published**。
- 草稿與封存條目需要登入並擁有 `article.read` 權限。
- 後台 API、預覽、上傳、匯入匯出都需要明確的權限。

## 上線時的保護

- `PSYCHOCULTURA_SETUP_TOKEN`：設定後，建立第一個管理員必須輸入這串「安裝暗號」。
  新網站上線時尚無管理員，沒有它，第一個連進來的陌生人就能成為管理員。
  暗號輸錯會和登入失敗一起計次，不能暴力猜測。
- `PSYCHOCULTURA_SECURE_COOKIE=1`：使用 HTTPS 時請開啟，登入 cookie 會加上 `Secure`。
- `PSYCHOCULTURA_TRUST_PROXY=1`：網站在平台或反向代理後面時請開啟。否則所有訪客在伺服器眼中是同一個位址，
  任何人亂試密碼都會把管理員一起鎖在門外。只在前面確實有代理時才設定。
- 登入嘗試依位址限流：15 分鐘內失敗 8 次會暫時封鎖。

## 匯入與上傳

- 匯入檔拒絕 SVG（同源的 SVG 可以執行 script）；`/uploads/` 只提供 PNG、JPEG、WebP、GIF。
- 「取代」匯入會先把目前內容完整匯出到 `data/backups/`（保留最近 10 份）；備份失敗就中止匯入。

## 標頭

伺服器送出 `Content-Security-Policy`、`X-Content-Type-Options: nosniff`、
`Referrer-Policy` 與 `X-Frame-Options`。CSP 不允許 inline script。HSTS 由平台或反向代理負責。

## 測試

```bash
pnpm test
```

測試會用暫時的資料庫啟動一台臨時伺服器，涵蓋：公開讀取只含已發布內容、草稿直接讀取、站內連結不洩漏、
統計、SVG 拒絕、取代匯入前備份、CSP、安裝暗號、代理後的登入限流。

發現問題請不要在公開 issue 貼出任何帳號密碼；請附上版本、路徑與可重現的最小步驟。

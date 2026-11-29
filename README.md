# 美樂家圖片紅字標記工具 V1.0

手機優先的純 HTML／CSS／JavaScript 工具。選取一張或多張截圖 → 本機辨識姓名與本月點數 → 人工確認／修正 → 加上大紅字 → 逐張儲存／分享。

這是新專案。原自動擷取專案停止開發，既有程式、Checkpoint、測試與 Git Commit 保留；本工具不讀美樂家網站、不用 iframe、也不需要 Mac 持續開機。

## 隱私與執行方式

圖片與 OCR 結果只在目前瀏覽器分頁記憶體。沒有帳號、伺服器 OCR、分析追蹤、上傳、持久化資料庫或後端 API。OCR 使用固定版本的 Tesseract.js 7.0.0、繁體中文 chi_tra 與 eng 模型；引擎、WASM、模型都隨網站提供，不從外部 CDN 載入。GitHub 僅接收程式與模型下載請求，不接收圖片或辨識內容。

所有圖片都必須人工核對後才製作；不辨識購買日期。不明確姓名或沒有明確「本月／當月」標籤的點數會留白，不猜測。可展開「OCR 原始文字」核對。OCR 失敗也可直接手動填寫。

成品是 PNG，保留整張圖。紅字會選擇中間較少 OCR 文字的位置，但仍請預覽避免遮住重要內容。一般圖片保留原尺寸；超大長圖為相容手機 Canvas 限制而等比例縮小，畫面會明示，不裁切。儲存檔名不含姓名。

## 本機開發

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run prepare:assets
npm test
npm run check
npm run dev
```

開啟 http://127.0.0.1:4178 。Node 只用於開發預覽及套件準備；正式網站是 GitHub Pages 靜態檔。不可用 file:// 直接開 HTML，因為瀏覽器 Worker／WASM 需要正常網站來源。

## 部署

程式儲存庫：[Dylan5465/melaleuca-image-marker](https://github.com/Dylan5465/melaleuca-image-marker)。GitHub Free 的 Pages 使用公開程式庫；其中只放工具與模型，不放任何使用者圖片。

部署使用 `.github/workflows/pages.yml`，推送到 `codex/v1-image-marker` 或 `main` 後自動執行測試、資源完整性核對，僅封裝 index.html、style.css、src、vendor，發布至 Pages。README、private/、測試資料、node_modules 與其他專案不在網站封裝內。

自行部署時：建立免費公開儲存庫、推送本專案，在 Settings → Pages 選 GitHub Actions，執行 Publish image marker 工作流程。靜態資源已包含，不需要 API key、環境變數或付費服務；套件有更新才需重新 npm ci 與 prepare:assets，再提交 vendor。

預定網址為 https://dylan5465.github.io/melaleuca-image-marker/ ，正式發布結果以 TEST_STATUS.md 的成功驗證紀錄為準。

## iPhone 使用

1. 用 Safari 開啟正式 HTTPS 網址，點「選擇圖片」，可一次選多張。
2. 等待逐張本機辨識。第一次會下載本站 OCR 引擎與模型，請保持分頁開啟；圖片不會上傳。可先修改姓名／點數，OCR 不覆寫您已編輯的欄位。
3. 確認每張圖的姓名與本月點數，點「確認並製作圖片」。辨識留白時請手動補上；不把其他月份或單筆訂單點數當作本月點數。
4. 預覽完整成品，確認紅字位置。可「儲存圖片」；若 Safari 開啟圖片，長按或從系統分享選單選「儲存影像」。下載一般會放到「檔案」App 的下載項目。
5. 點「分享圖片」，在 iOS 系統選單選 LINE，再自行選擇對話。傳送的是 PNG 圖片檔；若不支援，先儲存再由相簿分享。程式不代您發送訊息。

重新整理會清除分頁裡的圖片與結果，請先儲存成品。一般 PNG/JPG/WebP 依瀏覽器支援處理；HEIC 是否能解碼依 Safari／系統而定，無法開啟時改存 PNG/JPG，程式不會假裝成功。

## 開發回歸

`npm test` 與 `npm run check` 不需要真實顧客圖片。瀏覽器完整流程可在預覽啟動後執行 `node tests/browser.mjs`，需要開發機安裝 playwright-core（或以 PLAYWRIGHT_MODULE 指定既有 index.mjs）及 Chrome（可用 CHROMIUM_PATH 指定）。測試會產生明確虛構圖片，放在 ignored private/，實際執行 OCR、合成與下載，並以分享替身檢查 File 與使用者手勢；不算 iPhone／LINE 實機驗收。

## 驗收

Phase A：多圖選擇、本機 OCR、顯示與手動修正。

Phase B：保留全圖比例與內容，將姓名與本月點數以大紅粗字置中合成，預覽及儲存。

Phase C：Web Share API 圖片檔分享、下載替代及 GitHub Pages 發布。實際 iPhone Safari／LINE 分享仍須實機驗收，不能以桌面模擬分享成功替代。

不提供 ZIP、PDF、Excel、會員管理或統計；不主動送出 LINE 訊息。

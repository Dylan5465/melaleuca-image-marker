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

部署目標是免費 GitHub Pages。只有 index.html、style.css、src、vendor 為公開網站檔案。使用者截圖、成品與測試私人檔都不提交 Git。正式網址與部署結果將記錄在 TEST_STATUS.md。

## 驗收

Phase A：多圖選擇、本機 OCR、顯示與手動修正。

Phase B：保留全圖比例與內容，將姓名與本月點數以大紅粗字置中合成，預覽及儲存。

Phase C：Web Share API 圖片檔分享、下載替代及 GitHub Pages 發布。實際 iPhone Safari／LINE 分享仍須實機驗收，不能以桌面模擬分享成功替代。

不提供 ZIP、PDF、Excel、會員管理或統計；不主動送出 LINE 訊息。

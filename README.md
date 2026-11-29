# 美樂家圖片紅字標記工具 V1.0

手機優先的純 HTML／CSS／JavaScript 工具。目前版本 **V1.0.1**。一次選取多張截圖 → 逐張本機 OCR → 清楚且唯一的姓名／點數自動產圖 → 逐張儲存／分享。只有不明確的欄位需要人工確認。

這是新專案。原自動擷取專案停止開發，既有程式、Checkpoint、測試與 Git Commit 保留；本工具不讀美樂家網站、不用 iframe、也不需要 Mac 持續開機。

## 隱私與執行方式

圖片與 OCR 結果只在目前瀏覽器分頁記憶體。沒有帳號、伺服器 OCR、分析追蹤、上傳、持久化資料庫或後端 API。OCR 使用固定版本的 Tesseract.js 7.0.0、繁體中文 chi_tra 模型（可辨識數字；eng 資源保留但本版不載入）；引擎、WASM、模型都隨網站提供，不從外部 CDN 載入。GitHub 僅接收程式與模型下載請求，不接收圖片或辨識內容。

依使用者確認的「單一會員資料頁、姓名在上方、標題為姓名／點數」版型，支援姓名／點數同列、分行及相鄰欄位；也支援明確的本月／當月點數標籤。候選唯一且欄位信心足夠時自動產圖。信心不足時會自動放大重讀一次；不同尺寸讀出衝突內容時仍須確認。點數只寫「點數」時，須有唯一姓名、唯一點數且沒有上月／累計／訂單等競爭標記，才按此版型視為本月點數；使用者仍須確認原截圖的月份。多位會員、多個數值或低信心不自動產圖，不猜測。不辨識購買日期。可展開「OCR 原始文字」核對；OCR 失敗時仍可手動補正並按「確認並製作全部」。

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

正式網址：[美樂家圖片紅字標記工具 V1.0.1](https://dylan5465.github.io/melaleuca-image-marker/?v=1.0.1)。已於 2026-11-30 確認 Pages 部署成功、HTTPS 200，並在正式網址實際執行雙圖自動 OCR／合成及 PNG 下載。請確認頁面顯示 V1.0.1；此網址含版本參數，可避免繼續開到舊入口。

## iPhone 使用

1. 用 Safari 開啟正式 HTTPS 網址，點「選擇圖片」，可一次選多張。
2. 系統自動處理整批，不需要逐張點辨識或製作。第一次會下載本站 OCR 引擎與模型，請保持分頁開啟；圖片不會上傳。辨識清楚的圖片會直接顯示成品。
3. 只有不明確的圖片需要補正欄位，再按「確認並製作全部」一次處理。也可個別重製；製作不會等待其他圖片的 OCR，已確認欄位不會被稍後的辨識覆寫。請核對成品及截圖月份。
4. 預覽完整成品，確認紅字位置。可「儲存圖片」；若 Safari 開啟圖片，長按或從系統分享選單選「儲存影像」。下載一般會放到「檔案」App 的下載項目。
5. 點「分享圖片」，在 iOS 系統選單選 LINE，再自行選擇對話。傳送的是 PNG 圖片檔；若不支援，先儲存再由相簿分享。程式不代您發送訊息。

重新整理會清除分頁裡的圖片與結果，請先儲存成品。一般 PNG/JPG/WebP 依瀏覽器支援處理；HEIC 是否能解碼依 Safari／系統而定，無法開啟時改存 PNG/JPG，程式不會假裝成功。

## 開發回歸

`npm test` 與 `npm run check` 不需要真實顧客圖片。瀏覽器完整流程可在預覽啟動後執行 `node tests/browser.mjs`，需要開發機安裝 playwright-core（或以 PLAYWRIGHT_MODULE 指定既有 index.mjs）及 Chrome（可用 CHROMIUM_PATH 指定）。測試會產生明確虛構圖片，放在 ignored private/，實際執行 OCR、合成與下載，並以分享替身檢查 File 與使用者手勢；不算 iPhone／LINE 實機驗收。

可設定 TEST_ORIGIN 為正式網址，或 BROWSER_ENGINE=webkit 測試另一引擎（需已安裝 Playwright WebKit）。V1.0.1 的 Chrome 與 WebKit 回歸要求一次選兩張後，姓名、點數正確且不輸入、不按逐張製作就產生兩張 PNG；另以 `node tests/priority.mjs` 阻擋模型下載，驗證人工確認後的批次製作不會卡住。所有輸入均為虛構，不能代替使用者真實截圖的 OCR 準確度驗收。**不保證每張截圖都能自動讀對姓名／點數，分享前請核對。** WebKit 測試不是 iPhone 實機；LINE 是否送達須在對話中確認。

## 驗收

Phase A：多圖選擇、本機 OCR、顯示與手動修正。

Phase B：保留全圖比例與內容，將姓名與本月點數以大紅粗字置中合成，預覽及儲存。

Phase C：Web Share API 圖片檔分享、下載替代及 GitHub Pages 發布。實際 iPhone Safari／LINE 分享仍須實機驗收，不能以桌面模擬分享成功替代。

不提供 ZIP、PDF、Excel、會員管理或統計；不主動送出 LINE 訊息。

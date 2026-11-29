# Phase C — 2026-11-30

已實作 Web Share API 圖片檔分享：合成時預先建立 PNG File，點擊時同步呼叫 navigator.share({files})，不分享網址、不自動選對話、不自動發訊息。

先檢查 HTTPS／安全來源與 canShare；缺少支援時保留下載。取消顯示已取消，不算成功；API 完成只表示交給系統，LINE 對話是否收到仍須使用者核對。

本機測試：

- Node 9/9 PASS、語法與 vendor SHA-256 完整性 PASS。
- 真實 OCR 與兩張虛構圖片依序處理 PASS，第二張 0 點正確。
- 兩張各自獨立產圖、Blob URL 不同、修改第一張不影響第二張 PASS。
- PNG 檔案下載、尺寸、鮮紅像素、原圖四角、重新製作 PASS。
- 分享使用測試替身驗證 PNG File、只有 files 欄位、點擊當下仍有 user activation；取消與不支援時成品／下載保留 PASS。
- 模型／引擎／圖片處理只用同來源 GET；沒有外部圖片傳送。詳見 browser-regression.txt。

GitHub Pages 已發布：https://dylan5465.github.io/melaleuca-image-marker/ 。Actions run 46286548352（Commit 944b93d）成功，HTTPS 200 已核對。正式網址再次實際執行相同 OCR／合成／下載回歸 PASS，見 production-regression.txt。

另外執行 WebKit 26.4：可實際 OCR、讀到本月點數及第二張姓名；第一張虛構姓名辨識不穩，介面留白，測試人工修正後產圖／下載／分享替身流程 PASS。這是人工修正路徑通過，**不是兩張姓名全數自動辨識通過**。原始觀察見 webkit-regression.txt；有固定舊模型參數警告及一則樣式 CSP 拒絕，未放寬 CSP。

此階段建立時 iPhone 實機尚未測。後續使用者已回報可選圖、輸入姓名／點數後可製作，但自動辨識不足。最新狀態與 V1.0.1 修正見 TEST_STATUS.md 與 v1.0.1-automatic.md；相簿儲存與 LINE 收圖仍未確認。桌面測試與分享替身不能作為實機通過。

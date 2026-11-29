# V1.0／V1.0.1 測試紀錄

新專案，與已停止的美樂家自動擷取專案分開管理。日期：2026-11-30。

## iPhone 使用者回報

- 已能選圖、顯示姓名／點數欄位，手動輸入後可製作圖片。
- 原版自動辨識未符合需求：需要自行輸入，且不希望逐張按製作。**自動流程 FAIL／整體 PARTIAL，未當作完整驗收。**
- 使用者確認版型：單一會員資料頁，姓名在上方，標題為「姓名」「點數」。未要求傳送截圖或個資。
- iPhone 相簿儲存、LINE 實際收圖仍未確認；不得以桌面分享替身代替。

## V1.0.1 修正及測試

- 選多張後自動逐張 OCR，明確且唯一的姓名／點數直接產生成品；不需逐張輸入／按製作。
- 支援上述單一會員版型的「點數」，保留其他月份、累計、訂單及多人衝突檢查。
- 欄位分數依實際 OCR 值的字詞計算，避免標點或標題分數影響；不足時放大重讀，兩次結果衝突不自動產圖。沒有降低信心門檻。
- 「確認並製作全部」可處理已補正圖片；製作不再等待整批 OCR。取消／延後 OCR 不覆寫已確認欄位。
- Node **14/14 PASS**、語法與 vendor SHA-256 完整性 PASS。見 checkpoints/unit-results.txt。
- Chrome／WebKit 均實際執行本機 Tesseract：一次選兩張、兩張姓名與點數正確、無輸入且未按任何製作按鈕即有兩張 PNG，包含「點數」標題與 0 點。另驗證 PNG 原尺寸／完整角落／紅字、下載、編輯失效重製、圖片 File 分享替身與取消／不支援的下載替代。見 checkpoints/automatic-regression.txt、automatic-webkit-regression.txt。
- OCR 模型下載被刻意阻擋時，已填欄位的兩張圖片仍可用一次批次製作立即產圖，舊 OCR 不覆寫結果。見 checkpoints/priority-regression.txt、priority-webkit-regression.txt。
- 網路監控只允許同來源 GET／HEAD，未發出圖片或 OCR 上傳。測試圖片皆為虛構，位於 ignored private/，未上傳 GitHub。
- WebKit 保留舊模型參數警告與一則樣式 CSP 拒絕紀錄，未放寬 CSP；測試完成。這些桌面引擎測試**不是 iPhone 真實截圖辨識驗收**。
- V1.0.1 已正式發布（Commit e991406；Actions 46289270771 重跑成功）。HTTPS 200／頁面 V1.0.1 核對、正式網址雙圖自動產圖／PNG 下載回歸 PASS，見 checkpoints/automatic-production-regression.txt；發布細節見 checkpoints/v1.0.1-automatic.md。
- V1.0.1 iPhone 真實截圖自動流程及 LINE 收圖：**PENDING**。

## 原 V1.0 紀錄

- Phase A／B：本機 OCR、人工確認、完整 PNG 合成及下載 PASS，見 checkpoints/phase-a.md、phase-b.md。
- Phase C：分享 File／使用者手勢／取消／下載替代 PASS；Pages 已發布，見 checkpoints/phase-c.md。
- 首次部署 Actions：https://github.com/Dylan5465/melaleuca-image-marker/actions/runs/46286548352 ，來源 Commit 944b93d；HTTPS 200，正式網址實際 OCR／合成／下載回歸 PASS。見 checkpoints/production-regression.txt。
- 原 WebKit 第一張虛構姓名未正確辨識，僅人工修正路徑通過。保留 checkpoints/webkit-regression.txt，不冒充原版自動辨識已通過。

正式網址：https://dylan5465.github.io/melaleuca-image-marker/

禁止把使用者圖片、OCR 原文、姓名或點數存入 Git、測試 fixture、日誌或第三方服務。

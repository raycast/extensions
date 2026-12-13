# Raycast Store 上架指南（一步一步）

先講明取捨：Raycast Store 插件**免費、MIT 開源**，程式碼會公開在 `raycast/extensions` monorepo，不能付費鎖；賺錢靠 README 和插件裡的 Gumroad 商店連結導流。Raycast 是 **macOS only**，你在 Windows 無法本機測試，審核和 CI 會在 Raycast 那邊跑。

## 第一步：註冊 Raycast 帳號，拿到 username（最重要）

1. 到 https://www.raycast.com 註冊帳號（可用 GitHub 登入）。
2. 設定你的 **Raycast username**（例如 `danielverse`）。
3. 把 username 告訴 Muse，改掉 `package.json` 裡的 `author` 欄位。現在填的是佔位 `danielverse`，lint 驗證該帳號不存在，**不改無法通過審核**。

## 第二步：發布（二選一）

### 方法 A：npm run publish（推薦，要 Mac 或能跑 Node 的環境）

1. 解壓 source zip，進資料夾執行 `npm install`。
2. 執行 `npm run publish`，依指示登入 Raycast + GitHub。
3. 它會自動 fork `raycast/extensions`、把本資料夾放進 `extensions/creator-template-packs/`、開 PR。
4. PR 開好後把連結給 Muse 檢查，確認沒問題再把 PR 從 draft 轉 ready for review。

### 方法 B：手動 PR（Windows 也能做）

1. Fork https://github.com/raycast/extensions
2. 在 fork 裡新增資料夾 `extensions/creator-template-packs/`，把本包所有檔案放進去（不要放 `node_modules/`，但要放 `package-lock.json`）。
3. Commit 後開 PR，標題類似 `Add Creator Template Packs extension`。
4. 等 CI 和 Raycast 團隊人工審核，依 review 意見修改。

## 注意

- `metadata/` 裡 4 張 2000×1250 圖是宣傳風格圖，不是真實 Raycast 截圖；審核若要求真截圖，需要在 Mac 上用 Raycast Window Capture 重拍。
- CHANGELOG 的 `{PR_MERGE_DATE}` 是官方佔位格式，合併時自動替換，不要改成固定日期。
- 審核通過合併後插件才會出現在 Raycast Store；送出 PR 不等於已上架。

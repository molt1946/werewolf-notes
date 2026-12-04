# 狼人殺筆記

手機直式的狼人殺（10 / 12 人局）筆記頁。純靜態網頁，零外部依賴、零 build step，資料只存在瀏覽器的 localStorage。

## 本機測試

- 直接開 `index.html`，或在專案根目錄執行 `python -m http.server 8000` 後開 `http://localhost:8000/`。
- 開 `tests.html` 可跑 unit tests，應顯示 `14 passed, 0 failed`。

## 部署到 GitHub Pages

1. 在 GitHub 建立新的 repository，把本專案 push 上去（branch 用 `main`）：
   ```
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```
2. 到 repository 的 Settings → Pages。
3. Source 選 Deploy from a branch，Branch 選 `main`，資料夾選 `/ (root)`，按 Save。
4. 等一兩分鐘，網址格式是 `https://<user>.github.io/<repo>/`。

## 注意

- 資料存在各裝置各瀏覽器自己的 localStorage（key 為 `werewolf-notes-v1`），換裝置或清除網站資料就會消失。

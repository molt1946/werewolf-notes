# 狼人殺筆記網頁 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 手機用的狼人殺筆記靜態網頁，資料存 localStorage，部署在 GitHub Pages。

**Architecture:** 無 build 的靜態網站。`store.js` 放純資料邏輯（建立、修改、讀寫 localStorage），不碰 DOM，可在 `tests.html` 測試；`app.js` 負責 hash routing、render 與事件處理。用 classic `<script>`（不是 ES module），所以 `file://` 也能直接打開。

**Tech Stack:** HTML / CSS / vanilla JS (ES2017)。測試用自製的瀏覽器 assert harness（`tests.html`），因為這台機器沒有 Node。本機預覽用 `python -m http.server`。

**Spec:** `docs/superpowers/specs/2026-12-03-werewolf-notes-design.md`

## Global Constraints

- 零外部依賴、零 build step；GitHub Pages 直接從 repo 根目錄提供服務。
- 程式註解與 console 字串一律英文；UI 文字一律繁體中文。
- localStorage key：`werewolf-notes-v1`；資料壞掉時的備份 key：`werewolf-notes-v1-corrupt-<timestamp>`。
- 所有下拉選單的預設值都是 `-`，畫面上顯示為 `–`。
- 字級 ≥ 16px；以 360–430px 寬的直式畫面為主。
- **不做任何自動整理或推理**：不算票、不依出局狀態自動填欄位、不標記可疑者。
- 標記顏色（只有被選中的那顆按鈕變色）：好/神/民 = 藍、壞/狼 = 紅、三 = 綠。

## Review Focus

1. **玩到一半重新整理**：頁籤、所有欄位、還沒存的 textarea 內容（pagehide 時補存）都要還原 → Task 4 Step 6 與 Task 5 Step 4 的手動檢查。
2. **localStorage 資料壞掉**：先備份原始字串，以空資料啟動，不能把壞資料丟掉 → Task 1 的 `test_load_corrupt_backs_up`。
3. **退水後投票選項改變**：之前已投給退水者的票要原樣保留並顯示 → Task 2 的 `test_sheriff_vote_options_keep_current`。
4. **檢視模式漏鎖某個控制項**（例如 PK 投票、新增的天數、標題）→ Task 5 Step 3 用 DOM 檢查「沒有任何可用的控制項」。
5. **10 人局出現 11、12 號**（號碼列、所有下拉選單）→ Task 2 的 `test_vote_options_size10`，加上 Task 6 的手動走查。

---

## File Structure

```
werewolf-notes/
  index.html     # shell: header + #app container, loads style.css, store.js, app.js
  style.css      # mobile-first styles
  store.js       # window.WN: pure data model + persistence (no DOM)
  app.js         # router, renderers, event wiring, autosave
  tests.html     # loads store.js + tests.js, prints PASS/FAIL list
  tests.js       # assertions for store.js
  README.md      # how to deploy to GitHub Pages
```

---

### Task 1: Scaffold, test harness, data model and persistence

**Files:**
- Create: `index.html`, `store.js`, `tests.html`, `tests.js`, `.gitignore`（空的也可以）
- 在 `werewolf-notes/` 執行 `git init`（spec 已經在這個資料夾裡）

**Interfaces:**
- Produces（全部掛在 `window.WN` 底下）:
  - `WN.STORAGE_KEY = "werewolf-notes-v1"`
  - `WN.createGame(size: 10|12, hasSheriff: boolean, now: number) -> Game`，資料形狀完全照 spec §6；`id = "g_" + now`，`title = "無標題"`，`tab = "edit"`，`days = [WN.newDay(size)]`，`players` 的 1..size 每位都是 `{mark:null, note:""}`；當 `hasSheriff` 為 false 時 `sheriff = null`。
  - `WN.newDay(size) -> Day`：`night:null, deaths:[], speakFrom:"-", dir:null, votes:{1..size:"-"}, pkVotes:null, out:"-", badge:"-", note:""`
  - `WN.newVotes(size) -> {[n:string]: "-"}`
  - `WN.load(storage) -> {games: Game[]}`，`WN.save(storage, data) -> void`。`storage` 是任何具備 `getItem/setItem/removeItem` 的物件（測試時用假的 storage）。

- [ ] **Step 1: 建立 harness 與第一批失敗的測試**

`tests.js` 定義 `test(name, fn)` 和 `assertEq(actual, expected)`（用 JSON.stringify 比較），把結果以 `PASS name` / `FAIL name: detail` 逐行寫進 `<pre id="out">`，最後印出 `N passed, M failed`。另外寫一個 `fakeStorage()` 回傳以 Map 為底的物件。

```js
test("test_create_game_12_sheriff", () => {
  const g = WN.createGame(12, true, 1000);
  assertEq(g.id, "g_1000"); assertEq(g.title, "無標題"); assertEq(g.tab, "edit");
  assertEq(Object.keys(g.players).length, 12);
  assertEq(g.days.length, 1);
  assertEq(g.days[0].votes["12"], "-");
  assertEq(g.sheriff.chief, "-"); assertEq(g.sheriff.pkVotes, null);
  assertEq(g.sheriff.status, {});
});
test("test_create_game_10_normal_has_no_sheriff", () => {
  const g = WN.createGame(10, false, 1);
  assertEq(g.sheriff, null);
  assertEq(Object.keys(g.days[0].votes), ["1","2","3","4","5","6","7","8","9","10"]);
});
test("test_save_load_roundtrip", () => {
  const s = fakeStorage(); const data = { games: [WN.createGame(10, true, 5)] };
  WN.save(s, data); assertEq(WN.load(s), data);
});
test("test_load_empty_returns_no_games", () => assertEq(WN.load(fakeStorage()), { games: [] }));
test("test_load_corrupt_backs_up", () => {
  // Why: the first save after a corrupt load must not destroy the only copy.
  const s = fakeStorage(); s.setItem(WN.STORAGE_KEY, "{broken");
  assertEq(WN.load(s), { games: [] });
  const backupKey = [...s.keys()].find(k => k.startsWith("werewolf-notes-v1-corrupt-"));
  assertEq(s.getItem(backupKey), "{broken");
});
```

- [ ] **Step 2: 在瀏覽器打開 `tests.html`，確認全部 FAIL**（`WN is not defined`）

- [ ] **Step 3: 在 `store.js` 實作上述 Interfaces**，用 IIFE 掛到 `window.WN`。`load` 解析失敗時 `console.error("Corrupt data, backed up to", key)`。`index.html` 只放 `<div id="app">` 與 script 標籤（`<meta name="viewport" content="width=device-width, initial-scale=1">`、`lang="zh-Hant"`、`<title>狼人殺筆記</title>`）。

- [ ] **Step 4: 重新整理 `tests.html`，預期 `5 passed, 0 failed`**

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: data model, persistence and test harness"`

---

### Task 2: Pure mutation and option helpers

**Files:** Modify `store.js`, `tests.js`

**Interfaces:**
- Consumes: Task 1 的 `Game`、`Day`
- Produces:
  - `WN.cycleRun(sheriff, n) -> void`：`status[n]` 依序 undefined → `"run"` → `"withdraw"` → undefined（刪除這個 key）。
  - `WN.voteOptions(size) -> [value, label][]`：`["-","–"],["abstain","棄"],["selfdestruct","自爆"]`，接著 1..size 的 `[String(n), n+"號"]`。
  - `WN.sheriffVoteOptions(sheriff, current) -> [value,label][]`：`-`、`棄`，加上 status 為 `"run"` 的號碼（由小到大）；若 `current` 是號碼但不在清單裡，把它附加在最後（保留舊值）。
  - `WN.numberOptions(size) -> [value,label][]`：`-` 加上 1..size（用於發言起點、警長、出局）。
  - `WN.badgeOptions(size)`：`-`、`["tear","撕毀"]`，加上 1..size。
  - `WN.toggleDeath(day, n)`：在 `deaths` 中加入或移除 n，並保持由小到大排序。
  - `WN.toggleMark(player, mark)`：mark 相同就設回 null，否則設成該 mark。
  - `WN.addDay(game)`、`WN.removeLastDay(game)`（只有 `days.length > 1` 時才移除）。
  - `WN.addPk(block, size)`：當 `pkVotes` 為 null 時設成 `newVotes(size)`；`WN.removePk(block)`：設回 null。
  - `WN.MARKS = [["good","好","blue"],["god","神","blue"],["villager","民","blue"],["bad","壞","red"],["wolf","狼","red"],["third","三","green"]]`

- [ ] **Step 1: 寫失敗的測試**

```js
test("test_cycle_run", () => {
  const sh = WN.createGame(12, true, 1).sheriff;
  WN.cycleRun(sh, 3); assertEq(sh.status["3"], "run");
  WN.cycleRun(sh, 3); assertEq(sh.status["3"], "withdraw");
  WN.cycleRun(sh, 3); assertEq("3" in sh.status, false);
});
test("test_vote_options_size10", () => {
  const vals = WN.voteOptions(10).map(o => o[0]);
  assertEq(vals.slice(0, 3), ["-", "abstain", "selfdestruct"]);
  assertEq(vals.includes("11"), false); assertEq(vals.length, 13);
});
test("test_sheriff_vote_options_only_running", () => {
  const sh = WN.createGame(12, true, 1).sheriff;
  sh.status = { "5": "run", "2": "run", "7": "withdraw" };
  assertEq(WN.sheriffVoteOptions(sh, "-").map(o => o[0]), ["-", "abstain", "2", "5"]);
});
test("test_sheriff_vote_options_keep_current", () => {
  // Why: withdrawing must never silently erase a vote the user already recorded.
  const sh = WN.createGame(12, true, 1).sheriff; sh.status = { "2": "run", "7": "withdraw" };
  assertEq(WN.sheriffVoteOptions(sh, "7").map(o => o[0]), ["-", "abstain", "2", "7"]);
});
test("test_badge_options", () => assertEq(WN.badgeOptions(10).slice(0, 2).map(o => o[0]), ["-", "tear"]));
test("test_toggle_death_multi_sorted", () => {
  const d = WN.newDay(12); WN.toggleDeath(d, 10); WN.toggleDeath(d, 7);
  assertEq(d.deaths, [7, 10]); WN.toggleDeath(d, 10); assertEq(d.deaths, [7]);
});
test("test_toggle_mark", () => {
  const p = { mark: null, note: "" };
  WN.toggleMark(p, "wolf"); assertEq(p.mark, "wolf");
  WN.toggleMark(p, "third"); assertEq(p.mark, "third");
  WN.toggleMark(p, "third"); assertEq(p.mark, null);
});
test("test_days_add_remove_keeps_first", () => {
  const g = WN.createGame(10, false, 1);
  WN.addDay(g); assertEq(g.days.length, 2);
  WN.removeLastDay(g); WN.removeLastDay(g); assertEq(g.days.length, 1);
});
test("test_pk_add_remove", () => {
  const d = WN.newDay(10); WN.addPk(d, 10); assertEq(d.pkVotes["10"], "-");
  d.pkVotes["1"] = "4"; WN.addPk(d, 10); assertEq(d.pkVotes["1"], "4"); // second add is a no-op
  WN.removePk(d); assertEq(d.pkVotes, null);
});
```

- [ ] **Step 2: 打開 `tests.html`，確認新測試 FAIL**
- [ ] **Step 3: 在 `store.js` 實作上述 Interfaces**
- [ ] **Step 4: 預期 `14 passed, 0 failed`**
- [ ] **Step 5: Commit** — `feat: mutation and option helpers`

---

### Task 3: Router and home page

**Files:** Create `app.js`；Modify `index.html`

**Interfaces:**
- Consumes: `WN.load`、`WN.save`、`WN.createGame`
- Produces（`app.js` 內部，用 IIFE 包起來，Task 4/5 會擴充）:
  - `state = { data }`，啟動時載入一次。
  - `persist()`：`WN.save(localStorage, state.data)`。
  - `route()`：在 `hashchange` 與啟動時執行；`#/game/<id>` 且 id 存在就呼叫 `renderGame(game)`，其他情況一律 `location.hash = "#/"` 並呼叫 `renderHome()`。
  - `renderHome()`、`renderGame(game)`（這個 task 先放 stub，只顯示標題與 `← 返回`）。
  - `h(tag, attrs, ...children) -> Element`：小型 DOM helper，之後所有 render 都用它。`attrs` 裡 `on*` 開頭的是事件、`class` 是 className，其他都當 attribute；children 可以是字串、Element 或 null。

首頁內容與行為照 spec §5.1：
- 四個開局按鈕排成 2×2，順序是 `10人一般局`、`10人上警局`、`12人一般局`、`12人上警局`。按下時 `createGame(size, hasSheriff, Date.now())`，`unshift` 進 `games`，執行 `persist()`，然後跳到 `#/game/<id>`。
- 歷史紀錄每一列：第一行 `MM/DD HH:mm  標題`，第二行格局標籤（`12人上警局`），右側一個 🗑 按鈕（要 `stopPropagation`，確認文字 `刪除這筆紀錄？`）。
- `清空全部`：確認文字 `確定清空所有紀錄？此動作無法復原。`，然後 `localStorage.removeItem(WN.STORAGE_KEY)`，並把 `state.data` 重設為 `{games:[]}`。
- 沒有任何紀錄時顯示 `尚無紀錄`。
- 格局標籤 helper：`formatLabel(game) -> "12人上警局"`（`hasSheriff` 為 false 時是 `一般局`）。

- [ ] **Step 1: 實作。** `python -m http.server 8000`（在 `werewolf-notes/` 執行），然後打開 `http://localhost:8000/`。
- [ ] **Step 2: 手動檢查**，每一項都要確認：
  - 按 `12人上警局` → 網址變成 `#/game/g_…`；按手機/瀏覽器返回 → 回到首頁，列表出現 `無標題 / 12人上警局`。
  - 再開一局 → 新的那筆排在最上面。
  - 🗑 → 取消時不會刪；確定時只刪那一筆。
  - 重新整理 → 列表還在。
  - 清空全部 → 確定後顯示 `尚無紀錄`；重新整理後依然是空的。
  - 手動把網址改成 `#/game/nope` → 被導回首頁。
- [ ] **Step 3: `tests.html` 依然 `14 passed`**
- [ ] **Step 4: Commit** — `feat: router and home page`

---

### Task 4: Game page in edit mode with autosave

**Files:** Modify `app.js`

**Interfaces:**
- Consumes: Task 2 的所有 helper、Task 3 的 `h`、`persist`
- Produces:
  - `renderGame(game)`：重新建立整個 `#app`。sticky header 包含：`←`（回到 `#/`）、標題（編輯模式下點 ✎ 會變成 inline `<input>`，Enter 或 blur 時儲存，trim 後是空字串就存成 `無標題`）、格局標籤、兩個頁籤按鈕。
  - `commit(game)`：執行 `persist()` 然後 `renderGame(game)`。所有按鈕、select、radio 的 handler 都是「修改資料 → `commit`」。
  - `bindNote(el, obj, key)`：在 `input` 事件時立即更新 `obj[key]`，並以 500ms debounce 呼叫 `persist()`（**不要** re-render，以免打字時失去 focus）。
  - `flush()`：如果有 pending 的 debounce 就清掉它並立即 `persist()`；綁在 `pagehide`、`visibilitychange`（`document.visibilityState === "hidden"` 時）、還有離開遊戲頁的路由切換上。
  - re-render 之後要保留捲動位置（render 前記下 `scrollY`，render 後還原）。

各區塊的內容照 spec §5.2 表格（Ⓐ–Ⓚ）以及 §8：
- 上警區塊（只有 `hasSheriff` 時才有）：號碼 chip（class `chip`，再依狀態加上 `run` 或 `withdraw`，用 `WN.cycleRun`）；`發言：從 [select numberOptions] 號` 加上 `順`/`逆` 兩個 radio（`dir`：`"cw"`/`"ccw"`）；`投票(支持)：` 為 3 欄的 `n→[select sheriffVoteOptions(sheriff, current)]`；`+ PK 重投` 按鈕在 `pkVotes` 為 null 時才顯示，否則顯示 `PK 投票：` 那組投票加上 `✕ 移除 PK`（確認文字 `移除 PK 投票？`）；`警長：[numberOptions]`；筆記 textarea。
- 第 N 天區塊：`昨晚：` 為 `平安夜`/`死亡` 兩個 radio（`night`）；`night === "death"` 時才顯示死亡號碼 chip（`WN.toggleDeath`，被選的加上 class `on`）；發言那一行同上；`投票(驅逐)：` 用 `voteOptions(size)`；PK 同上；`出局：[numberOptions]`；`警徽移交：[badgeOptions]` 只有 `hasSheriff` 時才顯示；筆記 textarea。最後一天如果 N ≥ 2，標題列加上 `刪除這天` 按鈕（確認文字 `刪除第N天？`）。
- `+ 新增一天` 按鈕（`WN.addDay`）。
- 玩家筆記：`N號` 加上 6 個標記按鈕（`WN.MARKS`；被選中的那顆加上 class `on <color>`，用 `WN.toggleMark`），下面一個 textarea。
- 所有 select 的值存成字串；chip 號碼用 1..`game.size`。

- [ ] **Step 1: 實作**
- [ ] **Step 2: 手動檢查 12人上警局**（DevTools 切成 375px 寬）：上警 chip 會依序循環無底色 → 底色 → 刪除線；把 3 號設為退水後，支持投票的選單不再出現 3，但之前已經選了 3 的那一列仍然顯示 `3號`。
- [ ] **Step 3: 手動檢查天數**：死亡號碼可以複選；切到平安夜時號碼列隱藏，切回死亡後原本選的號碼還在。自爆、棄、`–` 都能選。新增 / 刪除天數、新增 / 移除 PK 都正常；`第1天` 沒有 `刪除這天`。
- [ ] **Step 4: 手動檢查玩家標記**：只有被點的那顆按鈕變色（好神民藍、壞狼紅、三綠），同一列其他按鈕不變；再點一次會取消。
- [ ] **Step 5: 手動檢查標題**：改成 `週五場` → 回首頁看到新標題；清空後存回 `無標題`。
- [ ] **Step 6: 手動檢查自動存檔**：在筆記框打字，**一停下來馬上**重新整理 → 文字還在（靠 pagehide 補存）；再試一次，打字後等 1 秒才重新整理 → 也還在。打字時游標不會跳走。
- [ ] **Step 7: Commit** — `feat: game page edit mode with autosave`

---

### Task 5: View mode and per-game tab memory

**Files:** Modify `app.js`

**Interfaces:**
- Consumes: Task 4 的 `renderGame`
- Produces: `renderGame` 讀取 `game.tab`。按下頁籤時設定 `game.tab` 再 `commit(game)`。當 `tab === "view"` 時：
  - 每一個 `input`、`select`、`textarea` 都設成 `disabled`；chip 和標記按鈕也設成 `disabled`（樣式保持不變，選中的依然有顏色）；
  - `+ PK 重投`、`✕ 移除 PK`、`+ 新增一天`、`刪除這天`、標題的 ✎ 都不 render；
  - 頁籤按鈕和 `←` 保持可以按。
  - 最簡單的做法：先照常 render，最後再把 `#app` 裡面除了 `.tab`、`.back` 以外的所有控制項設為 disabled，然後移除帶有 `.edit-only` class 的元素。

- [ ] **Step 1: 實作**
- [ ] **Step 2: 手動檢查**：在檢視頁籤把每一個控制項都點過一遍，資料都不會改變。
- [ ] **Step 3: 在檢視頁籤的 DevTools console 執行以下指令，預期結果是 `0`：**

```js
[...document.querySelectorAll("#app input, #app select, #app textarea, #app button")]
  .filter(e => !e.disabled && !e.matches(".tab, .back")).length
```

  （先新增 PK 和第 2 天再檢查，確保它們也有被鎖住。）
- [ ] **Step 4: 手動檢查頁籤記憶**：A 局停在檢視、B 局停在編輯，各自重新整理或從歷史紀錄進入後，都回到各自上次的頁籤；新開的局一律從編輯開始。
- [ ] **Step 5: Commit** — `feat: view mode and per-game tab memory`

---

### Task 6: Mobile styling, full walkthrough, deploy notes

**Files:** Create `style.css`（先前的 task 可能已經建了雛形，這裡把它完成）、`README.md`

- [ ] **Step 1: 樣式**：單欄、最大寬度 480px 置中；header 加上頁籤，用 `position: sticky; top: 0`；所有文字與控制項 ≥ 16px；投票區用 `display:grid; grid-template-columns: repeat(3, 1fr)`；chip 是可換行的 flex，點擊範圍至少 36px；`.chip.run` 用強調色底，`.chip.withdraw` 是強調色底加上 `text-decoration: line-through`，`.chip.on`（死亡號碼）用強調色底；`.mark.on.blue`/`.red`/`.green` 是各自的底色加白字；disabled 狀態不要降低透明度，讓檢視模式也看得清楚。
- [ ] **Step 2: 完整走查**：在 375px 寬下依序建立 10人一般局、10人上警局、12人一般局、12人上警局，確認：一般局沒有上警區塊也沒有警徽移交；10 人局任何地方都沒有 11、12 號；整頁沒有水平捲動。
- [ ] **Step 3: `tests.html` 為 `14 passed, 0 failed`**
- [ ] **Step 4: 撰寫 `README.md`**：說明如何推到 GitHub 並在 Settings → Pages 選擇 `main` / root；網址格式是 `https://<user>.github.io/<repo>/`。
- [ ] **Step 5: Commit** — `feat: mobile styling and deploy notes`

// Minimal test harness: writes PASS/FAIL lines into <pre id="out">.
var results = { passed: 0, failed: 0 };
var outEl = document.getElementById("out");
function log(line) { outEl.textContent += line + "\n"; }

function assertEq(actual, expected) {
  var a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error("expected " + e + " but got " + a);
}

function test(name, fn) {
  try {
    fn();
    results.passed++;
    log("PASS " + name);
  } catch (err) {
    results.failed++;
    log("FAIL " + name + ": " + err.message);
  }
}

// Map-backed fake of localStorage; keys() is a test-only helper.
function fakeStorage() {
  var m = new Map();
  return {
    getItem: function (k) { return m.has(k) ? m.get(k) : null; },
    setItem: function (k, v) { m.set(k, String(v)); },
    removeItem: function (k) { m.delete(k); },
    keys: function () { return m.keys(); }
  };
}

test("test_create_game_12_sheriff", () => {
  const g = WN.createGame(12, true, 1000);
  assertEq(g.id, "g_1000"); assertEq(g.title, "無標題"); assertEq(g.tab, "edit");
  assertEq(Object.keys(g.players).length, 12);
  assertEq(g.days, [{ speech: "", vote: "" }]);
  assertEq(g.sheriff, { speech: "", vote: "" });
  assertEq(g.players["1"], { mark: null, flag: null, note: "" });
});
test("test_create_game_10_normal_has_no_sheriff", () => {
  const g = WN.createGame(10, false, 1);
  assertEq(g.sheriff, null);
  assertEq(Object.keys(g.players), ["1","2","3","4","5","6","7","8","9","10"]);
});
test("test_storage_key_is_v2", () => {
  // Why: v1 data had a different shape; v2 must never read or overwrite it.
  assertEq(WN.STORAGE_KEY, "werewolf-notes-v2");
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
  const backupKey = [...s.keys()].find(k => k.startsWith("werewolf-notes-v2-corrupt-"));
  assertEq(s.getItem(backupKey), "{broken");
});
test("test_load_corrupt_backup_failure_throws", () => {
  // Why: if the backup cannot be written, load must signal failure (so the app stops saving)
  // instead of returning empty data, because the next save would overwrite the only copy.
  const s = fakeStorage(); s.setItem(WN.STORAGE_KEY, "{broken");
  const realSet = s.setItem;
  s.setItem = function (k, v) {
    if (k.indexOf("-corrupt-") !== -1) throw new Error("quota");
    realSet(k, v);
  };
  let threw = false;
  try { WN.load(s); } catch (e) { threw = true; }
  assertEq(threw, true);
  assertEq(s.getItem(WN.STORAGE_KEY), "{broken");
});

test("test_shortcuts_seats_then_words", () => {
  // Why: the user taps these instead of typing; seats match the table size, and word rows follow the user's layout.
  assertEq(WN.shortcuts(12), [
    ["01", "02", "03", "04", "05", "06", "✕"], ["07", "08", "09", "10", "11", "12", "⇦"],
    ["投", "警長", "預", "女", "發言", "順", "逆"],
    ["查殺", "金水", "銀水", "昨晚", "平安夜", "出局", "↵"],
    ["警徽流", "站邊", "踩", "狼坑", "，", "。"]]);
  // 10 players: two rows of five, not 6+4.
  assertEq(WN.shortcuts(10).slice(0, 2), [["01", "02", "03", "04", "05", "✕"], ["06", "07", "08", "09", "10", "⇦"]]);
});
test("test_insert_snippet_adds_space_at_caret", () => {
  // Why: taps land where the caret is, and the trailing space keeps 05 then 06 from becoming "0506".
  let r = WN.applyShortcut("", 0, 0, "05");
  r = WN.applyShortcut(r.value, r.caret, r.caret, "06");
  assertEq(r, { value: "05 06 ", caret: 6 });
  assertEq(WN.applyShortcut("456X7", 3, 4, "投票"), { value: "456投票 7", caret: 6 });
});
test("test_backspace_button_deletes_like_the_key", () => {
  // Why: fixing a wrong tap must not need the keyboard; it removes one character, or the selection if any.
  assertEq(WN.applyShortcut("05 06 ", 6, 6, "⇦"), { value: "05 06", caret: 5 });
  assertEq(WN.applyShortcut("05 06 ", 3, 5, "⇦"), { value: "05  ", caret: 3 });
  assertEq(WN.applyShortcut("05", 0, 0, "⇦"), { value: "05", caret: 0 });
});
test("test_newline_button_inserts_line_break", () => {
  // Why: the ↵ (換行) button starts a new line for the next record; a label or trailing space there would be noise.
  assertEq(WN.applyShortcut("07 ", 3, 3, "↵"), { value: "07 \n", caret: 4 });
});
test("test_load_upgrades_single_note_games", () => {
  // Why: games saved before the speech/vote split must keep what was written (it moves to the speech box).
  const s = fakeStorage();
  s.setItem(WN.STORAGE_KEY, JSON.stringify({ games: [{ id: "g_1", size: 10, sheriff: { note: "S" },
    days: [{ note: "D1" }], players: { "1": { mark: "bad", note: "P" } } }] }));
  const g = WN.load(s).games[0];
  assertEq(g.sheriff, { speech: "S", vote: "" });
  assertEq(g.days, [{ speech: "D1", vote: "" }]);
  assertEq(g.players["1"], { mark: "bad", note: "P", flag: null });
});
test("test_flags", () => assertEq(WN.FLAGS, ["！", "？"]));
test("test_marks_have_no_wolf", () => {
  // Why: v2 dropped 狼 to keep the row short; 壞 covers it.
  assertEq(WN.MARKS.map(m => m[1]), ["好", "神", "民", "壞", "三"]);
});
test("test_days_add_remove_keeps_first", () => {
  const g = WN.createGame(10, false, 1);
  WN.addDay(g); assertEq(g.days.length, 2);
  WN.removeLastDay(g); WN.removeLastDay(g); assertEq(g.days.length, 1);
});

log(results.passed + " passed, " + results.failed + " failed");

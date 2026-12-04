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
test("test_seat_labels_two_digits", () => {
  // Why: the user reads seats as 01..12 everywhere; values stay plain numbers so stored data is unchanged.
  assertEq(WN.voteOptions(12)[3], ["1", "01"]);
  assertEq(WN.voteOptions(12)[14], ["12", "12"]);
  const sh = WN.createGame(12, true, 1).sheriff; sh.status = { "3": "run" };
  assertEq(WN.sheriffVoteOptions(sh, "-")[3], ["3", "03"]);
});
test("test_sheriff_vote_options_only_running", () => {
  const sh = WN.createGame(12, true, 1).sheriff;
  sh.status = { "5": "run", "2": "run", "7": "withdraw" };
  assertEq(WN.sheriffVoteOptions(sh, "-").map(o => o[0]), ["-", "abstain", "selfdestruct", "2", "5"]);
});
test("test_sheriff_vote_options_keep_current", () => {
  // Why: withdrawing must never silently erase a vote the user already recorded.
  const sh = WN.createGame(12, true, 1).sheriff; sh.status = { "2": "run", "7": "withdraw" };
  assertEq(WN.sheriffVoteOptions(sh, "7").map(o => o[0]), ["-", "abstain", "selfdestruct", "2", "7"]);
});
test("test_badge_options", () => assertEq(WN.badgeOptions(10).slice(0, 2).map(o => o[0]), ["-", "tear"]));
test("test_toggle_death_multi_sorted", () => {
  const d = WN.newDay(12); WN.toggleDeath(d, 10); WN.toggleDeath(d, 7);
  assertEq(d.deaths, [7, 10]); WN.toggleDeath(d, 10); assertEq(d.deaths, [7]);
});
test("test_out_is_multi_select", () => {
  // Why: one vote-out can take others with it (e.g. a wolf king shoots someone), so 出局 holds several seats.
  const d = WN.newDay(12); assertEq(d.out, []);
  WN.toggleOut(d, 4); WN.toggleOut(d, 1); assertEq(d.out, [1, 4]);
  WN.toggleOut(d, 4); assertEq(d.out, [1]);
});
test("test_load_migrates_single_out", () => {
  // Why: games saved before 出局 became multi-select must still open with their recorded value.
  const s = fakeStorage(); const g = WN.createGame(10, false, 1);
  g.days[0].out = "4"; WN.addDay(g); g.days[1].out = "-";
  s.setItem(WN.STORAGE_KEY, JSON.stringify({ games: [g] }));
  const days = WN.load(s).games[0].days;
  assertEq(days[0].out, [4]); assertEq(days[1].out, []);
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

log(results.passed + " passed, " + results.failed + " failed");

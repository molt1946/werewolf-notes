// Data model and persistence for werewolf-notes. Exposes window.WN.
(function () {
  // v2 uses a new key: v1 games had structured fields v2 no longer shows, and the user chose not to carry them over.
  var STORAGE_KEY = "werewolf-notes-v2";

  // Each day (and the sheriff election) has two note boxes: speeches and votes.
  function newDay() {
    return { speech: "", vote: "" };
  }

  function createGame(size, hasSheriff, now) {
    var players = {};
    for (var i = 1; i <= size; i++) players[String(i)] = { mark: null, flag: null, note: "" };
    return {
      id: "g_" + now,
      createdAt: now,
      title: "無標題",
      size: size,
      hasSheriff: hasSheriff,
      tab: "edit",
      sheriff: hasSheriff ? newDay() : null,
      days: [newDay()],
      players: players
    };
  }

  var MARKS = [
    ["good", "好", "blue"],
    ["god", "神", "blue"],
    ["villager", "民", "blue"],
    ["bad", "壞", "red"],
    ["third", "三", "purple"]
  ];

  // Second per-player dropdown: a free-form emphasis the player picks (no meaning is inferred from it).
  var FLAGS = ["！", "？"];

  // The 換行 button is shown as a symbol and inserts a line break.
  var NEWLINE = "↵";
  // The backspace button, also shown as a symbol.
  var BACKSPACE = "⇦";
  // Closes the bar and leaves the note box (handled by the page, never inserted as text).
  var CLOSE = "✕";
  // Word rows exactly as the user laid them out.
  var WORD_ROWS = [
    ["投", "警長", "預", "女", "發言", "順", "逆"],
    ["查殺", "金水", "銀水", "昨晚", "平安夜", "出局", NEWLINE],
    ["警徽流", "站邊", "踩", "狼坑", "，", "。"]
  ];

  // Two-digit seat label: 1 -> "01".
  function seatLabel(n) {
    n = Number(n);
    return n < 10 ? "0" + n : String(n);
  }

  // Shortcut button rows for note boxes: seats 01..size in two equal rows (6+6 or 5+5), then the word rows.
  // The seat rows end with close and backspace, so the control keys sit at the right edge.
  function shortcuts(size) {
    var rows = [], perRow = Math.ceil(size / 2);
    for (var i = 1; i <= size; i++) {
      if ((i - 1) % perRow === 0) rows.push([]);
      rows[rows.length - 1].push(seatLabel(i));
    }
    rows[0].push(CLOSE);
    rows[1].push(BACKSPACE);
    return rows.concat(WORD_ROWS);
  }

  // Apply one shortcut tap to text with selection [start, end); returns the new text and caret.
  // Words replace the selection with the word plus a trailing space, so consecutive taps never run together.
  // The newline button inserts a line break instead (no space: it would only start the next line).
  // Backspace works like the keyboard key: delete the selection, or else the one character before the caret.
  function applyShortcut(text, start, end, snippet) {
    if (snippet === BACKSPACE) {
      if (start === end && start > 0) start--;
      return { value: text.slice(0, start) + text.slice(end), caret: start };
    }
    var ins = snippet === NEWLINE ? "\n" : snippet + " ";
    return { value: text.slice(0, start) + ins + text.slice(end), caret: start + ins.length };
  }

  function addDay(game) {
    game.days.push(newDay());
  }

  function removeLastDay(game) {
    if (game.days.length > 1) game.days.pop();
  }

  // Games saved before the speech/vote split keep their single note as the speech note.
  function upgrade(game) {
    function split(o) {
      if (o && o.speech === undefined) {
        o.speech = o.note || "";
        o.vote = "";
        delete o.note;
      }
    }
    split(game.sheriff);
    game.days.forEach(split);
    Object.keys(game.players).forEach(function (k) {
      if (game.players[k].flag === undefined) game.players[k].flag = null;
    });
  }

  function load(storage) {
    var raw = storage.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return { games: [] };
    try {
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.games)) throw new Error("bad shape");
      data.games.forEach(upgrade);
      return data;
    } catch (e) {
      // Keep the raw string so the next save cannot destroy the only copy.
      var backupKey = STORAGE_KEY + "-corrupt-" + Date.now();
      // If this throws, let it propagate: the caller must stop saving so the corrupt original survives.
      storage.setItem(backupKey, raw);
      console.error("Corrupt data, backed up to", backupKey);
      return { games: [] };
    }
  }

  function save(storage, data) {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  window.WN = {
    STORAGE_KEY: STORAGE_KEY,
    CLOSE: CLOSE,
    createGame: createGame,
    MARKS: MARKS,
    FLAGS: FLAGS,
    seatLabel: seatLabel,
    shortcuts: shortcuts,
    applyShortcut: applyShortcut,
    addDay: addDay,
    removeLastDay: removeLastDay,
    load: load,
    save: save
  };
})();

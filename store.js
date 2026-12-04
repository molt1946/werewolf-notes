// Data model and persistence for werewolf-notes. Exposes window.WN.
(function () {
  var STORAGE_KEY = "werewolf-notes-v1";

  function newVotes(size) {
    var votes = {};
    for (var i = 1; i <= size; i++) votes[String(i)] = "-";
    return votes;
  }

  function newDay(size) {
    return {
      night: null,
      deaths: [],
      speakFrom: "-",
      dir: null,
      votes: newVotes(size),
      pkVotes: null,
      out: [],
      badge: "-",
      note: ""
    };
  }

  function createGame(size, hasSheriff, now) {
    var players = {};
    for (var i = 1; i <= size; i++) players[String(i)] = { mark: null, note: "" };
    return {
      id: "g_" + now,
      createdAt: now,
      title: "無標題",
      size: size,
      hasSheriff: hasSheriff,
      tab: "edit",
      sheriff: hasSheriff ? {
        status: {},
        speakFrom: "-",
        dir: null,
        votes: newVotes(size),
        pkVotes: null,
        chief: "-",
        note: ""
      } : null,
      days: [newDay(size)],
      players: players
    };
  }

  var MARKS = [
    ["good", "好", "blue"],
    ["god", "神", "blue"],
    ["villager", "民", "blue"],
    ["bad", "壞", "red"],
    ["wolf", "狼", "red"],
    ["third", "三", "purple"]
  ];

  // Sheriff candidacy: undefined -> "run" -> "withdraw" -> undefined.
  function cycleRun(sheriff, n) {
    var key = String(n), cur = sheriff.status[key];
    if (cur === undefined) sheriff.status[key] = "run";
    else if (cur === "run") sheriff.status[key] = "withdraw";
    else delete sheriff.status[key];
  }

  // Two-digit seat label: 1 -> "01".
  function seatLabel(n) {
    n = Number(n);
    return n < 10 ? "0" + n : String(n);
  }

  function seatOptions(size) {
    var opts = [];
    for (var i = 1; i <= size; i++) opts.push([String(i), seatLabel(i)]);
    return opts;
  }

  function voteOptions(size) {
    return [["-", "–"], ["abstain", "棄"], ["selfdestruct", "自爆"]].concat(seatOptions(size));
  }

  function sheriffVoteOptions(sheriff, current) {
    var running = Object.keys(sheriff.status)
      .filter(function (k) { return sheriff.status[k] === "run"; })
      .map(Number)
      .sort(function (a, b) { return a - b; })
      .map(String);
    // Keep a previously recorded vote visible even if that candidate withdrew.
    if (/^\d+$/.test(String(current)) && running.indexOf(String(current)) === -1) running.push(String(current));
    return [["-", "–"], ["abstain", "棄"], ["selfdestruct", "自爆"]].concat(running.map(function (k) { return [k, seatLabel(k)]; }));
  }

  function numberOptions(size) {
    return [["-", "–"]].concat(seatOptions(size));
  }

  function badgeOptions(size) {
    return [["-", "–"], ["tear", "撕毀"]].concat(seatOptions(size));
  }

  // Add or remove seat n in a sorted list of seat numbers.
  function toggleSeat(list, n) {
    var i = list.indexOf(n);
    if (i === -1) list.push(n); else list.splice(i, 1);
    list.sort(function (a, b) { return a - b; });
  }

  function toggleDeath(day, n) { toggleSeat(day.deaths, n); }

  function toggleOut(day, n) { toggleSeat(day.out, n); }

  // Older saves stored 出局 as a single "-" or "<num>" string; convert to a list of seats.
  function migrate(data) {
    data.games.forEach(function (g) {
      g.days.forEach(function (d) {
        if (!Array.isArray(d.out)) d.out = /^\d+$/.test(String(d.out)) ? [Number(d.out)] : [];
      });
    });
    return data;
  }

  function toggleMark(player, mark) {
    player.mark = player.mark === mark ? null : mark;
  }

  function addDay(game) {
    game.days.push(newDay(game.size));
  }

  function removeLastDay(game) {
    if (game.days.length > 1) game.days.pop();
  }

  function addPk(block, size) {
    if (block.pkVotes === null) block.pkVotes = newVotes(size);
  }

  function removePk(block) {
    block.pkVotes = null;
  }

  function load(storage) {
    var raw = storage.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return { games: [] };
    try {
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.games)) throw new Error("bad shape");
      return migrate(data);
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
    newVotes: newVotes,
    newDay: newDay,
    createGame: createGame,
    MARKS: MARKS,
    seatLabel: seatLabel,
    cycleRun: cycleRun,
    voteOptions: voteOptions,
    sheriffVoteOptions: sheriffVoteOptions,
    numberOptions: numberOptions,
    badgeOptions: badgeOptions,
    toggleDeath: toggleDeath,
    toggleOut: toggleOut,
    toggleMark: toggleMark,
    addDay: addDay,
    removeLastDay: removeLastDay,
    addPk: addPk,
    removePk: removePk,
    load: load,
    save: save
  };
})();

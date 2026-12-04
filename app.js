// Router and pages for werewolf-notes.
(function () {
  var state = { data: { games: [] } };
  var app = document.getElementById("app");

  // False once storage is unusable; then nothing is ever written (a failed load may hide corrupt data).
  var storageOk = true;
  var alerted = false;

  function warnStorage() {
    if (alerted) return;
    alerted = true;
    alert("無法存取瀏覽器儲存空間，本次紀錄不會被保存");
  }

  try {
    state.data = WN.load(localStorage);
  } catch (e) {
    storageOk = false;
    console.error("Failed to load data", e);
    // Defer so the alert does not block the first render.
    setTimeout(warnStorage, 0);
  }

  var pendingTimer = null;

  function persist() {
    // Any save supersedes a pending debounced save.
    if (pendingTimer !== null) { clearTimeout(pendingTimer); pendingTimer = null; }
    if (!storageOk) return;
    try {
      WN.save(localStorage, state.data);
    } catch (e) {
      console.error("Failed to save data", e);
      warnStorage();
    }
  }

  // Tiny DOM helper: on* attrs are listeners, class is className, the rest are attributes.
  // Children may be strings, Elements, null, or (nested) arrays of those.
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k.indexOf("on") === 0) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else el.setAttribute(k, v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (c === null || c === undefined) return;
        if (Array.isArray(c)) add(c);
        else el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      });
    })(Array.prototype.slice.call(arguments, 2));
    return el;
  }

  function mount(node) {
    app.innerHTML = "";
    app.appendChild(node);
  }

  function formatLabel(game) {
    return game.size + "人" + (game.hasSheriff ? "上警局" : "一般局");
  }

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function formatTime(ts) {
    var d = new Date(ts);
    return pad(d.getMonth() + 1) + "/" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function startGame(size, hasSheriff) {
    var game = WN.createGame(size, hasSheriff, Date.now());
    state.data.games.unshift(game);
    persist();
    location.hash = "#/game/" + game.id;
  }

  function renderHome() {
    var starts = [[10, false], [10, true], [12, false], [12, true]].map(function (s) {
      return h("button", {
        type: "button",
        onclick: function () { startGame(s[0], s[1]); }
      }, s[0] + "人" + (s[1] ? "上警局" : "一般局"));
    });

    var rows = state.data.games.map(function (g) {
      return h("div", {
        class: "history-row",
        onclick: function () { location.hash = "#/game/" + g.id; }
      },
        h("div", {},
          h("div", {}, formatTime(g.createdAt) + "  " + g.title),
          h("div", {}, formatLabel(g))),
        h("button", {
          type: "button",
          class: "del",
          onclick: function (e) {
            e.stopPropagation();
            if (!confirm("刪除這筆紀錄？")) return;
            state.data.games = state.data.games.filter(function (x) { return x !== g; });
            persist();
            renderHome();
          }
        }, "🗑"));
    });

    mount(h("div", {},
      h("h1", {}, "狼人殺筆記"),
      h("div", { class: "starts" }, starts),
      h("div", { class: "history-head" },
        h("h2", {}, "歷史紀錄"),
        h("button", {
          type: "button",
          class: "clear-all",
          onclick: function () {
            if (!confirm("確定清空所有紀錄？此動作無法復原。")) return;
            try {
              localStorage.removeItem(WN.STORAGE_KEY);
            } catch (e) {
              console.error("Failed to clear data", e);
            }
            state.data = { games: [] };
            renderHome();
          }
        }, "清空全部")),
      rows.length ? h("div", { class: "history" }, rows) : h("p", { class: "empty" }, "尚無紀錄")));
  }

  // Save immediately if a debounced note save is pending.
  function flush() {
    if (pendingTimer !== null) persist();
  }

  // Update obj[key] on every keystroke; save 500ms after typing stops. No re-render, so focus stays.
  // Class "filled" marks a note that has text, so written notes stand out like chosen options.
  function bindNote(el, obj, key) {
    el.value = obj[key];
    el.classList.toggle("filled", el.value !== "");
    el.addEventListener("input", function () {
      obj[key] = el.value;
      el.classList.toggle("filled", el.value !== "");
      if (pendingTimer !== null) clearTimeout(pendingTimer);
      pendingTimer = setTimeout(persist, 500);
    });
    return el;
  }

  function commit(game) {
    persist();
    var y = window.scrollY;
    renderGame(game);
    window.scrollTo(0, y);
  }

  var titleEditing = false;
  // Finishes the title edit currently in progress (null when none); route() uses it so a typed title is not lost.
  var finishTitleEdit = null;

  function renderTitle(game) {
    if (!titleEditing) {
      finishTitleEdit = null;
      return h("span", { class: "title" },
        game.title,
        h("button", {
          type: "button",
          class: "edit-only",
          onclick: function () {
            titleEditing = true;
            renderGame(game);
            var inp = app.querySelector(".title-input");
            if (inp) { inp.focus(); inp.select(); }
          }
        }, "✎"));
    }
    var done = false;
    var input = h("input", { type: "text", class: "title-input" });
    input.value = game.title;
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") input.blur(); });
    // Swap only the input node: a full re-render here would remove the mousedown target and swallow the tap.
    function finish() {
      if (done) return;
      done = true;
      titleEditing = false;
      finishTitleEdit = null;
      game.title = input.value.trim() === "" ? "無標題" : input.value.trim();
      persist();
      input.replaceWith(renderTitle(game));
    }
    finishTitleEdit = finish;
    input.addEventListener("blur", finish);
    return input;
  }

  // A select with a non-default value gets class "set" so the choice stands out.
  function select(opts, value, onchange) {
    var sel = h("select", { class: String(value) === "-" ? "" : "set" }, opts.map(function (o) {
      var op = h("option", { value: o[0] }, o[1]);
      if (String(value) === o[0]) op.selected = true;
      return op;
    }));
    sel.addEventListener("change", function () { onchange(sel.value); });
    return sel;
  }

  function radios(name, opts, value, onchange) {
    return opts.map(function (o) {
      var r = h("input", { type: "radio", name: name, value: o[0] });
      r.checked = value === o[0];
      r.addEventListener("change", function () { onchange(o[0]); });
      return h("label", { class: "radio" + (r.checked ? " on" : "") }, r, o[1]);
    });
  }

  function chip(n, cls, onclick) {
    return h("button", { type: "button", class: "chip" + (cls ? " " + cls : ""), onclick: onclick }, WN.seatLabel(n));
  }

  function chipRow(size, clsOf, onclick) {
    var chips = [];
    for (var n = 1; n <= size; n++) chips.push(chip(n, clsOf(n), onclick.bind(null, n)));
    return h("div", { class: "chips" }, chips);
  }

  function row(label, children) {
    return h("div", { class: "row" }, label, children);
  }

  function noteBox(obj, key) {
    // Placeholder is never stored; CSS hides it while the box has focus.
    return bindNote(h("textarea", { rows: "3", placeholder: "個人筆記..." }), obj, key);
  }

  function speakRow(game, block, name) {
    return row("發言：從 ", [
      select(WN.numberOptions(game.size), block.speakFrom, function (v) { block.speakFrom = v; commit(game); }),
      " 號 ",
      radios(name, [["cw", "順"], ["ccw", "逆"]], block.dir, function (v) { block.dir = v; commit(game); })
    ]);
  }

  // votes: "votes" or "pkVotes"; optsFn(current) returns the options for one voter.
  // lockedFn(n), when given, returns true for voters who may not vote (their select is disabled).
  function voteGrid(game, block, key, optsFn, lockedFn) {
    var cells = [];
    for (var n = 1; n <= game.size; n++) {
      var sel = select(optsFn(block[key][String(n)]), block[key][String(n)], (function (k) {
        return function (v) { block[key][k] = v; commit(game); };
      })(String(n)));
      var locked = lockedFn ? lockedFn(n) : false;
      if (locked) sel.disabled = true;
      cells.push(h("label", { class: "vote-cell" + (locked ? " locked" : "") }, WN.seatLabel(n) + "→", sel));
    }
    return h("div", { class: "votes" }, cells);
  }

  function voteSection(game, block, label, optsFn, lockedFn) {
    var parts = [h("div", {}, label), voteGrid(game, block, "votes", optsFn, lockedFn)];
    if (block.pkVotes === null) {
      parts.push(h("button", {
        type: "button", class: "edit-only add",
        onclick: function () { WN.addPk(block, game.size); commit(game); }
      }, "+ PK 重投"));
    } else {
      parts.push(h("div", {}, "PK 投票："), voteGrid(game, block, "pkVotes", optsFn, lockedFn),
        h("button", {
          type: "button", class: "edit-only remove",
          onclick: function () {
            if (!confirm("移除 PK 投票？")) return;
            WN.removePk(block);
            commit(game);
          }
        }, "✕ 移除 PK"));
    }
    return h("div", { class: "votes-section" }, parts);
  }

  function sheriffSection(game) {
    var s = game.sheriff;
    return h("section", { class: "block sheriff" },
      h("h3", {}, "上警"),
      row("上警：", chipRow(game.size, function (n) { return s.status[String(n)] || ""; },
        function (n) { WN.cycleRun(s, n); commit(game); })),
      speakRow(game, s, "sheriff-dir"),
      // Anyone who went up (running or withdrawn) does not vote in the sheriff election.
      voteSection(game, s, "投票(支持)：", function (cur) { return WN.sheriffVoteOptions(s, cur); },
        function (n) { return !!s.status[String(n)]; }),
      row("警長：", select(WN.numberOptions(game.size), s.chief, function (v) { s.chief = v; commit(game); })),
      noteBox(s, "note"));
  }

  function daySection(game, day, i) {
    var isLast = i === game.days.length - 1;
    var N = i + 1;
    var rows = [
      h("h3", {}, "第" + N + "天",
        isLast && N >= 2 ? h("button", {
          type: "button", class: "edit-only remove",
          onclick: function () {
            if (!confirm("刪除第" + N + "天？")) return;
            WN.removeLastDay(game);
            commit(game);
          }
        }, "刪除這天") : null),
      row("昨晚：", radios("night" + i, [["peace", "平安夜"], ["death", "死亡"]], day.night,
        function (v) { day.night = v; commit(game); }))
    ];
    if (day.night === "death") {
      rows.push(chipRow(game.size, function (n) { return day.deaths.indexOf(n) !== -1 ? "on" : ""; },
        function (n) { WN.toggleDeath(day, Number(n)); commit(game); }));
    }
    rows.push(
      speakRow(game, day, "day-dir" + i),
      voteSection(game, day, "投票(驅逐)：", function () { return WN.voteOptions(game.size); }),
      row("出局：", chipRow(game.size, function (n) { return day.out.indexOf(n) !== -1 ? "on" : ""; },
        function (n) { WN.toggleOut(day, Number(n)); commit(game); })),
      game.hasSheriff ? row("警徽移交：", select(WN.badgeOptions(game.size), day.badge, function (v) { day.badge = v; commit(game); })) : null,
      noteBox(day, "note"));
    return h("section", { class: "block day" }, rows);
  }

  function playersSection(game) {
    var rows = [h("h3", {}, "玩家筆記")];
    function playerRow(n) {
      var p = game.players[String(n)];
      return h("div", { class: "player" },
        h("div", {}, WN.seatLabel(n) + "號 ", WN.MARKS.map(function (m) {
          return h("button", {
            type: "button",
            class: "mark" + (p.mark === m[0] ? " on " + m[2] : ""),
            onclick: function () { WN.toggleMark(p, m[0]); commit(game); }
          }, m[1]);
        })),
        noteBox(p, "note"));
    }
    for (var n = 1; n <= game.size; n++) rows.push(playerRow(n));
    return h("section", { class: "block players" }, rows);
  }

  // Set by route(): true when this game page was opened from the home page in this page load.
  var cameFromHome = false;

  function goHome() {
    flush();
    if (cameFromHome) history.back();
    else location.replace("#/");
  }

  function renderGame(game) {
    var tabs = [["edit", "編輯"], ["view", "檢視"]].map(function (t) {
      return h("button", {
        type: "button",
        class: "tab" + (game.tab === t[0] ? " active" : ""),
        onclick: function () { game.tab = t[0]; commit(game); }
      }, t[1]);
    });
    // View mode never keeps the title in inline-edit state.
    if (game.tab === "view") titleEditing = false;
    var root = h("div", { class: "game" },
      h("header", {},
        h("div", {},
          h("button", { type: "button", class: "back", onclick: goHome }, "←"),
          renderTitle(game),
          h("span", { class: "label" }, formatLabel(game))),
        h("div", { class: "tabs" }, tabs)),
      game.hasSheriff ? sheriffSection(game) : null,
      game.days.map(function (d, i) { return daySection(game, d, i); }),
      h("button", {
        type: "button", class: "edit-only add",
        onclick: function () { WN.addDay(game); commit(game); }
      }, "+ 新增一天"),
      playersSection(game));
    if (game.tab === "view") {
      // Lock everything except tabs and back; drop edit-only controls.
      Array.prototype.forEach.call(root.querySelectorAll("input, select, textarea, button"), function (el) {
        if (el.matches(".tab, .back")) return;
        // Read-only (not disabled) textareas still touch-scroll on iOS Safari.
        if (el.tagName === "TEXTAREA") el.readOnly = true;
        else el.disabled = true;
      });
      Array.prototype.forEach.call(root.querySelectorAll(".edit-only"), function (el) {
        el.parentNode.removeChild(el);
      });
    }
    mount(root);
  }

  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flush();
  });

  var lastWasHome = false;

  function route() {
    if (finishTitleEdit) finishTitleEdit();
    flush();
    titleEditing = false;
    var m = /^#\/game\/(.+)$/.exec(location.hash);
    var game = m && state.data.games.filter(function (g) { return g.id === m[1]; })[0];
    if (game) {
      cameFromHome = lastWasHome;
      lastWasHome = false;
      renderGame(game);
    } else if (location.hash !== "#/") {
      // Redirect without a history entry; the resulting hashchange renders home.
      location.replace("#/");
    } else {
      lastWasHome = true;
      renderHome();
    }
  }

  window.addEventListener("hashchange", route);
  route();
})();

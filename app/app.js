/* The phone app's screens. The rules live in core.js. Everything is saved in this browser's
   storage on the phone, and nothing is sent anywhere unless the person links Google Drive. */
(function () {
  'use strict';

  var Core = window.TimeBlocksCore;
  var Tags = window.TimeBlocksTags;
  var Backup = window.TimeBlocksBackup;
  var Drive = window.TimeBlocksDrive;

  var VERSION = 'phone 1.0';
  var WEEK = 7 * 86400000;
  var LENGTHS = [15, 30, 60, 90];
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Phone speakers are weak on low notes, so the two end chimes sit high and play twice
  var CHIMES = {
    start: { notes: [880, 660], volume: 0.35, times: 1 },
    focus: { notes: [784, 1047, 1319], volume: 0.7, times: 2 },
    break: { notes: [659, 784, 1047, 1319], volume: 0.7, times: 2 }
  };
  var WARM_UP = 4; // seconds
  // The same five lines as in the Windows app
  var REMINDERS = [
    ['Drink some water', 'cup'], ['Get up from your seat', 'stand'], ['Take a bathroom break', 'restroom'],
    ['Step outside for a moment', 'door'], ['Look out the window', 'window']
  ];
  var ICONS = {
    today: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    plan: '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4"/>',
    report: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    share: '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>',
    plus: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
    gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    cup: '<path d="M7 4.6h10l-1.15 13.9a2 2 0 0 1-2 1.8h-3.7a2 2 0 0 1-2-1.8z" stroke-linejoin="round"/><path d="M7.85 12.4h8.3" stroke-linecap="round"/>',
    stand: '<path d="M12 4.6v9.2" stroke-linecap="round"/><path d="M8.6 8.2 12 4.6l3.4 3.6" stroke-linejoin="round"/><path d="M5.6 19.4h12.8" stroke-linecap="round"/>',
    restroom: '<circle cx="8" cy="5" r="1.7"/><path d="M8 8.3v6.3"/><path d="M5.8 9.4 8 8.7l2.2.7" stroke-linejoin="round"/><path d="M8 14.6v4.4"/><circle cx="16.2" cy="5" r="1.7"/><path d="M16.2 8.3v6.3"/><path d="M16.2 14.6 14 19.4h4.4z" stroke-linejoin="round"/>',
    door: '<path d="M6 20V5.2a1 1 0 0 1 1-1h6V20" stroke-linejoin="round"/><path d="M13 12h5.6" stroke-linecap="round"/><path d="M16.2 9.6 18.8 12l-2.6 2.4" stroke-linejoin="round"/>',
    window: '<rect x="4.4" y="5" width="15.2" height="14" stroke-linejoin="round"/><path d="M12 5v14"/><path d="M4.4 12h15.2"/>'
  };

  var ua = navigator.userAgent || '';
  var apple = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
  var installed = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  // Browsers inside other apps can't add anything to the Home Screen
  var insideApp = /FBAN|FBAV|Instagram|LinkedInApp|Line\/|Snapchat|musical_ly|Bytedance|Twitter|; wv\)/i.test(ua) ||
    (apple && !installed && !/Safari\//i.test(ua));

  var els = {};
  ['screen', 'tabs', 'sheet', 'toast', 'announce'].forEach(function (id) { els[id] = document.getElementById(id); });

  /* ---------- phone-only settings: never part of a backup ---------- */

  var PREFIX = 'tbphone.';
  function getPref(name) { try { return localStorage.getItem(PREFIX + name); } catch (e) { return null; } }
  function setPref(name, value) { try { localStorage.setItem(PREFIX + name, value); } catch (e) { /* works without it */ } }
  function isOn(name) { return getPref(name) !== 'off'; }

  var store;
  try {
    store = Core.createStore(window.localStorage);
  } catch (e) {
    els.screen.innerHTML = '<div class="install"><h1 style="margin-top:40px">TimeBlocks can\'t save anything in this browser</h1>' +
      '<p class="lead">Allow cookies and site data for timeblocks.in, then open this page again.</p></div>';
    return;
  }

  /* ---------- state ---------- */

  var day, tomorrow;
  var ui = {
    tab: 'today', reportKey: null, pinnedId: null, sheet: null, saveFailed: false,
    drafts: { today: newDraft(), plan: newDraft() }
  };
  var installPrompt = null;

  function newDraft() { return { name: '', minutes: 30, other: false }; }

  function openDay(now) {
    var key = Core.dateKey(new Date(now));
    var changed = !!day && day.date !== key;
    var closed = store.settlePast(key, now);
    day = store.read(key);
    tomorrow = store.read(Core.shiftKey(key, 1));
    if (changed) {
      ui.pinnedId = null;
      ui.reportKey = null;
    }
    if (closed) toast('A new day started. Your focus time was saved on the day before.');
  }

  function save(record) {
    var target = record || day;
    if (target === day && day.timer.status === 'idle') {
      var next = Core.nextTask(day, ui.pinnedId, Date.now());
      if (next) {
        day.selectedTaskId = day.timer.taskId = next.id;
        var length = Core.lengthFor(day, next, Date.now());
        day.preset = length.preset;
        day.timer.focusSeconds = day.timer.segmentSeconds = day.timer.remaining = length.focus;
        day.timer.breakSeconds = length.break;
      }
    }
    ui.saveFailed = !store.write(target);
    return !ui.saveFailed;
  }

  /* ---------- text ---------- */

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function icon(name, size) {
    return '<svg width="' + (size || 22) + '" height="' + (size || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' + ICONS[name] + '</svg>';
  }
  function duration(minutes) {
    var m = Math.max(0, Math.round(minutes || 0));
    var h = Math.floor(m / 60);
    return h ? h + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : '') : m + 'm';
  }
  function dateText(key) {
    var d = Core.keyToDate(key);
    return WEEKDAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate();
  }
  function clockTime(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function clock(seconds) {
    var m = Math.floor(seconds / 60), s = seconds % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function star(task) { return Core.isRank(task.top3Rank) ? '<span class="star" aria-label="Top 3">★</span> ' : ''; }

  /* ---------- screens ---------- */

  function render() {
    var now = Date.now();
    var full = false;
    if (showInstallFirst()) {
      els.screen.innerHTML = installScreen(true);
      full = true;
    } else if (day.timer.status !== 'idle') {
      els.screen.innerHTML = timerScreen(now);
      full = true;
    } else {
      els.screen.innerHTML = { today: todayScreen, plan: planScreen, report: reportScreen }[ui.tab](now);
    }
    document.body.classList.toggle('full', full);
    els.tabs.hidden = full;
    if (!full) {
      els.tabs.innerHTML = [['today', 'Today'], ['plan', 'Plan'], ['report', 'Report']].map(function (t) {
        return '<button data-act="tab" data-value="' + t[0] + '"' + (ui.tab === t[0] ? ' aria-current="page"' : '') + '>' + icon(t[0]) + t[1] + '</button>';
      }).join('');
    }
    tick();
  }

  function storageWarning() {
    if (!ui.saveFailed) return '';
    return '<div class="notice bad" role="alert"><p>This phone has no room left for TimeBlocks, so your last change is not saved. Save a backup now, then free some space.</p>' +
      '<button class="btn soft" data-act="backup">Save a backup</button></div>';
  }

  function todayScreen(now) {
    var tasks = Core.workTasks(day).slice();
    var next = Core.nextTask(day, ui.pinnedId, now);
    var top = tasks.filter(function (t) { return Core.isRank(t.top3Rank); }).sort(function (a, b) { return a.top3Rank - b.top3Rank; });
    var rest = tasks.filter(function (t) { return top.indexOf(t) === -1; });
    var html = '<header class="head"><div><h1>Today</h1><span class="muted">' + dateText(day.date) + '</span></div>' +
      '<button class="icon" data-act="settings" aria-label="Settings">' + icon('gear') + '</button></header>' + storageWarning();

    if (!tasks.length) {
      return html + '<section class="card"><h2 class="name" style="margin:0 0 14px">What do you want to work on first?</h2>' + taskForm('today', 'Add task') + '</section>' + notices(now);
    }
    if (next) {
      var length = Core.lengthFor(day, next, now);
      var focused = Core.focusSeconds(day, next.id, now);
      var left = Math.ceil(next.plannedMinutes - focused / 60);
      html += '<section class="card"><div class="label">NEXT UP</div><h2 class="name">' + star(next) + esc(next.name) + '</h2>' +
        '<div class="facts"><span>' + (focused >= 60 ? duration(left) + ' left' : 'Planned ' + duration(next.plannedMinutes)) + '&nbsp; · &nbsp;</span>' +
        '<button data-act="lengths">' + Math.ceil(length.focus / 60) + ' min focus, ' + length.break / 60 + ' min break</button></div>' +
        '<button class="btn main" data-act="start" data-id="' + esc(next.id) + '">Start focus</button>' +
        (tasks.filter(function (t) { return !Core.isDone(day, t, now); }).length > 1 ? '<button class="link" data-act="choose" style="margin-top:4px">Choose another task</button>' : '') + '</section>';
    } else {
      html += '<section class="card"><h2 class="name" style="margin-top:0">' + (tasks.length === 1 ? 'Your task is done' : 'All ' + tasks.length + ' tasks are done') + '</h2>' +
        '<p class="muted" style="margin:4px 0 14px">' + duration(Core.report(day).focus / 60) + ' of focus today</p>' +
        '<button class="btn main" data-act="tab" data-value="plan">Plan tomorrow</button></section>';
    }
    if (top.length) {
      html += '<div class="list-head"><h2>Top 3</h2><span class="muted">' + top.filter(function (t) { return Core.isDone(day, t, now); }).length + ' of ' + top.length + ' done</span></div>' + top.map(taskRow).join('');
    }
    if (rest.length) html += '<div class="list-head' + (top.length ? ' also' : '') + '"><h2>' + (top.length ? 'Also today' : 'Today') + '</h2></div>' + rest.map(taskRow).join('');
    html += '<button class="btn soft gap" data-act="add">+ Add a task</button>' + notices(now);
    return html;

    function taskRow(t) {
      var done = Core.isDone(day, t, now);
      var rank = Core.isRank(t.top3Rank);
      return '<button class="row' + (done ? ' done' : '') + '" data-act="edit" data-id="' + esc(t.id) + '"><span class="box' + (rank ? ' top' : '') + '">' +
        (done ? '✓' : rank ? t.top3Rank : '') + '</span><span>' + esc(t.name) + (done ? '<span class="hidden-text">, done</span>' : '') + '</span><span class="muted">' + duration(t.plannedMinutes) + '</span></button>';
    }
  }

  /* At most one line under the list: install first, then the weekly backup. */
  function notices(now) {
    if (!installed && !apple && installPrompt && getPref('install') !== 'later') {
      return '<section class="notice"><p>Add TimeBlocks to your Home Screen. It opens like an app and works offline.</p>' +
        '<div class="pair"><button class="btn main" data-act="install">Install</button><button class="btn soft" data-act="install-later">Not now</button></div></section>';
    }
    if (backupDue(now)) {
      if (driveLinked()) Drive.load().catch(function () {}); // ready before the button is tapped
      var last = Number(getPref('lastBackup'));
      return '<section class="notice"><p>' + (last ? 'Your last backup was on ' + dateText(Core.dateKey(new Date(last))) + '.' : 'You have no backup yet.') +
        (driveLinked() ? ' One tap saves a new one to your Google Drive.' : ' Your tasks are only on this phone, so a backup helps if you lose it.') + '</p>' +
        '<div class="pair">' + (driveLinked() ? '<button class="btn main" data-act="drive-save">Back up to Drive</button>' : '<button class="btn main" data-act="backup">Save a backup</button>') + '<button class="btn soft" data-act="backup-later">Next week</button></div></section>';
    }
    return '';
  }

  function backupDue(now) {
    var first = Number(getPref('firstUse'));
    if (!first) {
      setPref('firstUse', String(now));
      return false;
    }
    var since = Math.max(first, Number(getPref('lastBackup')) || 0, Number(getPref('backupAsk')) || 0);
    if (since > now) since = now; // the phone's clock was moved back
    return now - since >= WEEK && store.keys().length > 0;
  }

  function lengthButtons(draft) {
    var other = draft.other || LENGTHS.indexOf(draft.minutes) === -1;
    return '<div class="picks" role="group" aria-label="Planned time">' + LENGTHS.map(function (m) {
      return '<button type="button" class="pick" data-act="minutes" data-value="' + m + '" aria-pressed="' + (!other && draft.minutes === m) + '">' + duration(m) + '</button>';
    }).join('') + '</div>' + (other
      ? '<label class="minutes"><input class="field" name="minutes" type="number" inputmode="numeric" min="5" max="720" value="' + (draft.minutes || '') + '"> minutes</label>'
      : '<button type="button" class="link" data-act="other" style="margin:-4px 0 4px">Another length</button>');
  }

  function taskForm(which, label) {
    var draft = ui.drafts[which];
    return '<form data-form="' + which + '" autocomplete="off" novalidate><input class="field" name="name" aria-label="Task name" placeholder="Task name" maxlength="100" enterkeyhint="done" value="' + esc(draft.name) + '">' +
      '<div data-lengths>' + lengthButtons(draft) + '</div><p class="error" role="alert" hidden></p><button class="btn main">' + label + '</button></form>';
  }

  function planScreen() {
    var tasks = Core.workTasks(tomorrow).slice().sort(function (a, b) { return (a.top3Rank || 4) - (b.top3Rank || 4) || a.createdAt - b.createdAt; });
    return '<header class="head"><h1>Plan tomorrow</h1><span class="muted">' + (tasks.length ? duration(Core.plannedMinutes(tomorrow)) + ' planned' : dateText(tomorrow.date)) + '</span></header>' + storageWarning() +
      tasks.map(function (t) {
        return '<button class="plan" data-act="edit-plan" data-id="' + esc(t.id) + '"><span><b>' + esc(t.name) + '</b><small>' + duration(t.plannedMinutes) + (t.tag ? '<span>#' + esc(t.tag) + '</span>' : '') + '</small></span>' +
          (Core.isRank(t.top3Rank) ? '<span class="box top">' + t.top3Rank + '</span>' : '') + '</button>';
      }).join('') +
      '<div class="list-head"><h2>' + (tasks.length ? 'Add a task' : 'What comes first tomorrow?') + '</h2></div>' + taskForm('plan', 'Add to tomorrow');
  }

  function reportScreen() {
    var key = ui.reportKey || day.date;
    var record = key === day.date ? day : store.read(key);
    var r = Core.report(record);
    var first = store.keys()[0] || day.date;
    var streak = store.streak(day.date);
    var longest = Math.max.apply(null, r.blocks.map(function (b) { return b.planned; }).concat(1));
    var html = '<header class="head"><h1>Report</h1><div class="days"><button data-act="day" data-value="-1" aria-label="Day before"' + (key <= first ? ' disabled' : '') + '>‹</button><span>' + dateText(key) + '</span>' +
      '<button data-act="day" data-value="1" aria-label="Next day"' + (key >= day.date ? ' disabled' : '') + '>›</button></div></header>' + storageWarning() +
      '<div class="label" style="margin-top:6px">TOTAL FOCUS</div><div><span class="total">' + duration(r.focus / 60) + '</span>' + (r.planned ? ' <span class="muted">of ' + duration(r.planned) + ' planned</span>' : '') + '</div>';
    if (r.blocks.length) {
      html += '<div class="stats">' + (r.percent === null ? '' : stat(r.percent + '%', 'of plan done')) + stat(r.started + ' of ' + r.blocks.length, 'blocks started') +
        stat(streak === 1 ? '1 day' : streak + ' days', 'Top 3 streak', streak ? 'star' : '') + '</div>' +
        '<section class="card round"><h2 class="label">PLANNED VS DONE</h2>' +
        r.blocks.sort(function (a, b) { return (a.rank || 4) - (b.rank || 4); }).map(function (b) {
          var done = b.focus / 60;
          return '<div class="bar-row"><div><span>' + (b.rank ? '<span class="rank">' + b.rank + '</span>' : '') + esc(b.name) + '</span><span class="amount">' +
            (b.focus < Core.MIN_STARTED ? (key === day.date ? '<span class="muted">not started yet</span>' : '<span style="color:var(--bad)">not started</span>') : Math.floor(done) + 'm / ' + b.planned + 'm') + '</span></div>' +
            '<div class="bar" style="width:' + (b.planned / longest * 100) + '%"><i style="width:' + Math.min(100, b.planned ? done / b.planned * 100 : 100) + '%"></i></div></div>';
        }).join('') + '</section>';
    } else {
      html += '<p class="muted" style="margin:14px 0 20px">' + (key === day.date ? 'Add a task on Today. Your planned and real time show up here.' : 'No tasks on this day.') + '</p>';
    }
    return html + '<button class="btn soft" data-act="backup">Save a backup</button>';
  }

  function stat(value, label, tone) { return '<div><b class="' + (tone || '') + '">' + value + '</b><span class="muted">' + label + '</span></div>'; }

  var CIRCLE = 2 * Math.PI * 138;
  function timerScreen(now) {
    var timer = day.timer;
    var task = Core.findTask(day, timer.taskId) || { name: 'Focus' };
    var ring = '<div class="ring"><svg viewBox="0 0 300 300" aria-hidden="true"><circle cx="150" cy="150" r="138"/><circle id="arc" cx="150" cy="150" r="138"/></svg><div class="clock" id="clock" role="timer"></div></div>';
    if (timer.mode === 'break') {
      var line = REMINDERS[Math.floor((timer.segmentStartedAt || 0) / 60000) % REMINDERS.length];
      var focused = Core.focusSeconds(day, timer.taskId, now);
      var left = Math.ceil((task.plannedMinutes || 0) - focused / 60);
      return '<section class="timer break"><div class="label">BREAK</div><h1>' + Math.round(timer.focusSeconds / 60) + ' min of focus done</h1>' + ring +
        '<div class="next">' + icon(line[1]) + line[0] + '</div><div class="muted" id="ends"></div>' +
        '<div class="pair"><button class="btn" data-act="stop">Skip break</button></div>' +
        '<p class="note">' + (left > 0 ? duration(left) + ' left on ' + esc(task.name) : esc(task.name) + ' is done') + '</p></section>';
    }
    var paused = timer.status === 'paused';
    return '<section class="timer"><div class="label">' + (paused ? 'PAUSED' : 'FOCUS') + '</div><h1>' + star(task) + esc(task.name) + '</h1>' + ring +
      '<div class="next" id="ends"></div><div class="muted">' + (paused ? 'Your time so far is saved' : 'Then a ' + Math.round(timer.breakSeconds / 60) + ' min break') + '</div>' +
      '<div class="pair"><button class="btn main" data-act="' + (paused ? 'resume">Resume' : 'pause">Pause') + '</button><button class="btn" data-act="stop">Stop</button></div>' +
      '<p class="note">' + (isOn('chime') ? 'Keep this screen open to hear the chime.' : 'The chime is off in Settings.') + '<br>Your time is saved even if you leave.</p></section>';
  }

  /* ---------- the clock ---------- */

  var shown = {};
  function tick() {
    var clockEl = document.getElementById('clock');
    if (!clockEl || day.timer.status === 'idle') return;
    var timer = day.timer;
    var now = Date.now();
    var left = Core.remainingAt(timer, now);
    if (shown.el === clockEl && shown.left === left) return;
    shown = { el: clockEl, left: left };
    clockEl.textContent = clock(left);
    var arc = document.getElementById('arc');
    arc.setAttribute('stroke-dasharray', CIRCLE * left / timer.segmentSeconds + ' ' + CIRCLE);
    var ends = document.getElementById('ends');
    ends.textContent = timer.status === 'paused' ? duration(Math.ceil(left / 60)) + ' left' :
      (timer.mode === 'break' ? 'Break ends at ' : 'Ends at ') + clockTime(timer.segmentEndsAt);
  }

  function beat() {
    var now = Date.now();
    if (Core.dateKey(new Date(now)) !== day.date) {
      openDay(now);
      render();
      keepScreenOn();
      return;
    }
    var events = Core.advance(day, now);
    if (!events.length) {
      warmSpeaker(now);
      tick();
      return;
    }
    save();
    var last = events[events.length - 1];
    // Only while it is news: coming back an hour later should not chime
    if (now - last.at < 5000) {
      chime(last.kind);
      els.announce.textContent = last.kind === 'focus' ? 'Focus done. Your break has started.' : 'Break over.';
    }
    render();
    keepScreenOn();
  }

  /* ---------- sound and screen ---------- */

  var audio = null;
  function wakeAudio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!audio) audio = new Ctx();
      if (audio.state !== 'running') audio.resume().catch(function () {});
    } catch (e) { /* no sound: the timer still works */ }
  }

  function chime(kind) {
    if (!isOn('chime')) return;
    if (kind !== 'start' && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    wakeAudio();
    if (!audio) return;
    var tune = CHIMES[kind];
    var length = tune.notes.length * 0.16 + 0.35;
    for (var turn = 0; turn < tune.times; turn++) {
      tune.notes.forEach(function (frequency, i) { note(frequency, tune.volume, 0.05 + turn * length + i * 0.16, 0.22); });
    }
  }

  function note(frequency, volume, delay, seconds) {
    var osc = audio.createOscillator(), gain = audio.createGain();
    var at = audio.currentTime + delay;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  }

  /* A phone can switch its speaker off after minutes of silence, and then the start of the
     next sound is lost. A tone too quiet to hear, just before the end, wakes it in time. */
  var warmedFor = null;
  function warmSpeaker(now) {
    var ends = day.timer.status === 'running' ? day.timer.segmentEndsAt : null;
    if (!ends || warmedFor === ends || ends - now > WARM_UP * 1000 || !isOn('chime')) return;
    warmedFor = ends;
    wakeAudio();
    if (!audio) return;
    var osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.value = 200;
    gain.gain.value = 0.002;
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + WARM_UP + 4);
  }

  var lock = null, asking = false;
  function wantsScreenOn() { return isOn('screen') && day.timer.status === 'running' && document.visibilityState === 'visible'; }
  function keepScreenOn() {
    if (!wantsScreenOn()) {
      if (lock) lock.release().catch(function () {});
      lock = null;
      return;
    }
    if (!navigator.wakeLock || asking || (lock && !lock.released)) return;
    asking = true;
    navigator.wakeLock.request('screen').then(function (granted) {
      asking = false;
      lock = granted;
      if (!wantsScreenOn()) keepScreenOn();
    }, function () { asking = false; /* low battery, or not allowed */ });
  }

  /* ---------- sheets ---------- */

  function openSheet(title, body, data) {
    ui.sheet = data || {};
    els.sheet.innerHTML = '<div class="sheet-head"><h2 id="sheet-title">' + title + '</h2><button class="icon" data-act="close" aria-label="Close">×</button></div>' + body;
    if (!els.sheet.open) els.sheet.showModal();
    els.sheet.scrollTop = 0;
  }
  function closeSheet() { if (els.sheet.open) els.sheet.close(); }

  function editSheet(record, id) {
    var task = Core.findTask(record, id);
    if (!task) return;
    var isPlan = record === tomorrow;
    var rank = Core.isRank(task.top3Rank) ? task.top3Rank : 0;
    ui.drafts.edit = { name: task.name + (task.tag ? ' #' + task.tag : ''), minutes: task.plannedMinutes, other: false };
    openSheet('Edit task', (isPlan ? '' : '<button class="btn main" data-act="start" data-id="' + esc(id) + '" style="margin-bottom:16px">Start focus</button>') +
      taskForm('edit', 'Save').replace('btn main', 'btn').replace('<p class="error"', '<h3 class="sheet-label label">TOP 3</h3><div class="picks" role="group" aria-label="Top 3">' + [1, 2, 3, 0].map(function (n) {
        return '<button type="button" class="pick" data-act="rank" data-value="' + n + '" aria-pressed="' + (n === rank) + '">' + (n || 'None') + '</button>';
      }).join('') + '</div><div class="gap"></div><p class="error"') +
      '<button class="btn danger gap" data-act="delete">Delete task</button>', { record: record, id: id, rank: rank });
  }

  function lengthSheet() {
    var task = Core.nextTask(day, ui.pinnedId, Date.now());
    if (!task) return;
    var current = Core.lengthFor(day, task, Date.now());
    openSheet('Focus and break', '<div class="picks six">' + Core.PRESET_IDS.map(function (id) {
      var p = Core.PRESETS[id];
      return '<button class="pick" data-act="preset" data-value="' + id + '" aria-pressed="' + (current.focus === p.focus) + '">' + p.focus / 60 + ' min<small>' + p.break / 60 + ' min break</small></button>';
    }).join('') + '</div>', { id: task.id });
  }

  function chooseSheet() {
    var now = Date.now();
    var next = Core.nextTask(day, ui.pinnedId, now);
    openSheet('Choose a task', Core.workTasks(day).filter(function (t) { return t !== next && !Core.isDone(day, t, now); }).sort(function (a, b) {
      return (a.top3Rank || 4) - (b.top3Rank || 4);
    }).map(function (t) {
      return '<button class="row" data-act="pin" data-id="' + esc(t.id) + '"><span class="box' + (t.top3Rank ? ' top' : '') + '">' + (t.top3Rank || '') + '</span><span>' + esc(t.name) + '</span><span class="muted">' + duration(t.plannedMinutes) + '</span></button>';
    }).join(''));
  }

  function settingsSheet() {
    var last = Number(getPref('lastBackup'));
    openSheet('Settings',
      toggle('chime', 'Chime', 'Plays when focus or a break ends, while this screen is open') +
      (navigator.wakeLock ? toggle('screen', 'Keep the screen on', 'While the timer is running') : '') +
      '<h3 class="sheet-label label">BACKUP</h3><p class="muted" style="margin:6px 0 0">' + (driveLinked() ? 'Google Drive is linked. ' : 'Your tasks are only on this phone. ') + (last ? 'Last backup: ' + dateText(Core.dateKey(new Date(last))) + '.' : 'No backup yet.') + '</p>' +
      '<div class="stack"><button class="btn soft" data-act="backup">Save a backup</button><button class="btn soft" data-act="restore">Restore a backup</button>' +
      (Drive.available ? '<button class="btn soft" data-act="drive">Google Drive</button>' : '') + '</div>' +
      (installed ? '' : '<h3 class="sheet-label label">HOME SCREEN</h3><div class="stack"><button class="btn soft" data-act="install">Add to Home Screen</button></div>') +
      '<div class="stack"><a class="link" href="/privacy" target="_blank" rel="noopener" style="text-align:center;padding-top:10px">Privacy</a></div>');
  }

  function toggle(name, title, detail) {
    return '<button class="switch" role="switch" aria-checked="' + isOn(name) + '" data-act="toggle" data-value="' + name + '"><span>' + title + '<small>' + detail + '</small></span><i></i></button>';
  }

  /* ---------- installing ---------- */

  function showInstallFirst() {
    return !installed && (apple || insideApp) && getPref('install') !== 'later' && !Core.workTasks(day).length;
  }

  function installScreen(first) {
    var later = first ? '<button class="link" data-act="install-later">Use it in the browser for now</button>' : '';
    if (insideApp) {
      var browser = apple ? 'Safari' : 'Chrome';
      return '<div class="install">' + (first ? '<img src="/app/icons/icon-192.png" alt="">' : '') + '<h1>Open this page in ' + browser + '</h1>' +
        '<p class="lead">You are inside another app, and TimeBlocks can\'t be added to your Home Screen from here.</p>' +
        '<ol class="steps"><li class="step"><span class="num">1</span><span>Copy the link</span></li><li class="step"><span class="num">2</span><span>Open ' + browser + ' and paste it</span></li></ol>' +
        '<button class="btn main" data-act="copy">Copy link</button>' + later + '</div>';
    }
    var steps = apple ? [
      [/CriOS|FxiOS|EdgiOS/.test(ua) ? 'Tap Share in your browser' : 'Tap Share in Safari', 'If you don\'t see it, tap ••• first', 'share'],
      ['Scroll down and tap Add to Home Screen', '', 'plus'],
      ['Open TimeBlocks from your Home Screen and add your first task', '', '']
    ] : [
      ['Open your browser\'s menu', 'In Chrome it is ⋮ at the top', ''],
      ['Tap Add to Home screen, then Install', '', 'plus'],
      ['Open TimeBlocks from your Home Screen', '', '']
    ];
    return '<div class="install">' + (first ? '<img src="/app/icons/icon-192.png" alt="">' : '') + '<h1>Add TimeBlocks to your Home Screen</h1>' +
      '<p class="lead">It opens like an app, works offline and keeps your data safer.</p><ol class="steps">' + steps.map(function (s, i) {
        return '<li class="step"><span class="num">' + (i + 1) + '</span><span>' + s[0] + (s[1] ? '<small>' + s[1] + '</small>' : '') + '</span>' + (s[2] ? icon(s[2], 28) : '') + '</li>';
      }).join('') + '</ol><p class="muted">Free. No account. Your tasks stay on this phone.</p>' + later + '</div>';
  }

  function install() {
    if (!installPrompt) {
      openSheet('Home Screen', installScreen(false) +
        (Core.workTasks(day).length && apple && !insideApp ? '<p class="muted gap">Tasks you added here don\'t move into the Home Screen app by themselves. Save a backup first, then restore it there.</p>' : ''));
      return;
    }
    var prompt = installPrompt;
    installPrompt = null; // it can be shown once
    prompt.prompt();
    prompt.userChoice.then(render, render);
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    installPrompt = event;
    if (day && !typing()) render();
  });
  window.addEventListener('appinstalled', function () {
    installPrompt = null;
    setPref('install', 'later');
    if (!typing()) render();
  });

  /* ---------- backup ---------- */

  function backup() {
    var now = new Date();
    var built = Backup.build(window.localStorage, VERSION, now);
    if (!built.ok) { toast(built.message); return; }
    function done(text) {
      setPref('lastBackup', String(now.getTime()));
      closeSheet();
      render();
      toast(text);
    }
    function download() {
      var link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([built.text], { type: 'application/json' }));
      link.download = built.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 60000);
      done('Backup saved to your downloads. Keep a copy somewhere else too.');
    }
    // Android's share menu refuses .json, so the same text goes out as .txt there
    var file = [[built.name, 'application/json'], [built.name.replace(/json$/, 'txt'), 'text/plain']].map(function (f) {
      return new File([built.text], f[0], { type: f[1] });
    }).filter(function (f) { return navigator.canShare && navigator.canShare({ files: [f] }); })[0];
    if (!file) { download(); return; }
    navigator.share({ files: [file] }).then(function () { done('Backup saved'); }, function (e) {
      if (e && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return; // closed, or already open
      download();
    });
  }

  /* ---------- Google Drive ---------- */

  function driveLinked() { return Drive.available && getPref('drive') !== null; }

  function phoneId() {
    var id = getPref('phoneId');
    if (!id) {
      id = Math.random().toString(36).slice(2, 12);
      setPref('phoneId', id);
    }
    return id;
  }

  function driveSheet() {
    var linked = driveLinked();
    var last = Number(getPref('driveBackup'));
    var email = getPref('drive');
    Drive.load().catch(function (e) { toast(e.message); });
    openSheet('Google Drive', linked ?
      '<p>Linked' + (email ? ' to ' + esc(email) : '') + '</p><p class="muted">' + (last ? 'Last backup: ' + dateText(Core.dateKey(new Date(last))) + '.' : 'No backup from this phone yet.') + ' TimeBlocks reminds you once a week.</p>' +
      '<div class="stack"><button class="btn main" data-act="drive-save">Back up now</button><button class="btn soft" data-act="drive-list">Restore from Google Drive</button></div>' +
      '<button class="link" data-act="drive-unlink" style="margin-top:10px">Unlink</button>' :
      '<p>Keep your backups in your own Google Drive, so a lost phone doesn\'t mean lost tasks.</p>' +
      '<p class="muted gap">TimeBlocks can only see the files it makes there. It can\'t open anything else in your Drive.</p>' +
      '<div class="stack"><button class="btn main" data-act="drive-link">Connect Google Drive</button></div>');
  }

  /* Signs in and runs the job, with the tapped button showing that it is working. */
  function withDrive(button, busyText, job) {
    var text = button.textContent;
    button.disabled = true;
    button.textContent = busyText;
    Drive.signIn(getPref('drive')).then(job).catch(function (e) {
      if (!e.closed) toast(e.message || 'Something went wrong with Google Drive. Try again.');
    }).then(function () {
      button.disabled = false;
      button.textContent = text;
    });
  }

  function driveSave() {
    var now = new Date();
    var built = Backup.build(window.localStorage, VERSION, now);
    if (!built.ok) throw new Error(built.message);
    if (!Backup.validate(built.text).days) throw new Error('There are no tasks to back up yet.');
    return Drive.save(built.name, built.text, phoneId()).then(function () {
      setPref('lastBackup', String(now.getTime()));
      setPref('driveBackup', String(now.getTime()));
      closeSheet();
      if (day.timer.status === 'idle') render();
      toast('Backup saved to Google Drive');
    });
  }

  function driveList() {
    return Drive.list().then(function (files) {
      if (!files.length) { toast('There are no TimeBlocks backups in this Google Drive.'); return; }
      openSheet('Restore from Google Drive', files.map(function (f) {
        var at = new Date(f.modifiedTime);
        var here = f.appProperties && f.appProperties.phone === phoneId();
        return '<button class="row" data-act="drive-read" data-id="' + esc(f.id) + '"><span class="box">↓</span><span>' + dateText(Core.dateKey(at)) + ' ' + at.getFullYear() + ', ' + clockTime(at.getTime()) + '</span><span class="muted">' + (here ? 'This phone' : 'Another phone') + '</span></button>';
      }).join(''));
    });
  }

  var picker = document.createElement('input');
  picker.type = 'file';
  picker.addEventListener('change', function () {
    var file = picker.files[0];
    picker.value = '';
    if (!file) return;
    if (file.size > Backup.MAX_BYTES) { toast(Backup.MESSAGES.too_large); return; }
    file.text().then(askRestore, function () { toast('This file can\'t be read. Nothing was changed.'); });
  });

  function askRestore(text) {
    var checked = Backup.validate(text);
    if (!checked.ok) { toast(checked.message); return; }
    openSheet('Restore a backup', '<p>' + esc(Backup.question(checked)) + '</p><p class="muted gap">It does not merge the two. What is on this phone now is removed.</p>' +
      '<div class="stack"><button class="btn main" data-act="restore-now">Replace my data</button><button class="btn soft" data-act="close">Cancel</button></div>', { data: checked.data });
  }

  function restore(data) {
    var result = Backup.apply(window.localStorage, data);
    closeSheet();
    ui.pinnedId = ui.reportKey = null;
    day = null;
    openDay(Date.now());
    render();
    keepScreenOn();
    toast(result.ok ? 'Backup restored' : result.rolledBack ? 'The backup could not be restored. Nothing was changed.' : 'The backup could not be restored, and some data may be missing. Restore it again.');
  }

  /* ---------- messages ---------- */

  var toastTimer, undo = null;
  function toast(text, undoWith) {
    clearTimeout(toastTimer);
    undo = undoWith || null;
    els.toast.innerHTML = '<span>' + esc(text) + '</span>' + (undo ? '<button data-act="undo">Undo</button>' : '');
    // A sheet covers everything outside it, so the message goes inside while one is open
    (els.sheet.open ? els.sheet : document.body).appendChild(els.toast);
    toastTimer = setTimeout(hideToast, undo ? 8000 : 5000);
  }
  function hideToast() { undo = null; els.toast.textContent = ''; }

  /* ---------- actions ---------- */

  function typing() {
    var el = document.activeElement;
    return !!el && el.tagName === 'INPUT';
  }

  function knownTags() {
    return Tags.collectTags(store.keys().map(store.read));
  }

  function submit(form) {
    var which = form.dataset.form;
    var draft = ui.drafts[which];
    var error = form.querySelector('.error');
    var parsed = Tags.parseTrailingTag(draft.name);
    var minutes = Math.round(Number(draft.minutes));
    var problem = !parsed.name ? 'Write what you want to work on.' : !(minutes >= 5 && minutes <= 720) ? 'Choose between 5 and 720 minutes.' : '';
    var tag = '';
    if (!problem && parsed.tag) {
      var resolved = Tags.resolveTag(parsed.tag, knownTags());
      if (resolved.isNew && resolved.atLimit) problem = 'You already have ' + Tags.MAX_TAGS + ' tags. Use one of them, or leave the tag out.';
      tag = resolved.tag;
    }
    error.textContent = problem;
    error.hidden = !problem;
    if (problem) { form.elements[/^Choose/.test(problem) ? 'minutes' : 'name'].focus(); return; }

    var now = Date.now();
    var fields = { name: parsed.name, minutes: minutes, tag: tag };
    var record = which === 'edit' ? ui.sheet.record : which === 'plan' ? tomorrow : day;
    if (which === 'edit') {
      fields.rank = ui.sheet.rank || null;
      Core.editTask(record, ui.sheet.id, fields, now);
    } else {
      Core.addTask(record, fields, now);
      ui.drafts[which] = newDraft();
    }
    save(record);
    closeSheet();
    if (document.activeElement) document.activeElement.blur();
    render();
    if (installed && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  function start(id) {
    var task = Core.findTask(day, id);
    if (!task) return;
    ui.pinnedId = null;
    closeSheet();
    if (Core.isDone(day, task, Date.now()) && day.manualChipTaskId !== id) Core.choosePreset(day, id, '15-3'); // a little more on a finished task
    Core.begin(day, task, Date.now());
    save();
    wakeAudio();
    chime('start');
    hideToast();
    render();
    window.scrollTo(0, 0);
    keepScreenOn();
  }

  var ACTIONS = {
    tab: function (value) {
      ui.tab = value;
      ui.reportKey = null;
      render();
      window.scrollTo(0, 0);
    },
    start: function (value, id) { start(id); },
    pause: function () { Core.pause(day, Date.now()); save(); render(); keepScreenOn(); },
    resume: function () { Core.resume(day, Date.now()); wakeAudio(); save(); render(); keepScreenOn(); },
    stop: function () {
      var wasFocus = day.timer.mode === 'focus';
      var spent = Core.elapsedAt(day.timer, Date.now());
      Core.stop(day, Date.now());
      save();
      render();
      keepScreenOn();
      if (wasFocus && spent >= 60) toast(duration(Math.floor(spent / 60)) + ' of focus saved');
    },
    add: function () { openSheet('Add a task', taskForm('today', 'Add task')); els.sheet.querySelector('input').focus(); },
    edit: function (value, id) { editSheet(day, id); },
    'edit-plan': function (value, id) { editSheet(tomorrow, id); },
    choose: chooseSheet,
    pin: function (value, id) { ui.pinnedId = id; save(); closeSheet(); render(); window.scrollTo(0, 0); },
    lengths: lengthSheet,
    preset: function (value) { Core.choosePreset(day, ui.sheet.id, value); save(); closeSheet(); render(); },
    minutes: function (value, id, button) { pickLength(button, Number(value), false); },
    other: function (value, id, button) { pickLength(button, null, true); },
    rank: function (value, id, button) {
      ui.sheet.rank = Number(value);
      button.parentNode.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
    },
    'delete': function () {
      var record = ui.sheet.record;
      var before = JSON.stringify(record);
      Core.removeTask(record, ui.sheet.id);
      save(record);
      closeSheet();
      render();
      toast('Task deleted', function () {
        try { localStorage.setItem('day-timer:' + record.date, before); } catch (e) { return; }
        openDay(Date.now());
        render();
      });
    },
    undo: function () { var back = undo; hideToast(); if (back) back(); },
    day: function (value) { ui.reportKey = Core.shiftKey(ui.reportKey || day.date, Number(value)); render(); },
    settings: settingsSheet,
    toggle: function (value, id, button) {
      setPref(value, isOn(value) ? 'off' : 'on');
      button.setAttribute('aria-checked', String(isOn(value)));
      if (value === 'chime' && isOn('chime')) { wakeAudio(); chime('break'); }
    },
    backup: backup,
    'backup-later': function () { setPref('backupAsk', String(Date.now())); render(); },
    restore: function () { picker.click(); },
    'restore-now': function () { restore(ui.sheet.data); },
    drive: driveSheet,
    'drive-link': function (value, id, button) {
      withDrive(button, 'Connecting', function () {
        return Drive.account().catch(function () { return ''; }).then(function (email) {
          setPref('drive', email);
          driveSheet();
          toast('Google Drive is linked');
        });
      });
    },
    'drive-save': function (value, id, button) { withDrive(button, 'Backing up', driveSave); },
    'drive-list': function (value, id, button) { withDrive(button, 'Looking', driveList); },
    'drive-read': function (value, id, button) {
      withDrive(button.lastElementChild, 'Opening', function () { return Drive.read(id).then(askRestore); });
    },
    'drive-unlink': function () {
      Drive.forget();
      try { localStorage.removeItem(PREFIX + 'drive'); } catch (e) { return; }
      closeSheet();
      render();
      toast('Google Drive is unlinked. Your backups stay in your Drive.');
    },
    install: install,
    'install-later': function () { setPref('install', 'later'); render(); },
    copy: function (value, id, button) {
      var link = 'https://timeblocks.in/app';
      function manual() { button.textContent = 'timeblocks.in/app'; }
      if (!navigator.clipboard) { manual(); return; }
      navigator.clipboard.writeText(link).then(function () { button.textContent = 'Link copied'; }, manual);
    },
    close: closeSheet
  };

  function pickLength(button, minutes, other) {
    var form = button.closest('form');
    var draft = ui.drafts[form.dataset.form];
    if (minutes) draft.minutes = minutes;
    draft.other = other;
    var box = form.querySelector('[data-lengths]');
    box.innerHTML = lengthButtons(draft);
    var target = box.querySelector(other ? 'input' : '[aria-pressed=true]');
    target.focus();
    if (other) target.select();
  }

  document.addEventListener('pointerup', function () { if (audio) wakeAudio(); }); // after a call or another app's sound
  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-act]');
    if (button) ACTIONS[button.dataset.act](button.dataset.value, button.dataset.id, button);
    else if (event.target === els.sheet) closeSheet(); // the area around the sheet
  });
  document.addEventListener('input', function (event) {
    var form = event.target.closest('form');
    if (form) ui.drafts[form.dataset.form][event.target.name] = event.target.value;
  });
  document.addEventListener('submit', function (event) {
    event.preventDefault();
    submit(event.target);
  });
  els.sheet.addEventListener('close', function () {
    document.body.appendChild(els.toast);
    els.sheet.innerHTML = '';
    ui.sheet = null;
  });

  /* Coming back to the app: storage is the truth, another tab may have changed it. */
  function comeBack() {
    if (document.visibilityState !== 'visible') { keepScreenOn(); return; }
    if (!ui.saveFailed) openDay(Date.now());
    var before = day.timer.status + day.timer.mode;
    beat();
    if (audio) wakeAudio();
    if (!typing() && !els.sheet.open && before === day.timer.status + day.timer.mode) render();
    keepScreenOn();
  }
  document.addEventListener('visibilitychange', comeBack);
  window.addEventListener('pageshow', function (event) { if (event.persisted) comeBack(); });
  window.addEventListener('storage', function (event) {
    if (event.key && event.key.indexOf('day-timer:') !== 0) return;
    if (els.sheet.open) closeSheet();
    openDay(Date.now());
    render();
    keepScreenOn();
  });

  openDay(Date.now());
  if (Core.advance(day, Date.now()).length) save();
  render();
  keepScreenOn();
  setInterval(beat, 250);

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app-sw.js', { scope: '/app' }).catch(function () { /* works online only */ });
})();

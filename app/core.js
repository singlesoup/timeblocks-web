/* The phone app's data and timer. No DOM in here: storage and the clock are passed in.
   A day is saved in the same shape as in the Windows app, so a backup made on one opens
   on the other. */
(function (global) {
  'use strict';

  var PRESETS = {
    '5-1': { focus: 300, break: 60 },
    '10-2': { focus: 600, break: 120 },
    '15-3': { focus: 900, break: 180 },
    '25-5': { focus: 1500, break: 300 },
    '30-5': { focus: 1800, break: 300 },
    '60-10': { focus: 3600, break: 600 }
  };
  var PRESET_IDS = Object.keys(PRESETS); // shortest first
  var DEFAULT_PRESET = '30-5';
  var MIN_STARTED = 60; // seconds of focus before a task counts as started
  var MAX_NAME = 80;
  var DAY_PREFIX = 'day-timer:';
  var DAY_KEY = /^day-timer:(\d{4}-\d{2}-\d{2})$/;

  function isNumber(n) { return typeof n === 'number' && isFinite(n); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isRank(n) { return n === 1 || n === 2 || n === 3; }

  function dateKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function keyToDate(key) {
    var p = key.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function shiftKey(key, days) {
    var d = keyToDate(key);
    d.setDate(d.getDate() + days);
    return dateKey(d);
  }

  /* ---------- one day's record ---------- */

  function freshTimer(presetId) {
    var preset = PRESETS[presetId];
    return {
      mode: 'focus', status: 'idle', taskId: null, remaining: preset.focus,
      segmentEndsAt: null, segmentStartedAt: null, pauses: null,
      segmentSeconds: preset.focus, focusSeconds: preset.focus, breakSeconds: preset.break
    };
  }

  function freshDay(key) {
    return {
      date: key, preset: DEFAULT_PRESET, defaultPreset: DEFAULT_PRESET, tasks: [], sessions: [],
      timer: freshTimer(DEFAULT_PRESET), remark: '', selectedTaskId: null, manualChipTaskId: null,
      justFinishedTaskId: null, cancelledLeftovers: {}
    };
  }

  /* Fills what is missing and keeps every field this version doesn't know. */
  function normalizeDay(raw, key) {
    var day = freshDay(key);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return day;
    Object.keys(raw).forEach(function (name) { day[name] = raw[name]; });
    day.date = key;
    if (!PRESETS[day.preset]) day.preset = DEFAULT_PRESET;
    if (!PRESETS[day.defaultPreset]) day.defaultPreset = DEFAULT_PRESET;
    if (!Array.isArray(day.tasks)) day.tasks = [];
    if (!Array.isArray(day.sessions)) day.sessions = [];
    if (!day.cancelledLeftovers || typeof day.cancelledLeftovers !== 'object') day.cancelledLeftovers = {};
    var timer = raw.timer && typeof raw.timer === 'object' ? raw.timer : {};
    var clean = freshTimer(day.preset);
    if (timer.mode === 'break') clean.mode = 'break';
    if (timer.status === 'running' || timer.status === 'paused') clean.status = timer.status;
    clean.taskId = timer.taskId || null;
    ['remaining', 'segmentEndsAt', 'segmentStartedAt', 'segmentSeconds', 'focusSeconds', 'breakSeconds'].forEach(function (name) {
      if (isNumber(timer[name])) clean[name] = timer[name];
    });
    if (Array.isArray(timer.pauses)) clean.pauses = timer.pauses;
    if (clean.status === 'running' && clean.segmentEndsAt === null) clean.status = 'idle';
    day.timer = clean;
    return day;
  }

  function workTasks(day) {
    return day.tasks.filter(function (t) { return t && t.kind === 'work'; });
  }

  /* ---------- timer ---------- */

  function remainingAt(timer, now) {
    if (timer.status !== 'running' || timer.segmentEndsAt === null) return timer.remaining;
    // Capped, so a phone clock that is moved back can't add time
    return Math.max(0, Math.min(timer.segmentSeconds, Math.ceil((timer.segmentEndsAt - now) / 1000)));
  }

  function elapsedAt(timer, now) {
    if (timer.status === 'idle') return 0;
    return Math.max(0, Math.round(timer.segmentSeconds - remainingAt(timer, now)));
  }

  function openPauseStart(pauses) {
    var last = Array.isArray(pauses) && pauses.length ? pauses[pauses.length - 1] : null;
    return last && isNumber(last.from) && last.to == null ? last.from : null;
  }

  /* When the logged part started and was paused, or null when that isn't known. */
  function sessionTimes(startedAt, pauses, at) {
    if (!isNumber(startedAt) || !Array.isArray(pauses) || startedAt >= at) return null;
    var out = [];
    pauses.forEach(function (p) {
      if (!p || !isNumber(p.from)) return;
      var from = Math.max(p.from, startedAt);
      var to = Math.min(p.to == null ? at : p.to, at);
      if (to > from) out.push({ from: from, to: to });
    });
    return out.length ? { startedAt: startedAt, pauses: out } : { startedAt: startedAt };
  }

  function newId(prefix, now) {
    return prefix + now.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function logSession(day, seconds, at, now) {
    var spent = Math.round(seconds);
    if (spent < 1) return;
    var timer = day.timer;
    var task = findTask(day, timer.taskId);
    var session = {
      id: newId('ses-', now), taskId: timer.taskId, name: task ? task.name : '',
      mode: timer.mode, seconds: spent, at: at
    };
    var times = sessionTimes(timer.segmentStartedAt, timer.pauses, at);
    if (times) {
      session.startedAt = times.startedAt;
      if (times.pauses) session.pauses = times.pauses;
    }
    day.sessions.push(session);
    if (timer.mode === 'focus') {
      delete day.cancelledLeftovers[timer.taskId];
      if (day.manualChipTaskId === timer.taskId) day.manualChipTaskId = null;
    }
  }

  function findTask(day, id) {
    return day.tasks.filter(function (t) { return t && t.id === id; })[0] || null;
  }

  function focusSeconds(day, taskId, now) {
    var total = day.sessions.reduce(function (sum, s) {
      return s && s.taskId === taskId && s.mode === 'focus' && isNumber(s.seconds) ? sum + s.seconds : sum;
    }, 0);
    if (day.timer.status !== 'idle' && day.timer.mode === 'focus' && day.timer.taskId === taskId) total += elapsedAt(day.timer, now);
    return total;
  }

  function isDone(day, task, now) {
    return isNumber(task.plannedMinutes) && focusSeconds(day, task.id, now) >= task.plannedMinutes * 60;
  }

  /* The length that suits a task: its planned time, or the closest one that fits.
     Rounds up only when that adds 5 minutes or a fifth of the plan at most. */
  function presetForMinutes(minutes) {
    var below = PRESET_IDS[0];
    for (var i = 0; i < PRESET_IDS.length; i++) {
      var length = PRESETS[PRESET_IDS[i]].focus / 60;
      if (length === minutes) return PRESET_IDS[i];
      if (length < minutes) below = PRESET_IDS[i];
      else return length - minutes <= Math.max(5, 0.2 * minutes) + 1e-9 && minutes >= 5 ? PRESET_IDS[i] : below;
    }
    return below;
  }

  function closestPreset(minutes) {
    return PRESET_IDS.reduce(function (best, id) {
      return Math.abs(PRESETS[id].focus / 60 - minutes) < Math.abs(PRESETS[best].focus / 60 - minutes) ? id : best;
    });
  }

  /* { preset, focus, break } in seconds for the next block of this task. */
  function lengthFor(day, task, now) {
    if (day.manualChipTaskId === task.id) return lengthOf(day.preset);
    var focused = focusSeconds(day, task.id, now);
    var left = Math.round((task.plannedMinutes || 0) * 60 - focused);
    if (focused > 0 && left >= 300 && !day.cancelledLeftovers[task.id]) {
      var run = Math.min(left, 3600);
      var id = closestPreset(run / 60);
      return { preset: id, focus: run, break: PRESETS[id].break };
    }
    return lengthOf(presetForMinutes(task.plannedMinutes || 5));
  }

  function lengthOf(id) {
    return { preset: id, focus: PRESETS[id].focus, break: PRESETS[id].break };
  }

  /* Next up: a task already started, then the Top 3 in order, then the oldest. */
  function nextTask(day, pinnedId, now) {
    var open = workTasks(day).filter(function (t) { return !isDone(day, t, now); });
    var pinned = open.filter(function (t) { return t.id === pinnedId; })[0];
    if (pinned) return pinned;
    function order(t) {
      return [focusSeconds(day, t.id, now) > 0 ? 0 : 1, isRank(t.top3Rank) ? t.top3Rank : 4, isNumber(t.createdAt) ? t.createdAt : Infinity];
    }
    return open.sort(function (a, b) {
      var x = order(a), y = order(b);
      return x[0] - y[0] || x[1] - y[1] || (x[2] === y[2] ? 0 : x[2] - y[2]);
    })[0] || null;
  }

  function goIdle(day) {
    day.timer = freshTimer(day.preset);
    day.timer.taskId = day.selectedTaskId;
  }

  function begin(day, task, now) {
    var length = lengthFor(day, task, now);
    day.preset = length.preset;
    day.selectedTaskId = task.id;
    day.justFinishedTaskId = null;
    day.timer = {
      mode: 'focus', status: 'running', taskId: task.id, remaining: length.focus,
      segmentEndsAt: now + length.focus * 1000, segmentStartedAt: now, pauses: [],
      segmentSeconds: length.focus, focusSeconds: length.focus, breakSeconds: length.break
    };
  }

  function pause(day, now) {
    var timer = day.timer;
    if (timer.status !== 'running') return;
    timer.remaining = remainingAt(timer, now);
    timer.segmentEndsAt = null;
    timer.status = 'paused';
    if (Array.isArray(timer.pauses)) timer.pauses = timer.pauses.concat([{ from: now }]);
  }

  function resume(day, now) {
    var timer = day.timer;
    if (timer.status !== 'paused') return;
    var from = openPauseStart(timer.pauses);
    if (from !== null) timer.pauses = timer.pauses.slice(0, -1).concat([{ from: from, to: now }]);
    timer.segmentEndsAt = now + timer.remaining * 1000;
    timer.status = 'running';
  }

  /* Ends the block now and saves the time spent so far. */
  function stop(day, now) {
    var timer = day.timer;
    if (timer.status === 'idle') return;
    var at = now;
    var pausedAt = timer.status === 'paused' ? openPauseStart(timer.pauses) : null;
    if (pausedAt !== null) {
      timer.pauses = timer.pauses.slice(0, -1);
      at = pausedAt;
    }
    logSession(day, elapsedAt(timer, now), at, now);
    goIdle(day);
  }

  /* Moves on when a block is over, also when the phone slept through its end.
     Returns what happened, oldest first: [{ kind: 'focus' | 'break', at }]. */
  function advance(day, now) {
    var done = [];
    var timer = day.timer;
    if (timer.status === 'running' && timer.mode === 'focus' && now >= timer.segmentEndsAt) {
      var focusEnd = timer.segmentEndsAt;
      logSession(day, timer.segmentSeconds, focusEnd, now);
      day.justFinishedTaskId = timer.taskId;
      done.push({ kind: 'focus', at: focusEnd });
      timer.mode = 'break';
      timer.segmentSeconds = timer.remaining = timer.breakSeconds;
      timer.segmentStartedAt = focusEnd;
      timer.pauses = [];
      timer.segmentEndsAt = focusEnd + timer.breakSeconds * 1000;
    }
    if (timer.status === 'running' && timer.mode === 'break' && now >= timer.segmentEndsAt) {
      done.push({ kind: 'break', at: timer.segmentEndsAt });
      logSession(day, timer.segmentSeconds, timer.segmentEndsAt, now);
      goIdle(day);
    }
    return done;
  }

  /* ---------- tasks ---------- */

  /* The first three tasks of a day become its Top 3, unless the ranks were changed. */
  function giveRank(day, task) {
    var others = workTasks(day).filter(function (t) { return t !== task; })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
    if (others.length < 3 && others.every(function (t, i) { return t.top3Rank === i + 1; })) task.top3Rank = others.length + 1;
  }

  function addTask(day, fields, now) {
    var task = {
      id: newId('task-', now), kind: 'work', name: fields.name.slice(0, MAX_NAME),
      plannedMinutes: fields.minutes, windowStart: null, windowEnd: null, createdAt: now
    };
    while (findTask(day, task.id)) task.id += 'x';
    if (fields.tag) task.tag = fields.tag;
    day.tasks.push(task);
    giveRank(day, task);
    if (!day.selectedTaskId) day.selectedTaskId = task.id;
    return task;
  }

  /* A rank held by another task is swapped with it. */
  function setRank(day, task, rank, now) {
    var before = isRank(task.top3Rank) ? task.top3Rank : null;
    if (before === rank) return;
    var holder = rank ? workTasks(day).filter(function (t) { return t !== task && t.top3Rank === rank; })[0] : null;
    if (holder) {
      if (before) holder.top3Rank = before; else delete holder.top3Rank;
      holder.updatedAt = now;
    }
    if (rank) task.top3Rank = rank; else delete task.top3Rank;
    task.updatedAt = now;
  }

  function editTask(day, id, fields, now) {
    var task = findTask(day, id);
    if (!task) return;
    task.name = fields.name.slice(0, MAX_NAME);
    task.plannedMinutes = fields.minutes;
    if (fields.tag) task.tag = fields.tag; else delete task.tag;
    task.updatedAt = now;
    setRank(day, task, fields.rank, now);
  }

  /* Its saved focus time stays in the day's total. */
  function removeTask(day, id) {
    day.tasks = day.tasks.filter(function (t) { return !t || t.id !== id; });
    if (day.selectedTaskId === id) day.selectedTaskId = null;
    if (day.manualChipTaskId === id) day.manualChipTaskId = null;
    if (day.timer.status === 'idle') day.timer.taskId = day.selectedTaskId;
  }

  function choosePreset(day, taskId, presetId) {
    day.preset = presetId;
    day.presetChosen = true;
    day.manualChipTaskId = taskId;
    day.cancelledLeftovers[taskId] = true;
  }

  function plannedMinutes(day) {
    return workTasks(day).reduce(function (sum, t) { return sum + (t.plannedMinutes >= 1 ? t.plannedMinutes : 0); }, 0);
  }

  /* ---------- report ---------- */

  function report(day) {
    var got = 0;
    var blocks = workTasks(day).map(function (t) {
      var planned = t.plannedMinutes >= 1 ? t.plannedMinutes : 0;
      var focus = focusSeconds(day, t.id, 0);
      got += Math.min(focus, planned * 60);
      return { id: t.id, name: t.name, planned: planned, focus: focus, rank: isRank(t.top3Rank) ? t.top3Rank : 0 };
    });
    var planned = plannedMinutes(day);
    return {
      focus: day.sessions.reduce(function (sum, s) { return s && s.mode === 'focus' && isNumber(s.seconds) ? sum + s.seconds : sum; }, 0),
      planned: planned,
      percent: planned ? Math.floor(got * 100 / (planned * 60) + 0.5) : null,
      started: blocks.filter(function (b) { return b.focus >= MIN_STARTED; }).length,
      blocks: blocks
    };
  }

  /* True when every Top 3 task got its planned time. Without a Top 3, every planned task. */
  function top3Met(day) {
    var tasks = workTasks(day);
    var top = tasks.filter(function (t) { return isRank(t.top3Rank); });
    var set = top.length ? top : tasks.filter(function (t) { return t.plannedMinutes >= 1; });
    return set.length > 0 && set.every(function (t) { return t.plannedMinutes >= 1 && isDone(day, t, 0); });
  }

  /* ---------- storage ---------- */

  function createStore(storage) {
    function read(key) {
      try {
        return normalizeDay(JSON.parse(storage.getItem(DAY_PREFIX + key)), key);
      } catch (e) {
        return freshDay(key);
      }
    }

    function write(day) {
      try {
        storage.setItem(DAY_PREFIX + day.date, JSON.stringify(day));
        return true;
      } catch (e) {
        return false; // full, or blocked
      }
    }

    function keys() {
      var out = [];
      for (var i = 0; i < storage.length; i++) {
        var match = DAY_KEY.exec(storage.key(i) || '');
        if (match) out.push(match[1]);
      }
      return out.sort();
    }

    /* A timer left on when its day ended is closed, with its time saved on that day. */
    function settlePast(today, now) {
      var closed = false;
      keys().forEach(function (key) {
        if (key >= today) return;
        var day = read(key);
        if (day.timer.status === 'idle') return;
        advance(day, now);
        stop(day, now);
        write(day);
        closed = true;
      });
      return closed;
    }

    function streak(today) {
      var key = top3Met(read(today)) ? today : shiftKey(today, -1);
      var n = 0;
      while (n < 3660 && top3Met(read(key))) {
        n++;
        key = shiftKey(key, -1);
      }
      return n;
    }

    return { read: read, write: write, keys: keys, settlePast: settlePast, streak: streak };
  }

  var api = {
    PRESETS: PRESETS, PRESET_IDS: PRESET_IDS, MAX_NAME: MAX_NAME, MIN_STARTED: MIN_STARTED,
    dateKey: dateKey, keyToDate: keyToDate, shiftKey: shiftKey, isRank: isRank,
    freshDay: freshDay, workTasks: workTasks, findTask: findTask, focusSeconds: focusSeconds, isDone: isDone,
    lengthFor: lengthFor, nextTask: nextTask, remainingAt: remainingAt, elapsedAt: elapsedAt,
    begin: begin, pause: pause, resume: resume, stop: stop, advance: advance,
    addTask: addTask, editTask: editTask, removeTask: removeTask, setRank: setRank, choosePreset: choosePreset,
    plannedMinutes: plannedMinutes, report: report, createStore: createStore
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (global) global.TimeBlocksCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

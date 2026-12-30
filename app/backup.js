(function (global) {
  "use strict";

  /* Back up and restore. Pure logic: no DOM. Everything that touches storage
     takes the storage object as an argument, so tests can pass a fake. */

  var FORMAT = "timeblocks-backup";
  var FORMAT_VERSION = 1;
  var MAX_BYTES = 20 * 1024 * 1024;

  /* Every key a backup holds. A new key must be added here (the test reads the
     sources), and then older versions refuse the file rather than drop it. The
     licence, the Pro test switch and the seed tool's copy are not listed, so
     they are never saved, removed or written. */
  var KEYS = [
    "timeblocks.settings.v1",
    "timeblocks.reminderState.v1",
    "timeblocks.onboarding.v1",
    "timeblocks.hideTaskName.v1",
    "timeblocks.liveProgressAnim.v1",
    "timeblocks:reminder",
    "timeblocks:reco-prefs",
    "timeblocks:reco-stats",
    "timeblocks:top3-hint-dismissed",
    "timeblocks:reports-seen",
    "timeblocks:reports-nudge",
    "timeblocks:day-ask",
    "timeblocks:start-suggest"
  ];
  var DAY_KEY = /^day-timer:(\d{4}-\d{2}-\d{2})$/;
  var ENERGY_KEY = /^timeblocks:reco-energy:\d{4}-\d{2}-\d{2}$/;

  var MESSAGES = {
    too_large: "This file is too large to be a TimeBlocks backup. Nothing was changed.",
    not_json: "This file is not a TimeBlocks backup, or it is incomplete. Nothing was changed.",
    foreign: "This file is not a TimeBlocks backup. Nothing was changed.",
    newer: "This backup was made by a newer version of TimeBlocks. Nothing was changed.",
    empty: "This backup holds no data. Nothing was changed.",
    unknown_key: "This backup holds something TimeBlocks does not recognise. Nothing was changed.",
    bad_day: "A day in this backup cannot be read. Nothing was changed.",
    storage: "TimeBlocks could not read its data on this device."
  };

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function isBackupKey(key) {
    return KEYS.indexOf(key) !== -1 || DAY_KEY.test(key) || ENERGY_KEY.test(key);
  }

  function listOfObjects(value) {
    return value === undefined || (Array.isArray(value) && value.every(isObject));
  }

  /* The day record, or null when the app could not use it. */
  function readDay(raw) {
    try {
      var day = JSON.parse(raw);
      return isObject(day) && listOfObjects(day.tasks) && listOfObjects(day.sessions) ? day : null;
    } catch (err) {
      return null;
    }
  }

  /* Days that hold tasks or sessions: how many, the first and the last. */
  function summary(data) {
    var dates = [];
    Object.keys(data).forEach(function (key) {
      var match = DAY_KEY.exec(key);
      if (!match) return;
      var day = readDay(data[key]);
      if (day && ((day.tasks && day.tasks.length) || (day.sessions && day.sessions.length))) dates.push(match[1]);
    });
    dates.sort();
    return { days: dates.length, from: dates[0] || "", to: dates[dates.length - 1] || "" };
  }

  /* The stored text of every TimeBlocks key. Throws if storage does. */
  function collect(storage) {
    var names = [];
    for (var i = 0; i < storage.length; i++) {
      var key = storage.key(i);
      if (key && isBackupKey(key)) names.push(key);
    }
    var out = {};
    names.sort().forEach(function (name) {
      var value = storage.getItem(name);
      if (typeof value === "string") out[name] = value;
    });
    return out;
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /* The day on this device's calendar. */
  function dayText(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
  }

  function fileName(date) {
    return "TimeBlocks-backup-" + dayText(date) + ".json";
  }

  function fileText(data, appVersion, date) {
    return JSON.stringify({
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      appVersion: String(appVersion),
      createdAt: date.toISOString(),
      data: data
    });
  }

  /* { ok, text, name, skipped } where skipped counts days left out because they
     cannot be read (the app already shows such a day as empty). */
  function build(storage, appVersion, date) {
    var data;
    try {
      data = collect(storage);
    } catch (err) {
      return { ok: false, message: MESSAGES.storage };
    }
    var skipped = 0;
    Object.keys(data).forEach(function (key) {
      if (DAY_KEY.test(key) && !readDay(data[key])) {
        delete data[key];
        skipped++;
      }
    });
    return { ok: true, text: fileText(data, appVersion, date), name: fileName(date), skipped: skipped };
  }

  function fail(reason) {
    return { ok: false, reason: reason, message: MESSAGES[reason] };
  }

  /* Checks the whole file before anything is touched. */
  function validate(text) {
    if (typeof text !== "string") return fail("not_json");
    if (text.length > MAX_BYTES) return fail("too_large");
    var file;
    try {
      file = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text);
    } catch (err) {
      return fail("not_json");
    }
    if (!isObject(file) || file.format !== FORMAT) return fail("foreign");
    if (typeof file.formatVersion === "number" && file.formatVersion > FORMAT_VERSION) return fail("newer");
    if (file.formatVersion !== FORMAT_VERSION || typeof file.appVersion !== "string" ||
        typeof file.createdAt !== "string" || !isObject(file.data)) return fail("foreign");
    var keys = Object.keys(file.data);
    if (!keys.length) return fail("empty");
    for (var i = 0; i < keys.length; i++) {
      if (!isBackupKey(keys[i])) return fail("unknown_key");
      if (typeof file.data[keys[i]] !== "string") return fail("foreign");
      if (DAY_KEY.test(keys[i]) && !readDay(file.data[keys[i]])) return fail("bad_day");
    }
    var info = summary(file.data);
    var saved = new Date(file.createdAt); /* stored in UTC */
    return { ok: true, data: file.data, days: info.days, from: info.from, to: info.to, saved: isNaN(saved.getTime()) ? "" : dayText(saved) };
  }

  function question(checked) {
    var held = checked.days === 0 ? "no days with tasks"
      : checked.days === 1 ? "1 day (" + checked.from + ")"
      : checked.days + " days (" + checked.from + " to " + checked.to + ")";
    return "This backup holds " + held + (checked.saved ? ", saved " + checked.saved : "") +
      ". Replace the data on this device?";
  }

  function replace(storage, data) {
    /* Remove first, so the space is free before anything is written. */
    Object.keys(collect(storage)).forEach(function (key) { storage.removeItem(key); });
    Object.keys(data).forEach(function (key) {
      if (isBackupKey(key)) storage.setItem(key, data[key]);
    });
  }

  /* Replaces all TimeBlocks data as one step. { ok: true }, or { ok: false,
     rolledBack, old }: `old` is what was there, kept in memory. */
  function apply(storage, data) {
    var old;
    try {
      old = collect(storage);
    } catch (err) {
      return { ok: false, rolledBack: true, old: null };
    }
    try {
      replace(storage, data);
      return { ok: true };
    } catch (err) {
      try {
        replace(storage, old);
        return { ok: false, rolledBack: true, old: old };
      } catch (again) {
        return { ok: false, rolledBack: false, old: old };
      }
    }
  }

  var api = {
    FORMAT_VERSION: FORMAT_VERSION,
    MAX_BYTES: MAX_BYTES,
    MESSAGES: MESSAGES,
    isBackupKey: isBackupKey,
    collect: collect,
    fileName: fileName,
    fileText: fileText,
    build: build,
    validate: validate,
    question: question,
    apply: apply
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (global) global.TimeBlocksBackup = api;
})(typeof window !== "undefined" ? window : globalThis);

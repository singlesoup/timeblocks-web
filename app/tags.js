(function (global) {
  "use strict";

  /* Tags. Pure logic, no DOM, no storage. A tag is one optional string on a
     task (task.tag), stored by its display name. Same file as in the Windows app. */

  var MAX_LENGTH = 24;
  var MAX_TAGS = 30;

  /* Trim, collapse inner whitespace, drop a leading "#" and any commas. */
  function clean(value) {
    if (typeof value !== "string") return "";
    return value.replace(/,/g, " ").replace(/\s+/g, " ").trim().replace(/^#+\s*/, "").trim();
  }

  /* Comparison key: same tag when the keys match. */
  function keyOf(value) {
    return clean(value).toLowerCase();
  }

  function sameTag(a, b) {
    var ka = keyOf(a);
    return ka !== "" && ka === keyOf(b);
  }

  /* Clean a typed tag and cap its length. Returns { tag, trimmed }. */
  function normalizeTag(value) {
    var tag = clean(value);
    var trimmed = false;
    if (tag.length > MAX_LENGTH) {
      tag = tag.slice(0, MAX_LENGTH).trim();
      trimmed = true;
    }
    return { tag: tag, trimmed: trimmed };
  }

  /* A trailing "#word" in a task name is the tag. "Fix #12 bug" has none. A name
     that is only "#word" stays a name. Returns { name, tag }. */
  function parseTrailingTag(text) {
    var raw = typeof text === "string" ? text.trim() : "";
    var m = /^(.*\S)\s+#([^\s#,]+)$/.exec(raw);
    if (!m) return { name: raw, tag: "" };
    return { name: m[1].trim(), tag: m[2] };
  }

  function editDistanceIsOne(a, b) {
    if (a === b) return false;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    var i = 0;
    while (i < la && i < lb && a.charAt(i) === b.charAt(i)) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1);
    if (la > lb) return a.slice(i + 1) === b.slice(i);
    return a.slice(i) === b.slice(i + 1);
  }

  /* The existing tag one character away from this one, or "". Needs 4+
     characters so that short names ("a1" / "a2") do not nag. An exact match
     (ignoring case and spacing) is never a near match. */
  function nearMatch(tag, existing) {
    var key = keyOf(tag);
    if (key.length < 4 || !Array.isArray(existing)) return "";
    for (var i = 0; i < existing.length; i++) {
      var k = keyOf(existing[i]);
      if (k && k !== key && editDistanceIsOne(key, k)) return clean(existing[i]);
    }
    return "";
  }

  /* Tag list from day records: [{ name, count }] by count desc then name.
     The canonical spelling is the most used one, ties broken by the first seen.
     Counts are tasks. Records without tags contribute nothing. */
  function collectTags(days) {
    var groups = Object.create(null);
    var order = [];
    (Array.isArray(days) ? days : []).forEach(function (day) {
      if (!day || !Array.isArray(day.tasks)) return;
      day.tasks.forEach(function (task) {
        if (!task || task.kind === "off") return;
        var name = clean(task.tag);
        var key = name.toLowerCase();
        if (!key) return;
        var g = groups[key];
        if (!g) { g = groups[key] = { count: 0, spellings: Object.create(null), best: name }; order.push(key); }
        g.count += 1;
        g.spellings[name] = (g.spellings[name] || 0) + 1;
        if (g.spellings[name] > g.spellings[g.best]) g.best = name;
      });
    });
    return order.map(function (k) { return { name: groups[k].best, count: groups[k].count }; })
      .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
  }

  /* Decide what a typed tag means against the known tags.
     Returns { tag, trimmed, isNew, atLimit, suggestion }:
     tag "" for no tag; a matching name reuses the existing spelling;
     suggestion is a near match to offer ("Did you mean ..."); atLimit is true
     when this would be a 31st distinct tag (the caller refuses it). */
  function resolveTag(value, known) {
    var n = normalizeTag(value);
    var list = (Array.isArray(known) ? known : []).map(function (t) { return typeof t === "string" ? t : t && t.name; });
    if (!n.tag) return { tag: "", trimmed: false, isNew: false, atLimit: false, suggestion: "" };
    for (var i = 0; i < list.length; i++) {
      if (sameTag(list[i], n.tag)) {
        return { tag: clean(list[i]), trimmed: n.trimmed, isNew: false, atLimit: false, suggestion: "" };
      }
    }
    return {
      tag: n.tag,
      trimmed: n.trimmed,
      isNew: true,
      atLimit: list.length >= MAX_TAGS,
      suggestion: nearMatch(n.tag, list)
    };
  }

  /* Rewrite task.tag on one record. to = "" clears the tag. Changes only the
     tag string. Returns true when anything changed. */
  function rewriteRecord(record, from, to) {
    if (!record || !Array.isArray(record.tasks)) return false;
    var fromKey = keyOf(from);
    var target = clean(to);
    var changed = false;
    record.tasks.forEach(function (task) {
      if (!task || typeof task.tag !== "string" || keyOf(task.tag) !== fromKey) return;
      if (target) {
        if (task.tag !== target) { task.tag = target; changed = true; }
      } else {
        delete task.tag;
        changed = true;
      }
    });
    return changed;
  }

  /* Rename or merge over records (mutates them). Returns the records that changed. */
  function rewriteDays(days, from, to) {
    var out = [];
    (Array.isArray(days) ? days : []).forEach(function (day) {
      if (rewriteRecord(day, from, to)) out.push(day);
    });
    return out;
  }

  /* Focus seconds per tag for one day, work blocks only (off-clock rows are
     left out, the same rule as the day table). actualOf(task) gives a task's
     focus seconds. Returns [{ tag, seconds }] largest first; "" is Untagged
     and is listed last. Tags with no time are left out. */
  function tagSubtotals(tasks, actualOf) {
    var map = Object.create(null);
    var order = [];
    (Array.isArray(tasks) ? tasks : []).forEach(function (task) {
      if (!task || task.kind !== "work") return;
      var seconds = actualOf(task);
      if (typeof seconds !== "number" || !isFinite(seconds) || seconds <= 0) return;
      var name = clean(task.tag);
      var key = name.toLowerCase();
      if (!map[key]) { map[key] = { tag: name, seconds: 0 }; order.push(key); }
      map[key].seconds += seconds;
    });
    var list = order.map(function (k) { return map[k]; });
    var tagged = list.filter(function (e) { return e.tag; }).sort(function (a, b) { return b.seconds - a.seconds; });
    var none = list.filter(function (e) { return !e.tag; });
    return tagged.concat(none);
  }

  var MAX_NAME = 80;
  var SHORT_NAME = 45;

  /* For single-line lists such as the task picker: long names are cut to
     SHORT_NAME - 1 characters plus an ellipsis. The full name goes in a title. */
  function shortenName(name, limit) {
    var text = String(name == null ? "" : name);
    var max = limit || SHORT_NAME;
    if (text.length <= max) return text;
    return text.slice(0, max - 1) + "\u2026";
  }

  var api = {
    MAX_NAME: MAX_NAME,
    shortenName: shortenName,
    MAX_LENGTH: MAX_LENGTH,
    MAX_TAGS: MAX_TAGS,
    clean: clean,
    keyOf: keyOf,
    sameTag: sameTag,
    normalizeTag: normalizeTag,
    parseTrailingTag: parseTrailingTag,
    nearMatch: nearMatch,
    collectTags: collectTags,
    resolveTag: resolveTag,
    rewriteRecord: rewriteRecord,
    rewriteDays: rewriteDays,
    tagSubtotals: tagSubtotals
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (global) global.TimeBlocksTags = api;
})(typeof window !== "undefined" ? window : globalThis);

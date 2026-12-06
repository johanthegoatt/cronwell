// Cronwell core: read a cron line, say what it means in plain words, and work
// out when it runs next. No DOM in here, so the same file runs in the page and
// under `node --test`.
//
// A cron line is five fields separated by spaces:
//
//     minute  hour  day-of-month  month  day-of-week
//     *       *     *             *      *
//
// Each field can be a star (every value), a single number, a list (1,15,30), a
// range (9-17), or a step (*/15, or 9-17/2). Months can be names (JAN..DEC) and
// weekdays can be names too (SUN..SAT); Sunday is both 0 and 7. There are also a
// few shorthand words like @daily and @hourly that stand in for a whole line.
//
// The one rule people trip over: when BOTH the day-of-month and the day-of-week
// are set (neither is a star), the job runs on a day that matches EITHER of
// them, not both. "0 0 1 * MON" runs on the 1st and on every Monday. That's how
// the original cron has always behaved, and Cronwell follows it.
//
// There is also a six-field form, with a seconds field in front of the minute:
//
//     second  minute  hour  day-of-month  month  day-of-week
//
// Quartz, Spring's @Scheduled, and node-cron all use it, so a line copied from
// one of those lands here with six fields. Cronwell reads it the same way, down
// to the second, and labels the extra field so you can see it took.
//
// Times are worked out and shown in UTC so the answer is the same on every
// machine. The page says so next to the clock.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Cronwell = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTH_NAMES = ["", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  var DOW_WORDS = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
  var MONTH_WORDS = {
    JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
    JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12
  };

  var SHORTHAND = {
    "@yearly": "0 0 1 1 *",
    "@annually": "0 0 1 1 *",
    "@monthly": "0 0 1 * *",
    "@weekly": "0 0 * * 0",
    "@daily": "0 0 * * *",
    "@midnight": "0 0 * * *",
    "@hourly": "0 * * * *"
  };

  // Each field is parsed into the set of values it allows, kept both as a sorted
  // list (for describing) and a lookup (for matching). `star` records whether the
  // field was a bare "*", which the day rule above needs to know.
  var SECOND_FIELD = { key: "second", label: "second", min: 0, max: 59 };
  var FIELDS = [
    { key: "minute", label: "minute", min: 0, max: 59 },
    { key: "hour", label: "hour", min: 0, max: 23 },
    { key: "dom", label: "day of month", min: 1, max: 31 },
    { key: "month", label: "month", min: 1, max: 12, words: MONTH_WORDS },
    { key: "dow", label: "day of week", min: 0, max: 6, words: DOW_WORDS }
  ];

  function pad2(n) { return n < 10 ? "0" + n : "" + n; }

  function clock12(hour, minute) {
    var ampm = hour < 12 ? "AM" : "PM";
    var h = hour % 12;
    if (h === 0) h = 12;
    return h + ":" + pad2(minute) + " " + ampm;
  }

  // Turn one token (the piece between commas) into the list of numbers it covers.
  function readToken(token, field) {
    var step = 1;
    var body = token;
    var slash = token.indexOf("/");
    if (slash !== -1) {
      body = token.slice(0, slash);
      var stepText = token.slice(slash + 1);
      if (!/^\d+$/.test(stepText)) throw fieldError(field, "the step after / must be a whole number");
      step = parseInt(stepText, 10);
      if (step < 1) throw fieldError(field, "the step after / must be 1 or more");
    }

    var from, to;
    if (body === "*") {
      from = field.min; to = field.max;
    } else if (body.indexOf("-") !== -1) {
      var ends = body.split("-");
      if (ends.length !== 2) throw fieldError(field, 'a range needs one dash, like "9-17"');
      from = readOne(ends[0], field);
      to = readOne(ends[1], field);
      if (from > to) throw fieldError(field, "the range starts after it ends (" + body + ")");
    } else {
      from = to = readOne(body, field);
      if (slash !== -1) to = field.max; // "5/10" means from 5 to the top, stepped
    }

    var out = [];
    for (var v = from; v <= to; v += step) out.push(v);
    return out;
  }

  // One number or name within a field, checked against its range.
  function readOne(text, field) {
    var value;
    if (/^\d+$/.test(text)) {
      value = parseInt(text, 10);
    } else if (field.words) {
      var word = text.toUpperCase().slice(0, 3);
      if (!(word in field.words)) throw fieldError(field, 'does not know "' + text + '"');
      value = field.words[word];
    } else {
      throw fieldError(field, 'expected a number, got "' + text + '"');
    }
    if (field.key === "dow" && value === 7) value = 0; // Sunday is 0 or 7
    if (value < field.min || value > field.max) {
      throw fieldError(field, "must be between " + field.min + " and " + field.max + " (got " + value + ")");
    }
    return value;
  }

  function fieldError(field, why) {
    var e = new Error("The " + field.label + " " + why + ".");
    e.field = field.key;
    return e;
  }

  function parseField(text, field) {
    var star = text === "*";
    var seen = {};
    var values = [];
    text.split(",").forEach(function (token) {
      token = token.trim();
      if (token === "") throw fieldError(field, "has an empty piece (a stray comma?)");
      readToken(token, field).forEach(function (v) {
        if (field.key === "dow" && v === 7) v = 0;
        if (!seen[v]) { seen[v] = true; values.push(v); }
      });
    });
    values.sort(function (a, b) { return a - b; });
    return { values: values, has: seen, star: star };
  }

  function daysInUTCMonth(date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  }

  // The Quartz day specifiers people reach for most: "L" on day-of-month means the
  // last day of the month, and on day-of-week "d#n" means the nth weekday d of the
  // month (5#3 is the third Friday) while "dL" means the last such weekday. These
  // can't be expressed as a plain list, so they're parsed into a small marker the
  // matcher reads, kept in the same { values, has, star } shape so the rest of the
  // code treats the field as restricted. Returns null when the text isn't special.
  function parseDaySpecial(text, field) {
    var t = text.trim();
    if (field.key === "dom" && /^L$/i.test(t)) {
      return { values: [], has: {}, star: false, special: "domLast" };
    }
    if (field.key === "dow") {
      var hash = /^(.+)#([1-5])$/.exec(t);
      if (hash) {
        return { values: [], has: {}, star: false, special: "dowNth",
          day: readOne(hash[1], field), nth: parseInt(hash[2], 10) };
      }
      var last = /^(.+)L$/i.exec(t);
      if (last && !/^L$/i.test(t)) {
        return { values: [], has: {}, star: false, special: "dowLast", day: readOne(last[1], field) };
      }
    }
    return null;
  }

  // Parse a whole line. Returns { ok, error, fields } — never throws, so the page
  // can show the message as you type.
  function parse(expr) {
    if (typeof expr !== "string") return { ok: false, error: "Type a cron line." };
    var line = expr.trim();
    if (line === "") return { ok: false, error: "Type a cron line, like  0 9 * * 1-5" };
    if (line.charAt(0) === "@") {
      // @reboot is special: it runs once when cron (or the daemon) starts, not on
      // a clock, so it has no times to list and no fields to read.
      if (line.toLowerCase() === "@reboot") {
        return { ok: true, reboot: true, normalized: "@reboot" };
      }
      var mapped = SHORTHAND[line.toLowerCase()];
      if (!mapped) {
        return { ok: false, error: 'Unknown shorthand "' + line + '". Try @reboot, @hourly, @daily, @weekly, @monthly or @yearly.' };
      }
      line = mapped;
    }

    var parts = line.split(/\s+/);
    if (parts.length !== 5 && parts.length !== 6) {
      return {
        ok: false,
        error: "A cron line has 5 fields (minute hour day month weekday), or 6 with a seconds field in front; this has " + parts.length + "."
      };
    }

    var hasSeconds = parts.length === 6;
    var active = hasSeconds ? [SECOND_FIELD].concat(FIELDS) : FIELDS;
    var fields = { hasSeconds: hasSeconds };
    for (var i = 0; i < active.length; i++) {
      try {
        var key = active[i].key;
        // Quartz's "?" means "no specific value", used in day-of-month or
        // day-of-week to say "I don't care, the other field decides". For
        // matching it behaves exactly like "*", so read it as a star.
        var text = ((key === "dom" || key === "dow") && parts[i] === "?") ? "*" : parts[i];
        var special = (key === "dom" || key === "dow")
          ? parseDaySpecial(text, active[i]) : null;
        fields[key] = special || parseField(text, active[i]);
      } catch (e) {
        return { ok: false, error: e.message, field: e.field };
      }
    }
    fields.domRestricted = !fields.dom.star;
    fields.dowRestricted = !fields.dow.star;
    return { ok: true, fields: fields, normalized: line };
  }

  // --- When does it run next? ---

  function matchDom(dom, date) {
    if (dom.special === "domLast") return date.getUTCDate() === daysInUTCMonth(date);
    return !!dom.has[date.getUTCDate()];
  }
  function matchDow(dow, date) {
    if (dow.special === "dowNth") {
      return date.getUTCDay() === dow.day && Math.ceil(date.getUTCDate() / 7) === dow.nth;
    }
    if (dow.special === "dowLast") {
      return date.getUTCDay() === dow.day && date.getUTCDate() + 7 > daysInUTCMonth(date);
    }
    return !!dow.has[date.getUTCDay()];
  }
  function dayMatches(fields, date) {
    var domOk = matchDom(fields.dom, date);
    var dowOk = matchDow(fields.dow, date);
    if (fields.domRestricted && fields.dowRestricted) return domOk || dowOk;
    return domOk && dowOk;
  }

  // The next run strictly after `after`, matched on UTC fields. Returns a Date, or
  // null if nothing matches within five years (an impossible line like Feb 30th).
  function nextAfter(fields, after) {
    var d = new Date(after.getTime());
    // Step strictly after `after`. A six-field line counts in seconds, so the
    // next candidate is one second on; a five-field line counts in minutes.
    if (fields.hasSeconds) {
      d.setUTCMilliseconds(0);
      d.setUTCSeconds(d.getUTCSeconds() + 1);
    } else {
      d.setUTCSeconds(0, 0);
      d.setUTCMinutes(d.getUTCMinutes() + 1);
    }
    var stopYear = d.getUTCFullYear() + 5;

    while (d.getUTCFullYear() <= stopYear) {
      if (!fields.month.has[d.getUTCMonth() + 1]) {
        d.setUTCMonth(d.getUTCMonth() + 1, 1);
        d.setUTCHours(0, 0, 0, 0);
        continue;
      }
      if (!dayMatches(fields, d)) {
        d.setUTCDate(d.getUTCDate() + 1);
        d.setUTCHours(0, 0, 0, 0);
        continue;
      }
      if (!fields.hour.has[d.getUTCHours()]) {
        d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0);
        continue;
      }
      if (!fields.minute.has[d.getUTCMinutes()]) {
        d.setUTCMinutes(d.getUTCMinutes() + 1, 0, 0);
        continue;
      }
      // Seconds are only checked within an already-matching minute, so this runs
      // at most 60 times before the minute rolls, never over the five-year guard.
      if (fields.hasSeconds && !fields.second.has[d.getUTCSeconds()]) {
        d.setUTCSeconds(d.getUTCSeconds() + 1, 0);
        continue;
      }
      return new Date(d.getTime());
    }
    return null;
  }

  // The next `count` runs after `from` (a Date, defaults to now).
  function nextRuns(expr, from, count) {
    var parsed = parse(expr);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (parsed.reboot) return { ok: true, reboot: true, runs: [], impossible: false };
    var start = from instanceof Date ? from : new Date();
    var n = count || 5;
    var runs = [];
    var cursor = start;
    for (var i = 0; i < n; i++) {
      var next = nextAfter(parsed.fields, cursor);
      if (!next) break;
      runs.push(next);
      cursor = next;
    }
    return { ok: true, runs: runs, impossible: runs.length === 0 };
  }

  // --- Plain words ---

  function isEveryN(values, min, max) {
    if (values.length < 2) return null;
    if (values[0] !== min) return null;
    var step = values[1] - values[0];
    for (var i = 1; i < values.length; i++) {
      if (values[i] - values[i - 1] !== step) return null;
    }
    if (values[values.length - 1] + step <= max) return null; // must reach the top
    return step;
  }

  function isRange(values) {
    if (values.length < 2) return null;
    for (var i = 1; i < values.length; i++) {
      if (values[i] - values[i - 1] !== 1) return null;
    }
    return { from: values[0], to: values[values.length - 1] };
  }

  function listWords(values, nameFor) {
    var names = values.map(nameFor);
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + " and " + names[1];
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  function timePhrase(fields) {
    var min = fields.minute, hour = fields.hour;
    var minEvery = isEveryN(min.values, 0, 59);

    if (min.star && hour.star) return "Every minute";
    if (minEvery && hour.star) {
      return minEvery === 1 ? "Every minute" : "Every " + minEvery + " minutes";
    }
    if (min.star && !hour.star) {
      return "Every minute during " + hourWords(hour);
    }
    if (min.values.length === 1 && hour.star) {
      var m = min.values[0];
      return m === 0 ? "At the top of every hour" : "At " + m + " minute" + (m === 1 ? "" : "s") + " past every hour";
    }
    if (min.values.length === 1 && hour.values.length === 1) {
      return "At " + clock12(hour.values[0], min.values[0]);
    }
    // Several times: list the clock times when it stays small, else describe.
    var combos = [];
    for (var h = 0; h < hour.values.length; h++) {
      for (var mi = 0; mi < min.values.length; mi++) {
        combos.push(clock12(hour.values[h], min.values[mi]));
        if (combos.length > 6) break;
      }
      if (combos.length > 6) break;
    }
    if (combos.length <= 6) return "At " + listWords(combos, function (x) { return x; });
    return "At minute " + listWords(min.values, String) + " of " + hourWords(hour);
  }

  function hourWords(hour) {
    if (hour.star) return "every hour";
    var range = isRange(hour.values);
    if (range) return "the hours " + clock12(range.from, 0) + " to " + clock12(range.to, 0);
    return "hours " + listWords(hour.values, String);
  }

  function dayPhrase(fields) {
    var dom = fields.dom, dow = fields.dow, month = fields.month;
    var bits = [];

    var dowPart = null;
    if (dow.special === "dowNth") {
      dowPart = "on the " + ordinal(dow.nth) + " " + DAY_NAMES[dow.day] + " of the month";
    } else if (dow.special === "dowLast") {
      dowPart = "on the last " + DAY_NAMES[dow.day] + " of the month";
    } else if (!dow.star) {
      var r = isRange(dow.values);
      if (r && r.from === 1 && r.to === 5) dowPart = "Monday to Friday";
      else if (dow.values.length === 2 && dow.has[0] && dow.has[6]) dowPart = "on weekends";
      else dowPart = "on " + listWords(dow.values, function (d) { return DAY_NAMES[d]; });
    }

    var domPart = null;
    if (dom.special === "domLast") {
      domPart = "on the last day of the month";
    } else if (!dom.star) {
      var dr = isRange(dom.values);
      if (dr) domPart = "on day " + dr.from + " to " + dr.to + " of the month";
      else domPart = "on the " + listWords(dom.values, ordinal) + " of the month";
    }

    if (dowPart && domPart) {
      bits.push(domPart + ", and " + dowPart + " (either day)");
    } else if (dowPart) {
      bits.push(dowPart);
    } else if (domPart) {
      bits.push(domPart);
    } else {
      bits.push("every day");
    }

    if (!month.star) {
      bits.push("in " + listWords(month.values, function (m) { return MONTH_NAMES[m]; }));
    }
    return bits.join(" ");
  }

  function ordinal(n) {
    var s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  // Full plain-words line. Returns { ok, text } or { ok:false, error }.
  function secondNote(sec) {
    if (sec.star) return "every second";
    var every = isEveryN(sec.values, 0, 59);
    if (every && every > 1) return "every " + every + " seconds";
    if (sec.values.length === 1) {
      return sec.values[0] === 0 ? null : "at " + sec.values[0] + " second" + (sec.values[0] === 1 ? "" : "s") + " past";
    }
    return "at seconds " + listWords(sec.values, String);
  }

  function describe(expr) {
    var parsed = parse(expr);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (parsed.reboot) {
      return { ok: true, reboot: true, normalized: "@reboot",
        text: "Once, when cron (or the daemon) starts up. @reboot does not run on a clock, so it has no scheduled times." };
    }
    var f = parsed.fields;
    var text;
    if (f.hasSeconds) {
      var every = isEveryN(f.second.values, 0, 59);
      if (f.minute.star && f.hour.star && every && every > 1) {
        text = "Every " + every + " seconds, " + dayPhrase(f) + ".";
      } else if (f.minute.star && f.hour.star && f.second.star) {
        text = "Every second, " + dayPhrase(f) + ".";
      } else {
        var note = secondNote(f.second);
        text = timePhrase(f) + (note ? ", " + note : "") + ", " + dayPhrase(f) + ".";
      }
    } else {
      text = timePhrase(f) + ", " + dayPhrase(f) + ".";
    }
    return { ok: true, text: text, normalized: parsed.normalized };
  }

  function formatUTC(date, withSeconds) {
    var clock = pad2(date.getUTCHours()) + ":" + pad2(date.getUTCMinutes());
    if (withSeconds) clock += ":" + pad2(date.getUTCSeconds());
    return DAY_NAMES[date.getUTCDay()].slice(0, 3) + " " +
      date.getUTCDate() + " " + MONTH_NAMES[date.getUTCMonth() + 1].slice(0, 3) + " " +
      date.getUTCFullYear() + ", " + clock + " UTC";
  }

  // The same instant shown in a local zone. `offsetMin` is what
  // Date.prototype.getTimezoneOffset() gives: minutes the zone is BEHIND UTC, so
  // positive west of UTC. The wall clock there is the UTC time less that offset.
  // Pass `label` (for example from Intl) to name the zone; otherwise it shows the
  // offset as UTC+1, UTC-5 and so on. Cron itself runs in whatever zone the
  // machine is set to; this is only to help picture when "the next run" lands.
  function tzLabelFor(offsetMin) {
    var hours = -offsetMin / 60;
    var sign = hours >= 0 ? "+" : "-";
    var abs = Math.abs(hours);
    var whole = Math.floor(abs);
    var mins = Math.round((abs - whole) * 60);
    return "UTC" + sign + whole + (mins ? ":" + pad2(mins) : "");
  }
  function formatLocal(date, offsetMin, withSeconds, label) {
    var shifted = new Date(date.getTime() - offsetMin * 60000);
    var clock = pad2(shifted.getUTCHours()) + ":" + pad2(shifted.getUTCMinutes());
    if (withSeconds) clock += ":" + pad2(shifted.getUTCSeconds());
    return DAY_NAMES[shifted.getUTCDay()].slice(0, 3) + " " +
      shifted.getUTCDate() + " " + MONTH_NAMES[shifted.getUTCMonth() + 1].slice(0, 3) + " " +
      shifted.getUTCFullYear() + ", " + clock + " " + (label || tzLabelFor(offsetMin));
  }

  return {
    parse: parse,
    describe: describe,
    nextRuns: nextRuns,
    nextAfter: nextAfter,
    formatUTC: formatUTC,
    formatLocal: formatLocal,
    tzLabelFor: tzLabelFor,
    clock12: clock12,
    SHORTHAND: SHORTHAND,
    DAY_NAMES: DAY_NAMES,
    MONTH_NAMES: MONTH_NAMES
  };
});

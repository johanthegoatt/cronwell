"use strict";
var test = require("node:test");
var assert = require("node:assert");
var C = require("../src/core.js");

// A fixed starting point so every "next run" test is the same on any machine.
// Saturday 1 January 2022, 00:00 UTC.
function at(y, mo, d, h, mi) { return new Date(Date.UTC(y, mo - 1, d, h, mi || 0, 0)); }
var START = at(2022, 1, 1, 0, 0);

function runs(expr, n) {
  var r = C.nextRuns(expr, START, n || 3);
  assert.ok(r.ok, "expected a valid line: " + expr + " -> " + r.error);
  return r.runs.map(function (d) { return d.toISOString().slice(0, 16) + "Z"; });
}

test("parse: a plain daily line", function () {
  var r = C.parse("0 9 * * *");
  assert.ok(r.ok);
  assert.deepStrictEqual(r.fields.minute.values, [0]);
  assert.deepStrictEqual(r.fields.hour.values, [9]);
  assert.strictEqual(r.fields.domRestricted, false);
  assert.strictEqual(r.fields.dowRestricted, false);
});

test("parse: lists, ranges and steps", function () {
  assert.deepStrictEqual(C.parse("1,15,30 * * * *").fields.minute.values, [1, 15, 30]);
  assert.deepStrictEqual(C.parse("0 9-17 * * *").fields.hour.values, [9, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.deepStrictEqual(C.parse("*/15 * * * *").fields.minute.values, [0, 15, 30, 45]);
  assert.deepStrictEqual(C.parse("0 9-17/2 * * *").fields.hour.values, [9, 11, 13, 15, 17]);
});

test("parse: month and weekday names, Sunday as 0 and 7", function () {
  assert.deepStrictEqual(C.parse("0 0 * JAN,DEC *").fields.month.values, [1, 12]);
  assert.deepStrictEqual(C.parse("0 0 * * MON-FRI").fields.dow.values, [1, 2, 3, 4, 5]);
  assert.deepStrictEqual(C.parse("0 0 * * 7").fields.dow.values, [0]);
  assert.deepStrictEqual(C.parse("0 0 * * 0,7").fields.dow.values, [0]);
});

test("parse: shorthand words", function () {
  assert.strictEqual(C.parse("@daily").normalized, "0 0 * * *");
  assert.strictEqual(C.parse("@hourly").normalized, "0 * * * *");
  assert.strictEqual(C.parse("@weekly").normalized, "0 0 * * 0");
});

test("parse: clear errors, no throw", function () {
  assert.strictEqual(C.parse("").ok, false);
  assert.strictEqual(C.parse("0 9 * *").ok, false);        // only 4 fields
  assert.strictEqual(C.parse("99 * * * *").ok, false);     // minute out of range
  assert.strictEqual(C.parse("0 0 * FOO *").ok, false);    // bad month name
  assert.strictEqual(C.parse("0 0 * * MON-SUN").ok, false);// backwards range (1-0)
  assert.strictEqual(C.parse("*/0 * * * *").ok, false);    // zero step
  assert.match(C.parse("99 * * * *").error, /minute/);
});

test("nextRuns: every day at 09:00", function () {
  assert.deepStrictEqual(runs("0 9 * * *"), [
    "2022-01-01T09:00Z", "2022-01-02T09:00Z", "2022-01-03T09:00Z"
  ]);
});

test("nextRuns: every 15 minutes", function () {
  assert.deepStrictEqual(runs("*/15 * * * *"), [
    "2022-01-01T00:15Z", "2022-01-01T00:30Z", "2022-01-01T00:45Z"
  ]);
});

test("nextRuns: weekdays only skips the weekend", function () {
  // 1 Jan 2022 is a Saturday, 2 Jan a Sunday, so the first weekday run is Mon 3rd.
  assert.deepStrictEqual(runs("0 8 * * 1-5"), [
    "2022-01-03T08:00Z", "2022-01-04T08:00Z", "2022-01-05T08:00Z"
  ]);
});

test("nextRuns: the day-of-month / day-of-week OR rule", function () {
  // Both restricted: runs on the 1st OR any Monday. From the 1st (a Saturday),
  // next is Mon 3rd, then the following Monday 10th... but the 1st of next month
  // also counts.
  var r = C.nextRuns("0 0 1 * MON", START, 4).runs.map(function (d) {
    return d.toISOString().slice(0, 10);
  });
  assert.deepStrictEqual(r, ["2022-01-03", "2022-01-10", "2022-01-17", "2022-01-24"]);
});

test("nextRuns: rolls across a month boundary", function () {
  // Midnight on the 1st: from 1 Jan 00:00 the next is 1 Feb.
  assert.deepStrictEqual(runs("0 0 1 * *", 2), [
    "2022-02-01T00:00Z", "2022-03-01T00:00Z"
  ]);
});

test("nextRuns: strictly after the start, never equal to it", function () {
  // The start is exactly a matching minute; the first run must be the next one.
  var r = C.nextRuns("0 0 * * *", at(2022, 1, 1, 0, 0), 1).runs[0];
  assert.strictEqual(r.toISOString().slice(0, 10), "2022-01-02");
});

test("nextRuns: an impossible line yields nothing, not a hang", function () {
  var r = C.nextRuns("0 0 30 2 *", START, 1); // 30 February never happens
  assert.ok(r.ok);
  assert.strictEqual(r.runs.length, 0);
  assert.strictEqual(r.impossible, true);
});

test("describe: common lines in plain words", function () {
  assert.strictEqual(C.describe("0 9 * * *").text, "At 9:00 AM, every day.");
  assert.strictEqual(C.describe("30 14 * * *").text, "At 2:30 PM, every day.");
  assert.strictEqual(C.describe("0 9 * * 1-5").text, "At 9:00 AM, Monday to Friday.");
  assert.strictEqual(C.describe("*/15 * * * *").text, "Every 15 minutes, every day.");
  assert.strictEqual(C.describe("* * * * *").text, "Every minute, every day.");
  assert.strictEqual(C.describe("0 0 1 * *").text, "At 12:00 AM, on the 1st of the month.");
  assert.strictEqual(C.describe("0 0 * * 0,6").text, "At 12:00 AM, on weekends.");
  assert.strictEqual(C.describe("0 0 1 1 *").text, "At 12:00 AM, on the 1st of the month in January.");
});

test("describe: minute past the hour", function () {
  assert.strictEqual(C.describe("15 * * * *").text, "At 15 minutes past every hour, every day.");
  assert.strictEqual(C.describe("0 * * * *").text, "At the top of every hour, every day.");
});

test("formatUTC: a readable stamp", function () {
  assert.strictEqual(C.formatUTC(at(2022, 1, 3, 9, 5)), "Mon 3 Jan 2022, 09:05 UTC");
});

test("clock12: midnight and noon read right", function () {
  assert.strictEqual(C.clock12(0, 0), "12:00 AM");
  assert.strictEqual(C.clock12(12, 0), "12:00 PM");
  assert.strictEqual(C.clock12(13, 5), "1:05 PM");
});

// --- The six-field form (a leading seconds field: Quartz, Spring, node-cron) ---

test("parse: six fields are accepted and marked as having seconds", function () {
  var p = C.parse("*/15 * * * * *");
  assert.ok(p.ok, p.error);
  assert.strictEqual(p.fields.hasSeconds, true);
});

test("parse: still only 5 or 6 fields, not 7", function () {
  var p = C.parse("0 0 0 0 0 0 0");
  assert.strictEqual(p.ok, false);
  assert.match(p.error, /5 fields|6/);
});

test("describe: every 15 seconds", function () {
  assert.strictEqual(C.describe("*/15 * * * * *").text, "Every 15 seconds, every day.");
});

test("describe: a plain seconds-0 line reads like the five-field one", function () {
  assert.strictEqual(C.describe("0 0 9 * * 1-5").text, "At 9:00 AM, Monday to Friday.");
});

test("describe: seconds past the minute", function () {
  assert.strictEqual(C.describe("30 0 9 * * *").text, "At 9:00 AM, at 30 seconds past, every day.");
});

test("nextRuns: six-field steps in seconds", function () {
  // At 30 seconds past every minute, from 00:00:00.
  var r = C.nextRuns("30 * * * * *", START, 2);
  assert.ok(r.ok);
  assert.strictEqual(r.runs[0].toISOString(), "2022-01-01T00:00:30.000Z");
  assert.strictEqual(r.runs[1].toISOString(), "2022-01-01T00:01:30.000Z");
});

test("nextRuns: a seconds list runs at each second", function () {
  var r = C.nextRuns("15,45 0 0 * * *", START, 3);
  assert.ok(r.ok);
  assert.strictEqual(r.runs[0].toISOString(), "2022-01-01T00:00:15.000Z");
  assert.strictEqual(r.runs[1].toISOString(), "2022-01-01T00:00:45.000Z");
  assert.strictEqual(r.runs[2].toISOString(), "2022-01-02T00:00:15.000Z");
});

// --- Showing a run in a local zone as well as UTC ---

test("tzLabelFor reads an offset as UTC+/-h", function () {
  assert.strictEqual(C.tzLabelFor(-60), "UTC+1");   // one hour ahead of UTC
  assert.strictEqual(C.tzLabelFor(300), "UTC-5");    // five hours behind
  assert.strictEqual(C.tzLabelFor(-330), "UTC+5:30"); // India, half-hour zone
  assert.strictEqual(C.tzLabelFor(0), "UTC+0");
});

test("formatLocal shifts the wall clock by the offset", function () {
  var d = at(2022, 1, 1, 9, 0); // 09:00 UTC
  assert.strictEqual(C.formatLocal(d, -60), "Sat 1 Jan 2022, 10:00 UTC+1"); // ahead
  assert.strictEqual(C.formatLocal(d, 300), "Sat 1 Jan 2022, 04:00 UTC-5"); // behind
});

test("formatLocal can carry a named zone and seconds", function () {
  var d = at(2022, 1, 1, 23, 30); // 23:30 UTC
  // UTC+2 pushes it past midnight into the 2nd.
  assert.strictEqual(C.formatLocal(d, -120, false, "Europe/Athens"), "Sun 2 Jan 2022, 01:30 Europe/Athens");
});

// --- Quartz day specifiers: L (last day of month), d#n (nth weekday), dL (last weekday) ---

test("dom L runs on the last day of each month", function () {
  // From 1 Jan 2022: last day of Jan is the 31st, then 28 Feb, then 31 Mar.
  assert.deepStrictEqual(runs("0 0 L * *"), [
    "2022-01-31T00:00Z", "2022-02-28T00:00Z", "2022-03-31T00:00Z"
  ]);
});

test("dow d#n runs on the nth weekday of the month", function () {
  // Friday is day 5. The 3rd Friday of Jan 2022 is the 21st, of Feb the 18th.
  assert.deepStrictEqual(runs("0 0 * * 5#3", 2), [
    "2022-01-21T00:00Z", "2022-02-18T00:00Z"
  ]);
});

test("dow d#n accepts a weekday name", function () {
  // 2nd Monday of Jan 2022 is the 10th.
  assert.deepStrictEqual(runs("0 0 * * MON#2", 1), ["2022-01-10T00:00Z"]);
});

test("dow dL runs on the last such weekday of the month", function () {
  // Last Friday of Jan 2022 is the 28th, of Feb the 25th.
  assert.deepStrictEqual(runs("0 0 * * 5L", 2), [
    "2022-01-28T00:00Z", "2022-02-25T00:00Z"
  ]);
});

test("describe reads the day specifiers back in plain words", function () {
  assert.match(C.describe("0 0 L * *").text, /last day of the month/);
  assert.match(C.describe("0 0 * * 5#3").text, /3rd Friday of the month/);
  assert.match(C.describe("0 0 * * 5L").text, /last Friday of the month/);
});

test("a bad nth in d#n is rejected", function () {
  // #6 is out of the 1-5 range, so it is not a special token and the field fails.
  var r = C.parse("0 0 * * 5#6");
  assert.strictEqual(r.ok, false);
});

test("Quartz ? is read as no-specific-value (like a star)", function () {
  // "0 0 1 * ?" runs on the 1st of each month regardless of weekday.
  var r = C.parse("0 0 1 * ?");
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.fields.dow.star, true);
  // runs() starts from Sat 1 Jan 2022 00:00 and looks strictly after it.
  assert.deepStrictEqual(runs("0 0 1 * ?", 2), ["2022-02-01T00:00Z", "2022-03-01T00:00Z"]);
  // and in the day-of-month slot, "? " lets the weekday decide.
  assert.deepStrictEqual(runs("0 0 ? * 1", 1), ["2022-01-03T00:00Z"]); // first Monday
});

test("@reboot parses as a start-up trigger with no fields", function () {
  var p = C.parse("@reboot");
  assert.strictEqual(p.ok, true);
  assert.strictEqual(p.reboot, true);
  assert.strictEqual(p.normalized, "@reboot");
});

test("@reboot describes itself and lists no run times", function () {
  var d = C.describe("@reboot");
  assert.strictEqual(d.ok, true);
  assert.strictEqual(d.reboot, true);
  assert.match(d.text, /start/i);
  var r = C.nextRuns("@reboot", START, 5);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.reboot, true);
  assert.deepStrictEqual(r.runs, []);
  assert.strictEqual(r.impossible, false);
});

test("@reboot is accepted case-insensitively and other shorthands still work", function () {
  assert.strictEqual(C.parse("@REBOOT").reboot, true);
  assert.strictEqual(C.describe("@daily").ok, true);
  assert.strictEqual(C.parse("@notathing").ok, false);
});

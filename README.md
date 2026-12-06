# Cronwell

[![test](https://github.com/johanthegoatt/cronwell/actions/workflows/test.yml/badge.svg)](https://github.com/johanthegoatt/cronwell/actions/workflows/test.yml)

Paste a cron line and Cronwell reads it back in plain words and shows the next few times it runs. No more squinting at `*/15 0-9 * * 1-5` trying to remember what it does.

## What it does

A cron line is five fields: minute, hour, day of month, month, weekday. Cronwell:

- reads the line back in plain English ("At 9:00 AM, Monday to Friday"),
- lists the next few run times, with a rough "in 3 hours" next to each,
- shows which of the five fields is wrong, and why, as you type,
- handles stars, numbers, lists (`1,15,30`), ranges (`9-17`), steps (`*/5`), month and weekday names, and the `@hourly`…`@yearly` shortcuts,
- recognises `@reboot`, the one shortcut that isn't a clock schedule: it runs once when cron or the daemon starts, so Cronwell says so and lists no times rather than guessing,
- understands the Quartz day specifiers people reach for: `L` for the last day of the month, `d#n` for the nth weekday (`5#3` is the 3rd Friday), `dL` for the last such weekday, and `?` for "no specific value" in a day field,
- keeps the line in the URL so you can share it or keep it on refresh.

Everything runs in the browser. Nothing you type is sent anywhere.

## The field people forget

When **both** the day of month and the weekday are set (neither is a star), a cron job runs on a day that matches **either** of them, not both. `0 0 1 * MON` runs on the 1st of the month *and* on every Monday. That is how the original Vixie cron has always behaved, and Cronwell follows it — the `nextRuns` test pins the behaviour down with a worked case.

## The method

Parsing turns each field into the set of values it allows, kept both as a sorted list (for the plain-words read-out) and a lookup (for matching). Finding the next run walks forward from now, in UTC, rolling over a field at a time — skip to the next matching month, then day, then hour, then minute — so it lands on the next real run without grinding minute by minute. An impossible line (the 30th of February) is detected by a five-year guard rather than looping forever.

Times are worked out and shown in **UTC** so the answer is the same on every machine, which also keeps the tests deterministic wherever they run.

## A worked example

`0 9 * * 1-5` reads as "At 9:00 AM, Monday to Friday." Starting from a Saturday, the next three runs skip the weekend and land on the Monday, Tuesday and Wednesday at 09:00. `0 0 1 * MON`, with both day fields set, runs on the 1st or any Monday — from 1 January 2022 that is the 3rd, 10th, 17th and 24th.

## Run it

Open `index.html` in a browser. No build, no server, no accounts.

## Test

```
npm test
```

Pure functions in `src/core.js`, no DOM, run under `node --test`.

## Licence

MIT.

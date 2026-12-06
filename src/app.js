// Cronwell page glue: read the box, run the engine in core.js, show the line in
// plain words, list the next few run times, light up which of the five fields is
// wrong, keep a share link in the URL, and tell Tock what's happening. All the
// parsing and timing lives in core.js.
(function () {
  "use strict";
  var C = window.Cronwell;
  var $ = function (id) { return document.getElementById(id); };
  var box = $("expr");
  var plain = $("plain");
  var errline = $("err");
  var runsList = $("runs");
  var fieldHints = $("fields");
  var tzBtn = $("tz");
  var tzNote = $("tz-note");

  // Show the run times in UTC by default, or in the viewer's own zone when asked.
  // Cron runs in the machine's zone, not the viewer's, so the local view is just
  // to help picture when a run lands; the note under the list says so.
  var showLocal = false;
  var tzOffsetMin = new Date().getTimezoneOffset();
  var tzName = "";
  try { tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { tzName = ""; }

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c];
    });
  }

  var FIELD_NAMES = {
    second: "second", minute: "minute", hour: "hour", dom: "day of month", month: "month", dow: "weekday"
  };

  function renderFields(expr, badField) {
    var line = expr.trim();
    if (line.charAt(0) === "@") {
      var mapped = C.SHORTHAND[line.toLowerCase()];
      line = mapped || line;
    }
    var parts = line.split(/\s+/);
    // Six parts means the seconds field is in front; otherwise the classic five.
    var order = parts.length === 6
      ? ["second", "minute", "hour", "dom", "month", "dow"]
      : ["minute", "hour", "dom", "month", "dow"];
    var html = "";
    for (var i = 0; i < order.length; i++) {
      var val = parts[i] || "";
      var bad = order[i] === badField;
      html += '<span class="field' + (bad ? " bad" : "") + '">' +
        '<span class="field-val">' + esc(val || "·") + "</span>" +
        '<span class="field-name">' + FIELD_NAMES[order[i]] + "</span></span>";
    }
    fieldHints.innerHTML = html;
  }

  function update() {
    var expr = box.value;
    writeUrl(expr);

    var desc = C.describe(expr);
    if (!desc.ok) {
      var parsed = C.parse(expr);
      plain.textContent = "";
      plain.hidden = true;
      errline.textContent = desc.error;
      errline.hidden = false;
      runsList.innerHTML = "";
      renderFields(expr, parsed.field);
      Tock.context("bad");
      Tock.react("think");
      return;
    }

    plain.textContent = desc.text;
    plain.hidden = false;
    errline.hidden = true;
    Tock.context("ok");
    Tock.react("happy");

    // @reboot has no fields and no clock times; show the token on its own and say
    // there is nothing to list.
    if (desc.reboot) {
      fieldHints.innerHTML = '<span class="field"><span class="field-val">@reboot</span>' +
        '<span class="field-name">at start-up</span></span>';
      runsList.innerHTML = '<li class="none">@reboot runs once when cron or the daemon starts, so there is no clock time to show.</li>';
      return;
    }

    renderFields(expr, null);

    var result = C.nextRuns(expr, new Date(), 6);
    if (result.impossible) {
      runsList.innerHTML = '<li class="none">That line never actually comes round ' +
        "(like the 30th of February). Check the day and month.</li>";
      return;
    }
    var now = Date.now();
    var withSec = desc.normalized.split(/\s+/).length === 6;
    runsList.innerHTML = result.runs.map(function (d) {
      var stamp = showLocal ? C.formatLocal(d, tzOffsetMin, withSec, tzName) : C.formatUTC(d, withSec);
      return '<li><span class="when">' + esc(stamp) + "</span>" +
        '<span class="away">' + esc(awayText(d.getTime() - now)) + "</span></li>";
    }).join("");
  }

  // A rough "in 3 hours" / "in 2 days" so the next run feels real.
  function awayText(ms) {
    if (ms < 0) return "now";
    var mins = Math.round(ms / 60000);
    if (mins < 1) return "in under a minute";
    if (mins < 60) return "in " + mins + " min";
    var hrs = Math.round(mins / 60);
    if (hrs < 48) return "in " + hrs + " hour" + (hrs === 1 ? "" : "s");
    var days = Math.round(hrs / 24);
    if (days < 60) return "in " + days + " days";
    var months = Math.round(days / 30);
    return "in about " + months + " months";
  }

  // The line lives in the URL so you can share it or keep it on refresh.
  function writeUrl(expr) {
    try {
      var u = new URL(window.location.href);
      if (expr && expr.trim()) u.searchParams.set("c", expr.trim());
      else u.searchParams.delete("c");
      window.history.replaceState(null, "", u);
    } catch (e) { /* older browsers: skip */ }
  }

  function readUrl() {
    try {
      var c = new URL(window.location.href).searchParams.get("c");
      return c || "";
    } catch (e) { return ""; }
  }

  // The example chips below the box.
  Array.prototype.forEach.call(document.querySelectorAll("[data-cron]"), function (chip) {
    chip.addEventListener("click", function () {
      box.value = chip.getAttribute("data-cron");
      box.focus();
      update();
    });
  });

  box.addEventListener("input", update);

  // The UTC / local toggle under the runs heading.
  if (tzBtn) {
    var zoneLabel = tzName || C.tzLabelFor(tzOffsetMin);
    tzBtn.addEventListener("click", function () {
      showLocal = !showLocal;
      tzBtn.setAttribute("aria-pressed", showLocal ? "true" : "false");
      tzBtn.textContent = showLocal ? "times in " + zoneLabel : "times in UTC";
      if (tzNote) {
        tzNote.hidden = !showLocal;
        tzNote.textContent = showLocal
          ? "Shown in " + zoneLabel + ". Cron runs in the machine's own zone, not yours, so this is only to picture when a run lands."
          : "";
      }
      update();
    });
  }

  var fromUrl = readUrl();
  box.value = fromUrl || "0 9 * * 1-5";
  update();
})();

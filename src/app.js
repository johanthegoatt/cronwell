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

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c];
    });
  }

  var FIELD_ORDER = ["minute", "hour", "dom", "month", "dow"];
  var FIELD_NAMES = {
    minute: "minute", hour: "hour", dom: "day of month", month: "month", dow: "weekday"
  };

  function renderFields(expr, badField) {
    var line = expr.trim();
    if (line.charAt(0) === "@") {
      var mapped = C.SHORTHAND[line.toLowerCase()];
      line = mapped || line;
    }
    var parts = line.split(/\s+/);
    var html = "";
    for (var i = 0; i < 5; i++) {
      var val = parts[i] || "";
      var bad = FIELD_ORDER[i] === badField;
      html += '<span class="field' + (bad ? " bad" : "") + '">' +
        '<span class="field-val">' + esc(val || "·") + "</span>" +
        '<span class="field-name">' + FIELD_NAMES[FIELD_ORDER[i]] + "</span></span>";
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
    renderFields(expr, null);
    Tock.context("ok");
    Tock.react("happy");

    var result = C.nextRuns(expr, new Date(), 6);
    if (result.impossible) {
      runsList.innerHTML = '<li class="none">That line never actually comes round ' +
        "(like the 30th of February). Check the day and month.</li>";
      return;
    }
    var now = Date.now();
    runsList.innerHTML = result.runs.map(function (d) {
      return '<li><span class="when">' + esc(C.formatUTC(d)) + "</span>" +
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

  var fromUrl = readUrl();
  box.value = fromUrl || "0 9 * * 1-5";
  update();
})();

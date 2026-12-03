// Tock, the little clock who reads your cron line back to you. Tock gives a tip
// when tapped, nods when the line makes sense, looks puzzled when it doesn't, and
// keeps quiet while you type. Everything Tock says goes through the bubble's live
// region so a screen reader hears it too. Moods come from the app, never a timer.
(function () {
  "use strict";
  var btn = document.getElementById("tock");
  var bubble = document.getElementById("tock-bubble");
  var dock = document.getElementById("tock-dock");
  var hide = document.getElementById("tock-hide");
  if (!btn) { window.Tock = { react: function () {}, context: function () {}, say: function () {} }; return; }

  var baseMood = "calm", tipKey = "start", bubbleTimer = null, flashTimer = null, taps = [], tipAt = {};

  var TIPS = {
    start: [
      "Hi, I'm Tock! Paste a cron line and I'll read it back in plain words and show when it runs next.",
      "Five boxes, left to right: minute, hour, day of the month, month, weekday. A star means every one.",
      "Stuck? Pick one of the examples below and change a number to see what it does."
    ],
    ok: [
      "A slash means every so often: */15 in the first box is every 15 minutes.",
      "Weekdays are 0 to 6 starting at Sunday, and Sunday is also 7 if you like. MON-FRI works too.",
      "Set both a day number and a weekday and the job runs on either one, not both. Catches everyone out."
    ],
    bad: [
      "Something's off in that line. The note under the box says which box and why.",
      "Each box is a star, a number, a list like 1,15,30, a range like 9-17, or a step like */5.",
      "A line has five boxes with spaces between. @daily and @hourly are shortcuts for a whole line."
    ]
  };

  function setMood(m) { btn.setAttribute("data-mood", m); }
  function say(text, ms) {
    if (dock.classList.contains("tucked")) return;
    bubble.textContent = text;
    bubble.classList.remove("pop"); void bubble.offsetWidth; bubble.classList.add("pop");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { bubble.textContent = ""; }, ms || 7000);
  }
  function flash(m, ms) {
    setMood(m);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { setMood(baseMood); }, ms || 1600);
  }
  function tip() {
    var list = TIPS[tipKey] || TIPS.start;
    var i = (tipAt[tipKey] || 0) % list.length;
    tipAt[tipKey] = i + 1;
    say(list[i]);
  }

  btn.addEventListener("click", function () {
    tip();
    var now = Date.now();
    taps = taps.filter(function (t) { return now - t < 1200; });
    taps.push(now);
    if (taps.length >= 5) { taps = []; flash("happy", 1200); say("Tick, tock, tick, tock! Alright, I'm dizzy.", 2500); }
  });
  hide.addEventListener("click", function () { dock.classList.add("tucked"); bubble.textContent = ""; });

  window.Tock = {
    react: function (m) { flash(m); },
    context: function (k) { tipKey = k; },
    say: say
  };
})();

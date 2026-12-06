/* Painterly brush trail that follows the mouse. Vanilla JS, no dependencies.
   A wide stroke made of separate "bristles": red on one edge, copper on the other,
   with a ragged dry-brush tail, in the colours of the brush strokes on the site.
   Disabled on touch / coarse pointers and with prefers-reduced-motion. */
(function () {
  "use strict";

  var mq = window.matchMedia;
  if (!mq || !mq("(hover: hover) and (pointer: fine)").matches || mq("(prefers-reduced-motion: reduce)").matches) return;

  var LIFE = 700;        // ms a point stays alive
  var MAX_POINTS = 40;
  var WIDTH = 32;        // px, full stroke width at the cursor
  var MIN_STEP = 3;      // px between stored points
  var BRISTLES = 20;

  // Site palette, from the red edge to the copper edge of the stroke.
  var PALETTE = [[85, 0, 0], [187, 0, 0], [178, 26, 26], [122, 64, 28], [166, 115, 82], [209, 157, 111]];

  var canvas = document.createElement("canvas");
  canvas.className = "paint-trail";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50;";
  document.body.appendChild(canvas);
  var ctx = canvas.getContext("2d");

  // Bristles are generated once, so the stroke keeps the same character while it is drawn.
  var bristles = [];
  for (var b = 0; b < BRISTLES; b++) {
    var pos = (b + Math.random() * 0.8) / BRISTLES;              // 0 = red edge, 1 = copper edge
    var ci = Math.min(PALETTE.length - 1, Math.max(0, Math.round(pos * (PALETTE.length - 1) + (Math.random() - 0.5) * 1.6)));
    bristles.push({
      offset: pos * 2 - 1,
      width: 1 + Math.random() * 2.4,
      alpha: 0.3 + Math.random() * 0.5,
      start: 0.08 + Math.random() * 0.6,                              // where the bristle starts along the trail: ragged tail
      dry: 0.8 + Math.random() * 0.2,                            // closer to 1 = fewer gaps
      phase: Math.random() * 10,
      rgb: PALETTE[ci]
    });
  }

  var points = [];
  var running = false;
  var vw = 0, vh = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (running) draw(performance.now());
  }

  function clearTrail() {
    points.length = 0;
    ctx.clearRect(0, 0, vw, vh);
  }

  function onMove(e) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    var last = points[points.length - 1];
    var now = performance.now();
    if (last && Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y) < MIN_STEP) {
      last.t = now;
      return;
    }
    points.push({ x: e.clientX, y: e.clientY, t: now, seed: Math.random() * 6.28 });
    if (points.length > MAX_POINTS) points.shift();
    if (!running) {
      running = true;
      requestAnimationFrame(frame);
    }
  }

  // Path through the midpoints of a polyline, using the points as quadratic control points.
  function smoothPath(list) {
    ctx.moveTo(list[0].x, list[0].y);
    for (var i = 1; i < list.length - 1; i++) {
      ctx.quadraticCurveTo(list[i].x, list[i].y, (list[i].x + list[i + 1].x) / 2, (list[i].y + list[i + 1].y) / 2);
    }
    var end = list[list.length - 1];
    ctx.lineTo(end.x, end.y);
  }

  function draw(now) {
    ctx.clearRect(0, 0, vw, vh);
    var n = points.length;
    if (n < 2) return;

    var fade = Math.max(0, 1 - (now - points[n - 1].t) / LIFE);
    if (fade <= 0) return;

    // Normal and half-width at every point. The stroke keeps its width near the cursor
    // and narrows towards the tail as points age.
    var nx = [], ny = [], half = [];
    for (var i = 0; i < n; i++) {
      var a = points[Math.max(0, i - 1)], c = points[Math.min(n - 1, i + 1)];
      var dx = c.x - a.x, dy = c.y - a.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      nx.push(-dy / len);
      ny.push(dx / len);
      var along = i / (n - 1);
      var life = Math.max(0, 1 - (now - points[i].t) / LIFE);
      half.push((WIDTH / 2) * (0.45 + 0.55 * Math.sqrt(along)) * (0.6 + 0.4 * life));
    }

    for (var k = 0; k < bristles.length; k++) {
      var br = bristles[k];
      var from = Math.floor(br.start * (n - 1));
      if (n - from < 2) continue;
      ctx.beginPath();
      var line = [];
      for (var j = from; j < n; j++) {
        // Dry brush: a bristle skips some points, which leaves gaps in the paint.
        // The gaps are tied to each point's seed, so they stay put while the trail fades.
        if (j < n - 2 && Math.sin(points[j].seed * 3.1 + br.phase) > br.dry) {
          if (line.length > 1) smoothPath(line);
          line = [];
          continue;
        }
        // Small per-point wobble keeps the edges uneven, like a real brush.
        var o = br.offset + Math.sin(points[j].seed + br.phase) * 0.07;
        line.push({ x: points[j].x + nx[j] * o * half[j], y: points[j].y + ny[j] * o * half[j] });
      }
      if (line.length > 1) smoothPath(line);
      ctx.lineWidth = br.width;
      ctx.strokeStyle = "rgba(" + br.rgb[0] + "," + br.rgb[1] + "," + br.rgb[2] + "," + (br.alpha * fade) + ")";
      ctx.stroke();
    }
  }

  function frame(now) {
    while (points.length && now - points[0].t > LIFE) points.shift();
    if (!points.length) {
      ctx.clearRect(0, 0, vw, vh);
      running = false;
      return;
    }
    draw(now);
    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("blur", clearTrail);
  document.addEventListener("visibilitychange", function () { if (document.hidden) clearTrail(); });
  document.addEventListener("mouseout", function (e) { if (!e.relatedTarget) clearTrail(); });
})();

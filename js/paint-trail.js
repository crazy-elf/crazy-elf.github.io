/* Paint trail that follows the mouse. Vanilla JS, no dependencies.
   Disabled on touch / coarse pointers and with prefers-reduced-motion. */
(function () {
  "use strict";

  var mq = window.matchMedia;
  if (!mq || !mq("(hover: hover) and (pointer: fine)").matches || mq("(prefers-reduced-motion: reduce)").matches) return;

  var LIFE = 600;        // ms a point stays alive
  var MAX_POINTS = 40;
  var MAX_WIDTH = 10;    // px at the cursor
  var MIN_STEP = 2;      // px between stored points

  var canvas = document.createElement("canvas");
  canvas.className = "paint-trail";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50;";
  document.body.appendChild(canvas);
  var ctx = canvas.getContext("2d");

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
    points.push({ x: e.clientX, y: e.clientY, t: now });
    if (points.length > MAX_POINTS) points.shift();
    if (!running) {
      running = true;
      requestAnimationFrame(frame);
    }
  }

  // Path through the midpoints of a polyline, using the points as quadratic control points.
  function smoothTo(list, moveFirst) {
    if (moveFirst) ctx.moveTo(list[0].x, list[0].y);
    else ctx.lineTo(list[0].x, list[0].y);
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

    var head = points[n - 1], tail = points[0];
    var fade = Math.max(0, 1 - (now - head.t) / LIFE);
    if (fade <= 0) return;

    // Left/right outline of a ribbon that tapers from the tail (0) to the head (MAX_WIDTH).
    var left = [], right = [], normals = [], widths = [];
    for (var i = 0; i < n; i++) {
      var a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
      var dx = b.x - a.x, dy = b.y - a.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len, ny = dx / len;
      var life = Math.max(0, 1 - (now - points[i].t) / LIFE);
      var w = (MAX_WIDTH / 2) * Math.pow(i / (n - 1), 0.8) * (0.35 + 0.65 * life);
      normals.push([nx, ny]);
      widths.push(w);
      left.push({ x: points[i].x + nx * w, y: points[i].y + ny * w });
      right.push({ x: points[i].x - nx * w, y: points[i].y - ny * w });
    }

    var grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    grad.addColorStop(0, "rgba(209,157,111,0)");
    grad.addColorStop(0.45, "rgba(209,157,111," + (0.32 * fade) + ")");
    grad.addColorStop(1, "rgba(178,26,26," + (0.62 * fade) + ")");

    var hw = widths[n - 1];
    var angle = Math.atan2(normals[n - 1][1], normals[n - 1][0]);
    ctx.beginPath();
    smoothTo(left, true);
    ctx.arc(head.x, head.y, hw, angle, angle + Math.PI, true); // round tip at the cursor
    smoothTo(right.slice().reverse(), false);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // A few thin darker bristle lines inside the newer half of the stroke.
    if (n > 6) {
      var from = Math.floor(n / 2);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = "rgba(12,8,6," + (0.28 * fade) + ")";
      var offsets = [-0.45, 0.1, 0.5];
      for (var k = 0; k < offsets.length; k++) {
        var line = [];
        for (var j = from; j < n; j++) {
          var o = offsets[k] * widths[j];
          line.push({ x: points[j].x + normals[j][0] * o, y: points[j].y + normals[j][1] * o });
        }
        ctx.beginPath();
        smoothTo(line, true);
        ctx.stroke();
      }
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

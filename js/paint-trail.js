/* Paint trail that follows the mouse. Vanilla JS, no dependencies.
   The trail is the painted stroke from assets/figma/stamp.png, bent along the mouse path:
   the dense end of the stroke sits at the cursor, the dry ragged end trails behind.
   Disabled on touch / coarse pointers and with prefers-reduced-motion. */
(function () {
  "use strict";

  var mq = window.matchMedia;
  if (!mq || !mq("(hover: hover) and (pointer: fine)").matches || mq("(prefers-reduced-motion: reduce)").matches) return;

  var LIFE = 700;        // ms a point stays alive
  var MAX_POINTS = 40;
  var WIDTH = 32;        // px, stroke width on screen
  var MIN_STEP = 3;      // px between stored mouse points
  var SAMPLE = 3;        // px between samples of the smoothed path
  var MIN_LENGTH = 160;  // px; a shorter trail shows only the dense part of the stroke
  var TAIL_FADE = 0.25;  // share of the trail that fades in from the tail

  // Geometry of the stroke in stamp.png, measured from its pixels at a reference width of 152px:
  // centre, direction of the stroke and its extent along (u) and across (v) that direction.
  // u grows from the dense end (top left) to the dry end (bottom right).
  // The numbers are rescaled to the real image width, so a 2x or 3x export of the same drawing works as is.
  var STAMP = {
    src: "assets/figma/stamp.png",
    refWidth: 152,
    cx: 64.61, cy: 80.61, angle: 52.06 * Math.PI / 180,
    umin: -95, umax: 130, vmin: -16.5, vmax: 15
  };

  var canvas = document.createElement("canvas");
  canvas.className = "paint-trail";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50;";
  document.body.appendChild(canvas);
  var ctx = canvas.getContext("2d");

  // The stroke, straightened into a horizontal strip: dry end at x = 0, dense end at x = texL.
  var tex = null, texL = 0, texW = 0;
  var img = new Image();
  img.onload = function () {
    var k = img.naturalWidth / STAMP.refWidth;
    var cx = STAMP.cx * k, cy = STAMP.cy * k;
    var umin = STAMP.umin * k, umax = STAMP.umax * k, vmin = STAMP.vmin * k, vmax = STAMP.vmax * k;
    var ux = Math.cos(STAMP.angle), uy = Math.sin(STAMP.angle);
    texL = Math.ceil(umax - umin);
    texW = Math.ceil(vmax - vmin);
    tex = document.createElement("canvas");
    tex.width = texL;
    tex.height = texW;
    // Rotate the image so the stroke axis becomes horizontal (x = umax - u, y = vmax - v).
    tex.getContext("2d").setTransform(
      -ux, uy, -uy, -ux,
      umax + cx * ux + cy * uy,
      vmax - cx * uy + cy * ux
    );
    tex.getContext("2d").drawImage(img, 0, 0);
  };
  img.src = STAMP.src;

  var points = [];
  var running = false;
  var vw = 0, vh = 0, dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    if (running) draw(performance.now());
  }

  function clear() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function clearTrail() {
    points.length = 0;
    clear();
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

  // Smooth curve through the mouse points (quadratic curves through midpoints),
  // sampled every SAMPLE px so the stroke bends without visible corners.
  function samplePath() {
    var out = [{ x: points[0].x, y: points[0].y }];
    var n = points.length;
    var from = points[0];
    function add(x0, y0, cx, cy, x1, y1) {
      var len = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
      var steps = Math.max(1, Math.ceil(len / SAMPLE));
      for (var s = 1; s <= steps; s++) {
        var t = s / steps, m = 1 - t;
        out.push({ x: m * m * x0 + 2 * m * t * cx + t * t * x1, y: m * m * y0 + 2 * m * t * cy + t * t * y1 });
      }
    }
    for (var i = 1; i < n - 1; i++) {
      var mx = (points[i].x + points[i + 1].x) / 2, my = (points[i].y + points[i + 1].y) / 2;
      add(from.x, from.y, points[i].x, points[i].y, mx, my);
      from = { x: mx, y: my };
    }
    var end = points[n - 1];
    add(from.x, from.y, (from.x + end.x) / 2, (from.y + end.y) / 2, end.x, end.y);
    return out;
  }

  function draw(now) {
    clear();
    var n = points.length;
    if (n < 2 || !tex) return;

    var fade = Math.max(0, 1 - (now - points[n - 1].t) / LIFE);
    if (fade <= 0) return;

    var path = samplePath();
    var dist = [0];
    for (var i = 1; i < path.length; i++) {
      dist.push(dist[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    }
    var total = dist[dist.length - 1];
    if (total < 1) return;

    // Texture pixels per screen pixel. The dense end of the stroke is always at the cursor;
    // a short trail uses only that part, a long one stretches the whole stroke.
    var span = Math.max(total, MIN_LENGTH);
    var texStart = texL * (1 - total / span);

    for (var k = 0; k < path.length - 1; k++) {
      var a = path[k], b = path[k + 1];
      var seg = dist[k + 1] - dist[k];
      if (seg <= 0) continue;
      var along = dist[k] / total;
      ctx.globalAlpha = fade * Math.min(1, along / TAIL_FADE);
      if (ctx.globalAlpha <= 0.01) continue;
      var c = (b.x - a.x) / seg, s = (b.y - a.y) / seg;
      ctx.setTransform(dpr * c, dpr * s, -dpr * s, dpr * c, dpr * a.x, dpr * a.y);
      var sx = texStart + (texL - texStart) * along;
      var sw = Math.max(0.5, (texL - texStart) * seg / total);
      // +0.6px overlap hides hairline seams between neighbouring slices on curves.
      ctx.drawImage(tex, sx, 0, Math.min(sw, texL - sx), texW, 0, -WIDTH / 2, seg + 0.6, WIDTH);
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    while (points.length && now - points[0].t > LIFE) points.shift();
    if (!points.length) {
      clear();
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

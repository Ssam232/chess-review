/* Design elements kit (see the Design Elements doc): small helpers, no libraries. Every call sets its end state at
   once and only then animates, so a control never waits for its effect. Reduced motion skips straight to the end. */
var FX = (function () {
  'use strict';
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function still() { return !!(mq && mq.matches); }
  function replay(el, cls) {
    if (!el || still()) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    var off = function (e) { if (e.target !== el) return; el.classList.remove(cls); el.removeEventListener('animationend', off); };
    el.addEventListener('animationend', off);
  }
  /* text state swap: Copy -> Copied */
  function swap(el, text) { if (!el || el.textContent === text) return; el.textContent = text; replay(el, 'fx-swap'); }
  function split(el, parts, cls) {
    el.textContent = '';
    parts.forEach(function (p, i) { var s = document.createElement('span'); s.className = cls; s.style.setProperty('--i', Math.min(i, 24)); s.textContent = p; el.appendChild(s); });
  }
  /* number pop-in: only when the value really changed */
  function num(el, text) {
    text = String(text); if (!el || el.textContent === text) return;
    if (still()) { el.textContent = text; return; }
    split(el, text.split(''), 'fx-d');
    clearTimeout(el._fx); el._fx = setTimeout(function () { el.textContent = text; }, 420 + 28 * Math.min(text.length, 24));
  }
  /* text reveal: plain-text elements only */
  function reveal(el) {
    if (!el || still() || el.children.length) return;
    var text = el.textContent, out = [];
    text.split(/(\s+)/).forEach(function (w) { if (w) out.push(w); });
    el.textContent = ''; var i = 0;
    out.forEach(function (w) { if (/^\s+$/.test(w)) { el.appendChild(document.createTextNode(w)); return; } var s = document.createElement('span'); s.className = 'fx-w'; s.style.setProperty('--i', Math.min(i++, 24)); s.textContent = w; el.appendChild(s); });
    clearTimeout(el._fx); el._fx = setTimeout(function () { if (el.textContent === text) el.textContent = text; }, 460 + 32 * Math.min(i, 24));
  }
  var CHECK = '<svg class="fx-check" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M5.8 10.4l2.9 2.9 5.6-6"/></svg>';
  /* input clear with dissolve: a copy of the old text blurs away over the field, which is already empty */
  function ghost(input) {
    if (!input || !input.value || still()) return;
    var r = input.getBoundingClientRect(), cs = getComputedStyle(input), g = document.createElement('div');
    g.className = 'fx-ghost'; g.setAttribute('aria-hidden', 'true'); g.textContent = input.value.slice(0, 4000);
    ['font', 'letterSpacing', 'lineHeight', 'color', 'padding', 'borderWidth', 'borderStyle', 'boxSizing', 'textAlign'].forEach(function (k) { g.style[k] = cs[k]; });
    g.style.left = r.left + 'px'; g.style.top = r.top + 'px'; g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
    if (input.tagName === 'INPUT') { g.style.whiteSpace = 'pre'; g.style.lineHeight = (r.height - 2 * parseFloat(cs.paddingTop || 0) - 2 * parseFloat(cs.borderTopWidth || 0)) + 'px'; }
    document.body.appendChild(g); g.scrollTop = input.scrollTop;
    requestAnimationFrame(function () { requestAnimationFrame(function () { g.classList.add('go'); }); });
    setTimeout(function () { g.remove(); }, 400);
  }
  function clear(input) {
    if (!input || !input.value) return;
    ghost(input); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus();
  }
  /* confetti: one burst, one canvas, gone in about a second */
  function confetti(from, colors) {
    if (still()) return;
    var r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 3, width: 0, height: 0 };
    var x = r.left + r.width / 2, y = Math.max(40, Math.min(innerHeight - 40, r.top + r.height / 2));
    var c = document.createElement('canvas'), d = Math.min(2, window.devicePixelRatio || 1), g = c.getContext('2d');
    if (!g) return;
    c.width = innerWidth * d; c.height = innerHeight * d; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999';
    document.body.appendChild(c); g.scale(d, d);
    var cols = colors || ['#f5c518', '#4aa3ff', '#ff6b5e', '#3ddc84', '#b98cff'], P = [], t0 = performance.now(), last = t0;
    for (var i = 0; i < 70; i++) { var a = -Math.PI / 2 + (Math.random() - .5) * 2.3, v = 260 + Math.random() * 380; P.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, s: (Math.random() - .5) * 14, w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, c: cols[i % cols.length] }); }
    (function tick(now) {
      var dt = Math.min(.04, (now - last) / 1000), k = (now - t0) / 1200; last = now;
      if (k >= 1) { c.remove(); return; }
      g.clearRect(0, 0, innerWidth, innerHeight); g.globalAlpha = k < .6 ? 1 : (1 - k) / .4;
      P.forEach(function (p) { p.vy += 900 * dt; p.vx *= .985; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.s * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore(); });
      requestAnimationFrame(tick);
    })(t0);
    setTimeout(function () { c.remove(); }, 2500);
  }
  /* 3D tilt: mouse only, one listener for the whole page */
  function tilt(selector, deg) {
    if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    var cur = null, raf = 0, ev = null; deg = deg || 5;
    function drop() { if (cur) { cur.style.transform = ''; cur = null; } }
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || still()) return;
      ev = e; if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0; var el = ev.target && ev.target.closest ? ev.target.closest(selector) : null;
        if (el !== cur) drop();
        if (!el) return; cur = el; var r = el.getBoundingClientRect();
        var px = (ev.clientX - r.left) / r.width - .5, py = (ev.clientY - r.top) / r.height - .5;
        el.style.transform = 'perspective(700px) rotateX(' + (-py * deg).toFixed(2) + 'deg) rotateY(' + (px * deg).toFixed(2) + 'deg)';
      });
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', drop);
  }
  return { still: still, replay: replay, swap: swap, num: num, reveal: reveal, CHECK: CHECK, ghost: ghost, clear: clear, confetti: confetti, tilt: tilt, shake: function (el) { replay(el, 'fx-shake'); } };
})();

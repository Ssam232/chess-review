/* platform.js — figures out what the app is running on and picks a layout.
   Sets classes on <html> (layout-phone / layout-tablet / layout-desktop, orient-portrait / orient-landscape,
   os-ios / os-android / os-mac / os-windows / os-linux, touch / no-touch, host-claude / host-streamlit / host-browser,
   standalone) and exposes window.PLATFORM. Fires a "platformchange" event on window when the layout changes. */
(function () {
  const root = document.documentElement;
  const ua = navigator.userAgent || "", plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
  const touchPoints = navigator.maxTouchPoints || 0;
  const mq = q => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };

  // ---- operating system (iPadOS reports itself as a Mac, so check touch too)
  let os = "other";
  if (/iPhone|iPod/.test(ua)) os = "ios";
  else if (/iPad/.test(ua) || (/Mac/.test(plat + ua) && touchPoints > 0)) os = "ios";
  else if (/Android/i.test(ua)) os = "android";
  else if (/Mac/.test(plat + ua)) os = "mac";
  else if (/Win/.test(plat + ua)) os = "windows";
  else if (/Linux|CrOS/.test(plat + ua)) os = "linux";

  // ---- browser engine (only what matters for quirks)
  const browser = /CriOS|Chrome\//.test(ua) && !/Edg\//.test(ua) ? "chrome" : /Edg\//.test(ua) ? "edge" : /Firefox|FxiOS/.test(ua) ? "firefox" : /Safari\//.test(ua) ? "safari" : "other";

  // ---- input: fine pointer (mouse) vs touch
  const coarse = mq("(pointer: coarse)"), hover = mq("(hover: hover)");
  const touch = coarse || touchPoints > 0 || "ontouchstart" in window;

  // ---- where the page is hosted
  let host = "browser";
  if (/streamlitUrl=/.test(location.search)) host = "streamlit";
  else if (/claudeusercontent|claude\.ai|frame\.claude/i.test(location.hostname + " " + (document.referrer || "")) || (window.claude && window.claude.use)) host = "claude";
  try { if (host === "browser" && location.ancestorOrigins && [...location.ancestorOrigins].some(o => /claude\.ai/.test(o))) host = "claude"; } catch (e) { }
  const standalone = mq("(display-mode: standalone)") || navigator.standalone === true;

  function viewport() {
    const vv = window.visualViewport;
    return { w: Math.round(vv ? vv.width : window.innerWidth), h: Math.round(vv ? vv.height : window.innerHeight) };
  }
  // ---- layout decision: physical device class first, then the space we actually have
  function decide() {
    const { w, h } = viewport(), short = Math.min(w, h), long = Math.max(w, h);
    const orient = w >= h ? "landscape" : "portrait";
    let layout;
    const phoneDevice = (os === "ios" || os === "android") && short < 600 && /Mobile|iPhone|Android/.test(ua);
    if (w < 700 && orient === "portrait") layout = "phone";                       // narrow portrait: phone UI
    else if (phoneDevice || (touch && short < 500)) layout = orient === "portrait" ? "phone" : "phone-landscape";
    else if (w < 1100) layout = "tablet";
    else layout = "desktop";
    return { layout, orient, w, h, short, long };
  }
  const P = window.PLATFORM = { os, browser, touch, coarse, hover, host, standalone, dpr: window.devicePixelRatio || 1 };
  let last = "";
  function apply() {
    const d = decide(); Object.assign(P, d);
    P.isPhone = d.layout === "phone" || d.layout === "phone-landscape"; P.isTablet = d.layout === "tablet"; P.isDesktop = d.layout === "desktop";
    const cls = [`layout-${d.layout}`, `orient-${d.orient}`, `os-${os}`, `browser-${browser}`, touch ? "touch" : "no-touch", `host-${host}`, standalone ? "standalone" : ""];
    const key = cls.join(" ");
    root.className = root.className.split(/\s+/).filter(c => c && !/^(layout|orient|os|browser|host)-|^(touch|no-touch|standalone)$/.test(c)).concat(cls.filter(Boolean)).join(" ");
    root.style.setProperty("--vw", d.w + "px"); root.style.setProperty("--vh", d.h + "px");
    if (key !== last) { last = key; window.dispatchEvent(new CustomEvent("platformchange", { detail: P })); }
  }
  apply();
  let t; const later = () => { clearTimeout(t); t = setTimeout(apply, 80); };
  window.addEventListener("resize", later); window.addEventListener("orientationchange", later);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", later);
  // late hosts (the Claude runtime appears after load)
  setTimeout(() => { if (P.host === "browser" && window.claude && window.claude.use) { P.host = "claude"; host = "claude"; last = ""; apply(); } }, 1500);

  // small helpers other scripts can use
  P.haptic = kind => { try { if (navigator.vibrate && touch) navigator.vibrate(kind === "bad" ? [30, 40, 30] : kind === "good" ? 18 : 8); } catch (e) { } };
})();

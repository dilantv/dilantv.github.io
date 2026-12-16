/* Dilan TV — browser APK / app download system
 * ---------------------------------------------------------------------------
 * Reusable, dependency-free. Streams the file to show real progress, computes
 * its SHA-256 when the browser exposes it, and hands the finished bytes to the
 * user as a save. It NEVER runs the file. If streaming is impossible (cross
 * origin without CORS) it falls back to a plain <a download> navigation.
 *
 *   DILANTV.downloads.load()             -> Promise<config>  (api > json > inline)
 *   DILANTV.downloads.mount(el, cfg)     -> renders the 4 platform cards
 * ------------------------------------------------------------------------- */
(function () {
  "use strict";

  var T = function (k, p) { return DILANTV.i18n.t(k, p); };
  var APK_MIME = "application/vnd.android.package-archive";

  /* ---- target table (which config key feeds which card) ------------------ */
  var ICONS = {
    android: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="5" width="12" height="15" rx="2.5"/><path d="M9 2.5 10.5 5M15 2.5 13.5 5M9.5 10h.01M14.5 10h.01M10 16h4"/></svg>',
    tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12.5" rx="2"/><path d="M8 21h8M12 18.5V21"/></svg>',
    web: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18"/></svg>',
    ios: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 5.5h3M11 18.8h2"/></svg>',
    reseller: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7.5" width="18" height="12" rx="2"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 12h18M10.5 12v2h3v-2"/></svg>'
  };

  var TARGETS = [
    { key: "android", kind: "apk", urlKey: "androidApkUrl", icon: "🤖", titleKey: "dl.androidTitle", descKey: "dl.androidDesc", stepKey: "dl.stepAndroid", showAndroid: true },
    { key: "tv", kind: "apk", urlKey: "androidTvApkUrl", icon: "📺", titleKey: "dl.tvTitle", descKey: "dl.tvDesc", stepKey: "dl.stepTv", showAndroid: true },
    { key: "web", kind: "open", urlKey: "webAppUrl", icon: "🌐", titleKey: "dl.webTitle", descKey: "dl.webDesc", stepKey: "dl.stepWeb", showAndroid: false },
    { key: "ios", kind: "open", urlKey: "iosUrl", icon: "📱", titleKey: "dl.iosTitle", descKey: "dl.iosDesc", stepKey: "dl.stepIos", showAndroid: false },
    { key: "reseller", kind: "open", urlKey: "resellerAppUrl", icon: "🧑💼", titleKey: "dl.resellerTitle", descKey: "dl.resellerDesc", stepKey: "dl.stepReseller", showAndroid: false }
  ];

  /* ---- helpers ----------------------------------------------------------- */
  function isAbs(u) { return /^https?:\/\//i.test(u || ""); }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n <= 0) return "";
    var u = ["o", "Ko", "Mo", "Go"], i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(n < 10 ? 1 : 0)) + " " + u[i];
  }
  function today(o) { return o && o.releaseDate ? o.releaseDate : ""; }

  async function fetchJSON(url) {
    var r = await fetch(url, { cache: "no-store", headers: { "Accept": "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }

  function mergeTargets(base, over) {
    base = base || {}; over = over || {};
    var out = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    for (k in over) if (Object.prototype.hasOwnProperty.call(over, k)) out[k] = over[k];
    var bt = base.targets || {}, ot = over.targets || {}, mt = {};
    var keys = {};
    for (k in bt) keys[k] = 1;
    for (k in ot) keys[k] = 1;
    for (k in keys) mt[k] = Object.assign({}, bt[k] || {}, ot[k] || {});
    out.targets = mt;
    return out;
  }

  function resolveTarget(cfg, t) {
    var o = Object.assign({}, cfg, (cfg.targets && cfg.targets[t.key]) || {});
    o.url = (cfg.targets && cfg.targets[t.key] && cfg.targets[t.key].url) || cfg[t.urlKey] || "";
    o.status = (cfg.targets && cfg.targets[t.key] && cfg.targets[t.key].status) || cfg.status || "available";
    return o;
  }

  /* ---- config resolution: api > data/downloads.json > inline ------------ */
  async function load() {
    var cfg = mergeTargets(window.DILANTV.DOWNLOADS || {}, {});
    var chain = (window.DILANTV.SOURCES && DILANTV.SOURCES.downloads) || [];
    var source = "inline";
    for (var i = 0; i < chain.length; i++) {
      try {
        if (chain[i] === "api") {
          var base = window.DILANTV.API_BASE || "";
          cfg = mergeTargets(cfg, await fetchJSON((base || "") + "/api/public/downloads"));
          source = "api";
        } else if (chain[i] && /\.json$/i.test(chain[i])) {
          cfg = mergeTargets(cfg, await fetchJSON(chain[i]));
          source = "local";
        }
        break;
      } catch (e) { /* try the next source */ }
    }
    cfg.__source = source;
    return cfg;
  }

  /* ---- card rendering ---------------------------------------------------- */
  function statusBadge(status) {
    var map = { available: "dl.available", coming_soon: "dl.comingSoon", maintenance: "dl.maintenance" };
    var cls = { available: "is-ok", coming_soon: "is-soon", maintenance: "is-maint" };
    return '<span class="dl-badge ' + (cls[status] || "is-soon") + '">' + T(map[status] || "dl.comingSoon") + "</span>";
  }
  function metaRow(labelKey, value) {
    if (!value) return "";
    return '<div class="dl-meta-item"><span class="dl-meta-k">' + T(labelKey) + '</span><span class="dl-meta-v">' + value + "</span></div>";
  }

  function cardHTML(cfg, t) {
    var o = resolveTarget(cfg, t);
    if (!o.url) o.status = "coming_soon";
    var has = !!o.url && o.status !== "coming_soon" && o.status !== "maintenance";
    var size = o.fileSize ? fmtBytes(o.fileSize) : "";
    var mins = t.showAndroid ? (o.minimumAndroidVersion || "") : "";
    var label = t.kind === "apk" ? T("dl.download") : T("dl.open");

    var cta = has
      ? '<button type="button" class="btn dl-go" data-target="' + t.key + '">' + t.icon + " " + label + "</button>"
      : '<button type="button" class="btn dl-go is-disabled" disabled>' + t.icon + " " + T("common.comingSoon") + "</button>";

    return '' +
      '<article class="dl-card glass" data-target="' + t.key + '">' +
        '<header class="dl-card-head">' +
          '<span class="dl-ic" aria-hidden="true">' + (ICONS[t.key] || t.icon) + "</span>" +
          '<div class="dl-card-t"><h3>' + T(t.titleKey) + "</h3><p>" + T(t.descKey) + "</p></div>" +
          statusBadge(o.status) +
        "</header>" +
        '<div class="dl-meta">' +
          metaRow("dl.version", o.version) +
          metaRow("dl.size", size) +
          metaRow("dl.updated", today(o)) +
          metaRow("dl.minAndroid", mins ? mins + "+" : "") +
        "</div>" +
        '<div class="dl-progress" hidden><div class="dl-bar"><i></i></div><p class="dl-state" role="status" aria-live="polite"></p></div>' +
        '<div class="dl-actions">' + cta +
          '<a class="dl-manual" hidden>' + T("dl.openManual") + "</a>" +
        "</div>" +
        '<p class="dl-step">' + T(t.stepKey) + "</p>" +
      "</article>";
  }

  function render(el, cfg) {
    el.setAttribute("data-source", cfg.__source || "inline");
    var html = "";
    for (var i = 0; i < TARGETS.length; i++) html += cardHTML(cfg, TARGETS[i]);
    html += '<p class="dl-note">🔒 ' + T("dl.noAutoInstall") + "</p>";
    el.innerHTML = html;
    var btns = el.querySelectorAll(".dl-go:not(.is-disabled)");
    for (i = 0; i < btns.length; i++) btns[i].addEventListener("click", onClick);
  }

  /* ---- download state machine ------------------------------------------- */
  function setState(card, state, text, pct) {
    var box = card.querySelector(".dl-progress");
    var bar = card.querySelector(".dl-bar > i");
    var st = card.querySelector(".dl-state");
    box.hidden = false;
    st.textContent = text || "";
    if (pct == null || isNaN(pct)) { bar.style.width = ""; bar.parentNode.classList.add("is-indeterminate"); }
    else { bar.parentNode.classList.remove("is-indeterminate"); bar.style.width = Math.max(0, Math.min(100, pct)) + "%"; }
    card.setAttribute("data-state", state);
  }
  function clearState(card) {
    var box = card.querySelector(".dl-progress");
    if (box) box.hidden = true;
  }

  function busy(card) { return card.getAttribute("data-busy") === "1"; }
  function lock(card, on) {
    card.setAttribute("data-busy", on ? "1" : "0");
    var b = card.querySelector(".dl-go");
    if (b) b.disabled = on || b.classList.contains("is-disabled");
  }

  function manualLink(card, url) {
    var a = card.querySelector(".dl-manual");
    if (!a) return;
    a.href = url; a.setAttribute("download", "DilanTV.apk"); a.hidden = false;
  }

  /* Cross-origin / unsupported streaming: ask the browser to download directly. */
  function directDownload(url) {
    var a = document.createElement("a");
    a.href = url;
    a.target = "_self";
    a.rel = "noopener";
    a.setAttribute("download", "");
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 1500);
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename; a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  function sha256Hex(uint8) {
    if (!(window.crypto && crypto.subtle && crypto.subtle.digest)) return Promise.resolve(null);
    return crypto.subtle.digest("SHA-256", uint8).then(function (buf) {
      var b = new Uint8Array(buf), s = "";
      for (var i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
      return s;
    });
  }

  async function streamToChunks(url, onProgress) {
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var res = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error("HTTP " + res.status);
    var total = Number(res.headers.get("Content-Length")) || 0;
    var ctype = res.headers.get("Content-Type") || "";
    var chunks = [], received = 0;
    if (res.body && res.body.getReader) {
      var reader = res.body.getReader();
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        chunks.push(step.value);
        received += step.value.length;
        onProgress(received, total);
      }
    } else {
      var buf = new Uint8Array(await res.arrayBuffer());
      chunks.push(buf); received = buf.length; onProgress(received, total);
    }
    return { chunks: chunks, received: received, total: total, ctype: ctype };
  }

  async function onClick(e) {
    var btn = e.currentTarget;
    var card = btn.closest(".dl-card");
    var key = btn.getAttribute("data-target");
    var t = null;
    for (var i = 0; i < TARGETS.length; i++) if (TARGETS[i].key === key) t = TARGETS[i];
    var cfg = active.cfg, o = resolveTarget(cfg, t);
    if (!o.url || busy(card)) return;

    /* Web app / iOS: plain navigation, no download machinery. */
    if (t.kind === "open") {
      window.open(o.url, key === "ios" ? "_self" : "_blank", "noopener");
      return;
    }

    lock(card, true);
    var a = card.querySelector(".dl-manual"); if (a) a.hidden = true;

    try {
      setState(card, "preparing", T("dl.preparing"));
      var out = await streamToChunks(o.url, function (done, total) {
        if (total) setState(card, "downloading", T("dl.downloading", { p: Math.round(done / total * 100) }), done / total * 100);
        else setState(card, "downloading", T("dl.downloadingBytes", { done: fmtBytes(done), total: "…" }));
      });

      setState(card, "verifying", T("dl.verifying"));
      var blob = new Blob(out.chunks, { type: APK_MIME });
      var verifyMsg = T("dl.verifyNone"), verifyCls = "";
      if (o.sha256) {
        try {
          var all = new Uint8Array(await blob.arrayBuffer());
          var got = await sha256Hex(all);
          if (got == null) { verifyMsg = T("dl.verifySkip"); verifyCls = "is-skip"; }
          else if (got.toLowerCase() === String(o.sha256).toLowerCase()) { verifyMsg = T("dl.verifyOk"); verifyCls = "is-ok"; }
          else { verifyMsg = T("dl.verifyFail"); verifyCls = "is-bad"; }
        } catch (err) { verifyMsg = T("dl.verifySkip"); verifyCls = "is-skip"; }
      }
      if (verifyCls === "is-bad") {
        setState(card, "error", verifyMsg);
        card.querySelector(".dl-state").className = "dl-state " + verifyCls;
        lock(card, false);
        manualLink(card, o.url);
        return;
      }

      var name = (o.filename || "DilanTV.apk");
      saveBlob(blob, name);
      setState(card, "done", T("dl.done", { name: name + (o.fileSize ? " · " + fmtBytes(o.fileSize) : "") }), 100);
      var st = card.querySelector(".dl-state");
      st.className = "dl-state is-ok";
      if (verifyMsg) st.textContent += " — " + verifyMsg;
      lock(card, false);
    } catch (err) {
      /* Streaming blocked (CORS/aborted) -> direct download fallback. */
      setState(card, "fallback", T("dl.fallbackStarted"));
      manualLink(card, o.url);
      directDownload(o.url);
      var goDirect = document.createElement("button");
      goDirect.type = "button"; goDirect.className = "btn dl-retry";
      goDirect.textContent = T("dl.retry");
      goDirect.addEventListener("click", function () { clearState(card); onClick({ currentTarget: btn }); });
      var act = card.querySelector(".dl-actions");
      if (!act.querySelector(".dl-retry")) act.appendChild(goDirect);
      lock(card, false);
    }
  }

  var active = { cfg: null };

  async function mount(el) {
    try {
      active.cfg = await load();
    } catch (e) {
      active.cfg = mergeTargets(window.DILANTV.DOWNLOADS || {}, {});
      active.cfg.__source = "inline";
    }
    render(el, active.cfg);
  }

  /* Re-render static labels when the language changes (keep config). */
  function relabel(el) {
    if (active.cfg) render(el, active.cfg);
  }

  window.DILANTV = window.DILANTV || {};
  DILANTV.downloads = { load: load, mount: mount, relabel: relabel, fmtBytes: fmtBytes, targets: TARGETS };
})();

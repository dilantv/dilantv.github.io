/* Dilan TV — landing orchestration
 * Language switch, theme, mobile nav, tabs, reveal, live panel data,
 * downloads + resellers bootstrap, iOS install sheet.                          */
(function () {
  "use strict";
  var T = function (k, p) { return DILANTV.i18n.t(k, p); };

  /* ---- small utils ------------------------------------------------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---- theme ------------------------------------------------------------- */
  function initTheme() {
    var saved = store("dilan_theme");
    var sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.setAttribute("data-theme", saved || (sysDark ? "dark" : "light"));
    var btn = $("#themeBtn");
    if (btn) btn.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      store("dilan_theme", next);
    });
  }

  /* ---- mobile nav -------------------------------------------------------- */
  function initNav() {
    var burger = $("#navBurger"), menu = $("#navMenu");
    function setMenu(open) {
      if (!menu) return;
      menu.classList.toggle("is-open", open);
      if (burger) burger.setAttribute("aria-expanded", open ? "true" : "false");
      document.body.style.overflow = open ? "hidden" : "";
    }
    if (burger && menu) burger.addEventListener("click", function () { setMenu(!menu.classList.contains("is-open")); });
    $$("#navMenu a").forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && menu && menu.classList.contains("is-open")) setMenu(false); });
  }

  /* ---- feature tabs (also drives Movies / Series / Sports nav) ----------- */
  function showTab(name) {
    $$("[data-tab]").forEach(function (b) {
      var on = b.getAttribute("data-tab") === name;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    $$("[data-panel]").forEach(function (p) { p.hidden = p.getAttribute("data-panel") !== name; });
  }
  function initTabs() {
    var tabs = $$("[data-tab]");
    var panels = $$("[data-panel]");
    /* Complete the ARIA tabs pattern (container already has role="tablist"):
     * ids + aria-controls + tabpanel roles + roving tabindex + arrow-key nav. */
    tabs.forEach(function (b) {
      var name = b.getAttribute("data-tab");
      var panel = panels.filter(function (p) { return p.getAttribute("data-panel") === name; })[0];
      b.id = b.id || ("tab-" + name);
      b.setAttribute("aria-controls", "panel-" + name);
      if (panel) {
        panel.id = panel.id || ("panel-" + name);
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-labelledby", b.id);
        panel.setAttribute("tabindex", "0");
      }
      b.addEventListener("click", function () { showTab(name); });
      b.addEventListener("keydown", function (e) {
        var i = tabs.indexOf(b), n = -1, rtl = document.documentElement.getAttribute("dir") === "rtl";
        if (e.key === "ArrowRight") n = rtl ? i - 1 : i + 1;
        else if (e.key === "ArrowLeft") n = rtl ? i + 1 : i - 1;
        else if (e.key === "ArrowDown") n = i + 1;
        else if (e.key === "ArrowUp") n = i - 1;
        else if (e.key === "Home") n = 0;
        else if (e.key === "End") n = tabs.length - 1;
        if (n > -1) { e.preventDefault(); n = (n + tabs.length) % tabs.length; tabs[n].focus(); showTab(tabs[n].getAttribute("data-tab")); }
      });
    });
    $$("[data-goto-tab]").forEach(function (a) {
      a.addEventListener("click", function () { setTimeout(function () { showTab(a.getAttribute("data-goto-tab")); }, 200); });
    });
    /* Reflect the initial state (aria-selected / tabindex) before first interaction. */
    var active = tabs.filter(function (b) { return b.classList.contains("is-active"); })[0] || tabs[0];
    if (active) showTab(active.getAttribute("data-tab"));
  }

  /* ---- reveal on scroll -------------------------------------------------- */
  function initReveal() {
    var els = $$(".reveal");
    if (!("IntersectionObserver" in window)) { els.forEach(function (e) { e.classList.add("in"); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---- copy buttons + share --------------------------------------------- */
  function copy(text, btn, done) {
    var finish = function () { if (btn) { var old = btn.textContent; btn.textContent = T("common.copied"); setTimeout(function () { btn.textContent = old; }, 1800); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(finish, finish);
    else { var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove(); finish(); }
  }
  function initCopy() {
    $$("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sel = btn.getAttribute("data-copy"), src = sel ? $(sel) : null;
        copy(src ? src.textContent : btn.getAttribute("data-copy-value") || location.href, btn);
      });
    });
  }

  /* ---- live panel data (codes.json / panel.json) ------------------------- */
  function fetchJSON(url) { return fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }); }
  /* Force an explicit :port in the displayed server address. Built by hand
   * because the URL API drops :80 / :443 (they are the scheme defaults). */
  function withPort(raw, port) {
    if (!raw) return "";
    port = (port == null) ? ((window.DILANTV.SITE && DILANTV.SITE.panelPort) || "") : String(port);
    if (!port) return raw;
    try {
      var u = new URL(raw, location.href);
      var scheme = u.protocol;
      if (port === "80") scheme = "http:";
      else if (port === "443") scheme = "https:";
      var path = (u.pathname === "/" && !u.search && !u.hash) ? "" : u.pathname + u.search + u.hash;
      return scheme + "//" + u.hostname + ":" + port + path;
    } catch (e) { return raw; }
  }
  function initPanelData() {
    fetchJSON("codes.json?v=174").then(function (d) {
      var c = $("#tvCode"), a = $("#tvCodeApk");
      if (c) c.textContent = d.tv_code ? String(d.tv_code) : (d.short ? String(d.short).replace(/^https?:\/\//, "") : "—");
      if (a && d.short_apk) a.textContent = String(d.short_apk).replace(/^https?:\/\//, "");
    }).catch(function () {});
    fetchJSON("panel.json").then(function (p) {
      var s = $("#xtServer"), m = $("#m3uUrl");
      var port = (p.port != null && p.port !== "") ? p.port : ((window.DILANTV.SITE && DILANTV.SITE.panelPort) || "");
      if (s) s.textContent = withPort(p.url || "", port);
      if (m) m.textContent = withPort((p.url || "") + "/playlist.m3u?username=dilan&password=dilan", port);
    }).catch(function () {});
  }

  /* ---- iOS install sheet ------------------------------------------------- */
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function isSafari() { return isIOS() && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|mercury|GSA/.test(navigator.userAgent); }
  function isStandalone() { return navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches); }
  function initIOS() {
    var sheet = $("#iosSheet"), body = $("#iosBody"), box = $("#iosBox");
    if (!sheet) return;
    var lastFocus = null;
    function renderSheet() {
      var app = (window.DILANTV.DOWNLOADS && DILANTV.DOWNLOADS.iosUrl) || "ios.html";
      var installed = isStandalone() || store("dilan_installed") === "1";
      var html = "";
      if (installed) {
        html = "<h3>" + T("ios.done") + '</h3><div class="cta2"><a class="btn" href="' + app + '">' + T("ios.open") + "</a></div>";
      } else {
        html = "<h3>" + T("ios.title") + '</h3><p class="small">' + T("ios.intro") + "</p>";
        if (isIOS() && !isSafari()) {
          html += '<div class="step"><div class="n">!</div><div>' + T("ios.needSafari") + "</div></div>";
        } else {
          for (var i = 1; i <= 4; i++) html += '<div class="step"><div class="n">' + i + "</div><div>" + T("ios.step" + i) + "</div></div>";
        }
        html += '<div class="cta2"><a class="btn" href="' + app + '">' + T("ios.open") + "</a></div>";
      }
      body.innerHTML = html;
    }
    function open() {
      lastFocus = document.activeElement;
      sheet.classList.add("open"); sheet.setAttribute("aria-hidden", "false");
      renderSheet();
      if (!box.hasAttribute("tabindex")) box.setAttribute("tabindex", "-1");
      var f = box.querySelector(".sheet-x") || box;
      if (f && f.focus) f.focus();
    }
    function close() {
      sheet.classList.remove("open"); sheet.setAttribute("aria-hidden", "true");
      if (lastFocus && lastFocus.focus) lastFocus.focus();
      lastFocus = null;
    }
    DILANTV.ios = { open: open, close: close, render: renderSheet };
    $("#iosClose").addEventListener("click", close);
    sheet.addEventListener("click", function (e) { if (e.target === sheet) close(); });
    function focusables() {
      return $$("a[href],button:not([disabled]),input,select,textarea,[tabindex]", box)
        .filter(function (el) { return el.offsetParent !== null || el === box; });
    }
    document.addEventListener("keydown", function (e) {
      if (!sheet.classList.contains("open")) return;
      if (e.key === "Escape") { close(); return; }
      if (e.key !== "Tab") return;
      var f = focusables();
      if (!f.length) { e.preventDefault(); box.focus(); return; }
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || a === box)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    });
    if (isStandalone()) store("dilan_installed", "1");
  }

  /* ---- contact + social + footer year ------------------------------------ */
  function initContact() {
    var s = DILANTV.SITE || {};
    var host = $("#contactLinks");
    if (host) {
      var escA = function (v) { return String(v || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
      var html = '<a class="btn" href="#resellers">📍 ' + T("contact.resellersCta") + "</a>";
      if (s.contactEmail) html += '<a class="btn ghost" href="mailto:' + escA(s.contactEmail) + '">✉️ ' + T("contact.email") + "</a>";
      if (s.contactPhone) html += '<a class="btn ghost" href="tel:' + String(s.contactPhone).replace(/[^\d+]/g, "") + '">📞 ' + T("contact.phone") + "</a>";
      if (s.contactWhatsApp) html += '<a class="btn ghost" href="' + escA(s.contactWhatsApp) + '" target="_blank" rel="noopener">💬 WhatsApp</a>';
      host.innerHTML = html;
    }
    var foot = $("#footContact");
    if (foot) {
      var f = "";
      if (s.contactEmail) f += '<a href="mailto:' + String(s.contactEmail).replace(/"/g, "&quot;") + '">✉️ ' + String(s.contactEmail).replace(/</g, "&lt;") + "</a>";
      if (s.contactPhone) f += '<a href="tel:' + String(s.contactPhone).replace(/[^\d+]/g, "") + '">📞 ' + String(s.contactPhone).replace(/</g, "&lt;") + "</a>";
      if (s.contactWhatsApp) f += '<a href="' + String(s.contactWhatsApp).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener">💬 WhatsApp</a>';
      foot.innerHTML = f;
    }
  }
  function initSocial() {
    var s = (DILANTV.SITE && DILANTV.SITE.social) || {};
    var col = $("#socialCol"), list = $("#socialList");
    if (!col || !list) return;
    var keys = Object.keys(s).filter(function (k) { return s[k]; });
    if (!keys.length) { col.hidden = true; return; }
    list.innerHTML = keys.map(function (k) {
      return '<li><a href="' + s[k] + '" target="_blank" rel="noopener">' + k.charAt(0).toUpperCase() + k.slice(1) + "</a></li>";
    }).join("");
    col.hidden = false;
  }
  function setRights() { var r = $("#rights"); if (r) r.textContent = T("foot.rights", { year: new Date().getFullYear() }); }

  /* ---- dynamic modules --------------------------------------------------- */
  function addIosButton() {
    var dl = $("#downloadGrid"); if (!dl) return;
    var iosStep = dl.querySelector('[data-target="ios"] .dl-step');
    if (!iosStep || iosStep.querySelector(".dl-ios")) return;
    var b = document.createElement("button");
    b.type = "button"; b.className = "btn ghost sm dl-ios"; b.textContent = "📲 " + T("ios.install");
    b.addEventListener("click", function () { DILANTV.ios && DILANTV.ios.open(); });
    iosStep.appendChild(b);
  }
  function bootModules() {
    var dl = $("#downloadGrid");
    if (dl && DILANTV.downloads) DILANTV.downloads.mount(dl).then(addIosButton);
    var res = $("#resellers");
    if (res && DILANTV.resellers) DILANTV.resellers.mount(res);
  }

  /* ---- boot -------------------------------------------------------------- */
  document.addEventListener("DOMContentLoaded", function () {
    var lang = DILANTV.i18n.detect();
    initTheme(); initNav(); initTabs(); initReveal(); initCopy(); initPanelData(); initIOS();
    initContact(); initSocial();

    $$("[data-set-lang]").forEach(function (b) { b.addEventListener("click", function () { DILANTV.i18n.setLang(b.getAttribute("data-set-lang")); }); });
    DILANTV.i18n.setLang(lang);

    setRights();
    var can = $("#canonical"); if (can && DILANTV.CANONICAL_BASE) can.href = DILANTV.CANONICAL_BASE.replace(/\/?$/, "/");

    bootModules();

    window.addEventListener("dilan:lang", function () {
      if (DILANTV.downloads && $("#downloadGrid")) { DILANTV.downloads.relabel($("#downloadGrid")); addIosButton(); }
      if (DILANTV.resellers && $("#resellers")) DILANTV.resellers.relabel();
      if (DILANTV.ios) DILANTV.ios.render();
      initContact(); setRights();
    });
  });
})();

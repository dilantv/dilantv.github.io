/* Dilan TV — reseller portal logic
 * Login, offline-tolerant profile cache, persistent sidebar, and pricing shown
 * in the reseller's OWN market currency (DZD / CAD / EUR / USD).             */
(function () {
  "use strict";
  var T = function (k, p) { return DILANTV.i18n.t(k, p); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var TOKEN_KEY = "dilan_reseller_token", CACHE_KEY = "dilan_reseller_profile";
  var LOCALE = { DZ: "fr-DZ", CA: "en-CA", FR: "fr-FR", US: "en-US" };
  var state = { token: null, profile: null, offline: false, view: "dashboard" };

  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function api(path, opts) {
    opts = opts || {};
    var base = window.DILANTV.API_BASE || "";
    var headers = Object.assign({ "Accept": "application/json" }, opts.headers || {});
    if (state.token) headers["Authorization"] = "Bearer " + state.token;
    if (opts.body) headers["Content-Type"] = "application/json";
    return fetch(base + path, {
      method: opts.method || "GET", headers: headers, cache: "no-store",
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
  }

  function money(amount, ccy, market) {
    if (amount == null || amount === "") return "—";
    var loc = DILANTV.i18n.getLang() === "ar" ? "ar" : (LOCALE[market] || "en-US");
    var frac = (Number(amount) % 1) ? 2 : 0;
    try { return new Intl.NumberFormat(loc, { style: "currency", currency: ccy, maximumFractionDigits: frac }).format(amount); }
    catch (e) { return Number(amount).toLocaleString() + " " + ccy; }
  }
  function period(p) { return T("portal.period." + (p || "month")); }

  /* ---- views ---- */
  function statCard(k, v) {
    return '<div class="stat-card"><div class="k">' + T(k) + '</div><div class="v">' + esc(v) + "</div></div>";
  }
  function tierName(pf) {
    var rt = pf.pricing && pf.pricing.resellerTier;
    return (rt && rt.id) ? rt.id : (pf.tier || "starter");
  }
  function growthBars(g) {
    var data = (g && (g.base || g.conservative)) || [];
    if (!data.length) return "";
    var max = Math.max.apply(null, data) || 1;
    return '<div class="growth">' + data.map(function (n) {
      return '<i style="height:' + Math.max(4, Math.round(n / max * 100)) + '%"></i>';
    }).join("") + "</div>" +
      '<div class="legend">' +
      '<span><b style="background:var(--a2)"></b>base ' + esc(data[data.length - 1]) + "</span>" +
      (g.optimistic ? '<span><b style="background:var(--a1)"></b>optimistic ' + esc(g.optimistic[g.optimistic.length - 1]) + "</span>" : "") +
      (g.conservative ? '<span><b style="background:var(--muted)"></b>conservative ' + esc(g.conservative[g.conservative.length - 1]) + "</span>" : "") +
      "</div>";
  }
  function nextStep(pf) {
    var rules = (pf.pricing && pf.pricing.upgradeRules) || [];
    if (!rules.length) return "";
    var n = Number(pf.subscribers) || 0, next = null;
    for (var i = 0; i < rules.length; i++) {
      var m = />=?\s*(\d+)/.exec(rules[i].when || "");
      if (m && Number(m[1]) > n) { next = rules[i]; break; }
    }
    if (!next) next = rules[rules.length - 1];
    return '<div class="card"><h3>' + T("portal.upgrade") + '</h3><p class="hint">' +
      esc(next.when || "") + " → " + esc(next.action || "") + "</p></div>";
  }

  function viewDashboard(pf) {
    return '<div class="stats">' +
        statCard("portal.dash.subs", pf.subscribers) +
        statCard("portal.dash.credits", pf.credits) +
        statCard("portal.dash.tier", tierName(pf)) +
      "</div>" +
      '<div class="card"><h3>' + T("portal.growth") + "</h3>" + growthBars(pf.pricing && pf.pricing.growth) + "</div>" +
      nextStep(pf);
  }

  function viewPricing(pf) {
    var pr = pf.pricing || {}, ccy = pr.currency || pf.currency, market = pr.market, rt = pr.resellerTier;
    var rows = (pr.tiers || []).map(function (t) {
      return "<tr><td>" + esc(t.name || period(t.period)) + '</td><td class="price">' +
        money(t.price, ccy, market) + "</td></tr>";
    }).join("");
    var table = rows
      ? '<table class="pt"><thead><tr><th>' + T("portal.pricing.plan") + '</th><th class="price">' +
        T("portal.pricing.price") + "</th></tr></thead><tbody>" + rows + "</tbody></table>"
      : '<p class="hint">—</p>';
    var terms = "";
    if (rt) {
      terms = '<div class="card"><h3>' + T("portal.pricing.wholesale") + '</h3>' +
        '<table class="pt"><tbody>' +
        "<tr><td>" + T("portal.pricing.wholesale") + '</td><td class="price">' + money(rt.wholesale, ccy, market) + "</td></tr>" +
        "<tr><td>" + T("portal.pricing.retail") + '</td><td class="price">' + money(rt.suggestedRetail, ccy, market) + "</td></tr>" +
        "<tr><td>" + T("portal.pricing.margin") + '</td><td class="price"><span class="pct">' + esc(rt.marginPct != null ? rt.marginPct + "%" : "—") + "</span></td></tr>" +
        (rt.minVolume != null ? "<tr><td>min. " + T("portal.subscribers") + '</td><td class="price">' + esc(rt.minVolume) + "</td></tr>" : "") +
        "</tbody></table></div>";
    }
    return '<div class="card"><h3>' + T("portal.pricing.title") + '</h3><p class="hint">' +
      T("portal.pricing.sub") + "</p>" + table + "</div>" + terms;
  }
  function viewSubscribers(pf) {
    return '<div class="card"><h3>' + T("portal.subs.title") + "</h3>" +
      '<div class="stats" style="margin:12px 0 0">' + statCard("portal.dash.subs", pf.subscribers) + "</div>" +
      '<p class="hint" style="margin-top:12px">' + T("portal.subs.note") + "</p></div>";
  }
  function viewCredits(pf) {
    return '<div class="card"><h3>' + T("portal.credits.title") + "</h3>" +
      '<div class="stats" style="margin:12px 0 0">' + statCard("portal.credits.balance", pf.credits) + "</div>" +
      '<p class="hint" style="margin-top:12px">' + T("portal.credits.note") + "</p></div>";
  }
  function viewGuide() {
    return '<div class="card guide"><h3>' + T("portal.guide.title") + "</h3><ol>" +
      ["1", "2", "3", "4"].map(function (i) { return "<li>" + T("portal.guide." + i) + "</li>"; }).join("") +
      "</ol></div>";
  }
  function renderView(pf) {
    var map = { dashboard: viewDashboard, pricing: viewPricing, subscribers: viewSubscribers, credits: viewCredits, guide: viewGuide };
    return (map[state.view] || viewDashboard)(pf);
  }

  /* ---- shell ---- */
  function setConn() {
    var el = $("#conn"), tx = $("#connText");
    if (!el) return;
    el.classList.toggle("is-ok", !state.offline);
    el.classList.toggle("is-off", state.offline);
    if (tx) tx.textContent = state.offline ? T("portal.offline") : T("portal.online");
    var b = $("#offlineBanner"); if (b) b.hidden = !state.offline;
  }
  function render() {
    var pf = state.profile; if (!pf) return;
    $("#whoName").textContent = (pf.name || pf.business || pf.username || "—");
    var pr = pf.pricing || {};
    $("#whoSub").textContent = (pr.label || pf.market) + " · " + (pr.currency || pf.currency) + " · " + tierName(pf);
    $("#chipMarket").textContent = (pr.label || pf.market) + " · " + (pr.currency || pf.currency);
    $("#chipTier").textContent = tierName(pf);
    $("#pView").innerHTML = renderView(pf);
    setConn();
    $$("#pNav button").forEach(function (b) { b.classList.toggle("is-active", b.getAttribute("data-view") === state.view); });
  }
  function showLogin() { $("#loginView").hidden = false; $("#appView").hidden = true; }
  function showApp() { $("#loginView").hidden = true; $("#appView").hidden = false; }

  /* ---- session ---- */
  async function refresh() {
    if (!state.token) return showLogin();
    try {
      var r = await api("/api/reseller/me");
      if (r.status === 401) return logout();
      if (!r.ok) throw new Error("http " + r.status);
      var d = await r.json();
      state.profile = d.profile; state.offline = false;
      store(CACHE_KEY, JSON.stringify(d.profile));
      showApp(); render();
    } catch (e) {
      var cached = store(CACHE_KEY);
      if (cached) {
        try { state.profile = JSON.parse(cached); } catch (x) { state.profile = null; }
      }
      if (state.profile) { state.offline = true; showApp(); render(); }
      else showLogin();
    }
  }
  function logout() {
    state.token = null; state.profile = null; state.offline = false;
    store(TOKEN_KEY, null); store(CACHE_KEY, null);
    showLogin();
  }

  async function login(user, pass) {
    var btn = $("#loginBtn"); if (btn) btn.disabled = true;
    $("#loginErr").textContent = "";
    try {
      var r = await api("/api/reseller/login", { method: "POST", body: { username: user, password: pass } });
      var d = await r.json().catch(function () { return {}; });
      if (!r.ok || !d.token) throw d;
      state.token = d.token; store(TOKEN_KEY, d.token);
      state.profile = d.profile; store(CACHE_KEY, JSON.stringify(d.profile));
      state.offline = false;
      $("#rp").value = "";
      showApp(); render();
    } catch (e) {
      $("#loginErr").textContent = (e && e.error && /invalid|identifiants/i.test(e.error)) ? T("portal.invalid") : T("dl.errorNetwork");
    } finally { if (btn) btn.disabled = false; }
  }

  /* ---- wiring ---- */
  function wire() {
    $("#loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      login($("#ru").value.trim(), $("#rp").value);
    });
    $("#logoutBtn").addEventListener("click", logout);
    $$("#pNav button").forEach(function (b) {
      b.addEventListener("click", function () { state.view = b.getAttribute("data-view"); render(); });
    });
    $$("[data-set-lang]").forEach(function (b) {
      b.addEventListener("click", function () { DILANTV.i18n.setLang(b.getAttribute("data-set-lang")); });
    });
    window.addEventListener("dilan:lang", function () { DILANTV.i18n.apply(document); if (state.profile) render(); });
    window.addEventListener("online", function () { refresh(); });
    window.addEventListener("offline", function () { state.offline = true; setConn(); });

    /* PWA install */
    var deferred = null;
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault(); deferred = e; var b = $("#installBtn"); if (b) b.hidden = false;
    });
    var ib = $("#installBtn");
    if (ib) ib.addEventListener("click", function () { if (deferred) { deferred.prompt(); deferred = null; ib.hidden = true; } });
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("reseller-sw.js").catch(function () {});
  }

  document.addEventListener("DOMContentLoaded", function () {
    DILANTV.i18n.setLang(DILANTV.i18n.detect());
    wire();
    state.token = store(TOKEN_KEY);
    if (state.token) refresh(); else showLogin();
  });
})();

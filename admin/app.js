/* ================= DilanTV Admin — app logic ================= */
const API = (window.DILANTV_API || "").replace(/\/+$/, "");
const BASE = "/admin/";
const TABS = ["dash", "support", "communication", "channels", "movies", "series", "playlists", "discovery", "wallet", "sales", "sources", "servers", "sports", "live", "monitoring", "maintenance", "users", "devices", "activation", "finance", "resellers", "reseller", "store", "ai", "agents", "logs", "security", "version", "profile"];
function tabFromLocation() {
  const rest = location.pathname.replace(/^\/admin\/?/, "").replace(/\/+$/, "").replace(/\.html$/, "");
  if (!rest || rest === "index") {
    const h = (location.hash || "").replace(/^#/, "");
    return TABS.includes(h) ? h : "dash";
  }
  return TABS.includes(rest) ? rest : "dash";
}
let ACCESS = localStorage.getItem("dt_access") || "";
let REFRESH = localStorage.getItem("dt_refresh") || "";
let ME = null;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const state = { ch: { q: "", cat: "", page: 1, rows: [] }, mv: { q: "", cat: "", page: 1 }, sr: { q: "", cat: "", page: 1, byId: {}, episodes: [], currentId: 0, currentName: "" }, cat: { dup: [], aliases: [] } };
const PER = 25;

/* ---------- utils ---------- */
function poster(u) { return u ? `<img src="${esc(u)}" loading="lazy" style="width:34px;height:48px;object-fit:cover;border-radius:4px;background:#0002" onerror="this.style.visibility='hidden'">` : `<span class="muted small">—</span>`; }
async function loadVodStats() {
  const d = await api("/api/vod/stats");
  if (!d.ok) return;
  const mv = $("#mv-stats"), sr = $("#sr-sync");
  if (mv) mv.textContent = `${d.movies} film(s) · origine ${d.origin || "—"}`;
  if (sr && !sr.dataset.busy) sr.textContent = `${d.series} série(s) · ${d.episodes} épisode(s) · ${d.series_with_eps}/${d.series} séries avec épisodes`;
}
async function syncEpisodes() {
  const el = $("#sr-sync"); el.dataset.busy = "1";
  let total = 0, eps = 0;
  for (let i = 0; i < 10; i++) {
    el.textContent = `Synchronisation… lot ${i + 1}/10`;
    const d = await api("/api/vod/sync-episodes", { method: "POST", body: JSON.stringify({ batch: 6 }) });
    if (!d.ok) { el.textContent = "Erreur : " + (d.error || ""); delete el.dataset.busy; return; }
    total += d.synced_series || 0; eps += d.episodes || 0;
    el.textContent = `${d.remaining} série(s) restante(s) · +${eps} épisodes`;
    if ((d.remaining || 0) <= 0 || (d.synced_series || 0) === 0) break;
  }
  delete el.dataset.busy;
  toast(`Synchronisé : ${total} série(s), ${eps} épisode(s)`, "ok");
  srFetch();
}

function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmt(t) { if (!t) return "—"; const d = new Date(t * 1000); return isNaN(d) ? "—" : d.toLocaleString(); }
function ago(t) { if (!t) return "—"; const s = Math.floor(Date.now() / 1000) - t; if (s < 60) return "à l'instant"; const m = Math.floor(s / 60); if (m < 60) return m + " min"; const h = Math.floor(m / 60); if (h < 24) return h + " h"; return Math.floor(h / 24) + " j"; }
function badge(txt, kind = "") { return `<span class="badge ${kind}">${esc(txt)}</span>`; }
function statusBadge(s) { const v = String(s || "UNKNOWN").toUpperCase(); const k = v === "WORKING" || v === "OK" || v === "ACTIVE" || v === "ACTIF" ? "ok" : (v === "OFFLINE" || v === "DEAD" || v === "ERROR" || v === "EXPIRE" ? "bad" : (v === "SLOW" || v === "PENDING" || v === "BIENTOT" ? "warn" : "")); return badge(v, k); }
function empty(msg) { return `<div class="empty"><div class="big">∅</div>${esc(msg || "Aucune donnée")}</div>`; }
function skel(n = 5) { let h = ""; for (let i = 0; i < n; i++) h += `<div style="padding:10px 12px"><div class="skel" style="width:${60 + (i * 7) % 35}%"></div></div>`; return h; }
function toast(msg, kind = "") { const t = document.createElement("div"); t.className = "toast " + kind; t.textContent = msg; $("#toasts").appendChild(t); setTimeout(() => { t.style.opacity = "0"; t.style.transition = ".3s"; setTimeout(() => t.remove(), 320); }, 3800); }

let modalOk = null;
function openModal(title, html, onOk, okLabel = "Valider", wide = false) {
  $("#modal-title").textContent = title; $("#modal-content").innerHTML = html;
  const body = $("#modal .body"); if (body) body.classList.toggle("wide", !!wide);
  $("#modal-ok").textContent = okLabel; $("#modal-ok").classList.remove("danger"); modalOk = onOk; $("#modal").classList.remove("hidden");
}
function closeModal() { $("#modal").classList.add("hidden"); modalOk = null; }
function confirmBox(msg, onYes, danger = true) {
  openModal("Confirmation", `<p>${esc(msg)}</p>`, async () => { await onYes(); }, danger ? "Confirmer" : "OK");
  if (danger) $("#modal-ok").classList.add("danger"); else $("#modal-ok").classList.remove("danger");
}

/* ---------- API ---------- */
async function raw(path, opts = {}) {
  opts.headers = Object.assign({ "content-type": "application/json" }, opts.headers || {});
  if (ACCESS) opts.headers.authorization = "Bearer " + ACCESS;
  let r; try { r = await fetch(API + path, opts); } catch (e) { return { status: 0, body: { ok: false, error: "Service injoignable (réseau/CORS). Le backend est peut-être indisponible — quota D1 ou maintenance. Réessayez plus tard." } }; }
  let j = {}; try { j = await r.json(); } catch { j = { ok: false, error: (r.status === 503 ? "Service indisponible (quota D1). Réessayez après minuit UTC ou passez D1 en plan payant." : ("HTTP " + r.status)) }; }
  return { status: r.status, body: j };
}
async function refresh() {
  if (!REFRESH) return false;
  const r = await fetch(API + "/api/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: REFRESH }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) return false;
  ACCESS = j.access_token; REFRESH = j.refresh_token;
  localStorage.setItem("dt_access", ACCESS); localStorage.setItem("dt_refresh", REFRESH); return true;
}
async function api(path, opts = {}) {
  let r = await raw(path, opts);
  if (r.status === 401 && await refresh()) r = await raw(path, opts);
  return r.body;
}

/* ---------- auth ---------- */
function showLogin() { document.body.classList.add("is-login"); $("#login").classList.remove("hidden"); $("#app").classList.add("hidden"); $("#logout").classList.add("hidden"); var sb = $("#sidebar"); if (sb) sb.classList.add("hidden"); }
function showApp() { document.body.classList.remove("is-login"); $("#login").classList.add("hidden"); $("#app").classList.remove("hidden"); $("#logout").classList.remove("hidden"); var sb = $("#sidebar"); if (sb) sb.classList.remove("hidden"); }
async function boot() {
  try {
    const me = await api("/api/auth/me");
    if (!me.ok) return logout();
    ME = me.user; $("#who").textContent = (me.user.email || "") + " · " + (me.user.role || "");
    applyRole();
    ccInit();
    showApp();
    let startTab = tabFromLocation();
    if (me.user.role === "reseller" && startTab === "dash") startTab = "reseller";
    nav(startTab, false);
    if (ME && (ME.role === "admin" || ME.role === "owner")) ccLoadNotifs();
  } catch { logout(); }
}
async function login() {
  const email = $("#email").value.trim(), password = $("#password").value;
  const r = await raw("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  if (!r.body.ok) { $("#logmsg").textContent = r.body.error || ("HTTP " + r.status); return; }
  ACCESS = r.body.access_token; REFRESH = r.body.refresh_token;
  localStorage.setItem("dt_access", ACCESS); localStorage.setItem("dt_refresh", REFRESH); boot();
}
async function registerFirst() {
  const email = $("#email").value.trim(), password = $("#password").value;
  const r = await raw("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) });
  if (!r.body.ok) { $("#logmsg").textContent = r.body.error || ("HTTP " + r.status); return; }
  login();
}
async function logout() {
  try { await raw("/api/auth/logout", { method: "POST" }); } catch {}
  ACCESS = ""; REFRESH = ""; ME = null; localStorage.removeItem("dt_access"); localStorage.removeItem("dt_refresh"); showLogin();
}

/* ---------- theme + nav ---------- */
function setTheme(t) { document.documentElement.dataset.theme = t; localStorage.setItem("dt_theme", t); }
function toggleTheme() { setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); }
/* ---------- Control Center chrome (Phase 2) ---------- */
function ccWrapLabels() {
  $$(".navlink").forEach(function (a) {
    if (a.querySelector(".lbl")) return;
    var txt = "";
    a.childNodes.forEach(function (n) { if (n.nodeType === 3 && n.textContent.trim()) txt += n.textContent; });
    if (txt.trim()) {
      var sp = document.createElement("span"); sp.className = "lbl"; sp.textContent = " " + txt.trim();
      a.childNodes.forEach(function (n) { if (n.nodeType === 3) n.textContent = ""; });
      a.appendChild(sp);
    }
  });
}
function ccInitSidebar() {
  ccWrapLabels();
  var b = document.getElementById("sidebarToggle");
  try { if (localStorage.getItem("dilan_sidebar") === "collapsed") document.body.classList.add("side-collapsed"); } catch (e) {}
  if (b) b.addEventListener("click", function () {
    document.body.classList.toggle("side-collapsed");
    try { localStorage.setItem("dilan_sidebar", document.body.classList.contains("side-collapsed") ? "collapsed" : ""); } catch (e) {}
  });
}
function ccCrumbs(name) {
  var el = document.getElementById("crumbs"); if (!el) return;
  var link = document.querySelector('.navlink[data-tab="' + name + '"]');
  var group = "";
  if (link) { var p = link.previousElementSibling; while (p && !p.classList.contains("side-group")) p = p.previousElementSibling; if (p) group = p.textContent.trim(); }
  var lbl = link ? ((link.querySelector(".lbl") || link).textContent || name).trim() : name;
  el.innerHTML = '<span>' + esc(t("brand.center")) + '</span><span class="sep">/</span>' + (group ? ('<span>' + esc(group) + '</span><span class="sep">/</span>') : '') + '<b>' + esc(lbl) + '</b>';
}
function ccInitSearch() {
  var i = document.getElementById("globalSearch"); if (!i) return;
  i.addEventListener("input", function () {
    var q = i.value.trim().toLowerCase();
    $$(".navlink").forEach(function (a) {
      var t = ((a.querySelector(".lbl") || a).textContent || "").toLowerCase();
      a.style.display = (!q || t.indexOf(q) >= 0) ? "" : "none";
    });
  });
  i.addEventListener("keydown", function (e) {
    if (e.key !== "Enter") return;
    var first = Array.prototype.slice.call(document.querySelectorAll(".navlink")).filter(function (a) { return a.style.display !== "none"; })[0];
    if (first && first.dataset.tab) { nav(first.dataset.tab); i.value = ""; }
  });
}
let CC_NOTIF_DATA = null, CC_NOTIF_ERR = "";
function ccNotifTitle(a) {
  var map = { server: "notif.server", activation: "notif.activation", channel: "notif.channel" };
  return (a && a.kind && map[a.kind]) ? t(map[a.kind]) : ((a && (a.title || a.kind)) || "");
}
function ccNotifMeta(a) {
  var kind = (a && a.kind) || "";
  var map = {
    server: { tab: "servers", icon: "🖥️" },
    activation: { tab: "activation", icon: "🎟️" },
    channel: { tab: "channels", icon: "📺" }
  };
  return map[kind] || { tab: "", icon: a && a.level === "bad" ? "⛔" : (a && a.level === "warn" ? "⚠️" : "ℹ️") };
}
function ccNotifGo(tab) {
  var p = document.getElementById("notifPanel"), b = document.getElementById("notifBtn");
  if (p) p.classList.add("hidden");
  if (b) b.setAttribute("aria-expanded", "false");
  if (tab) { try { nav(tab); } catch (e) {} }
}
function ccRenderNotifs(d, err) {
  CC_NOTIF_DATA = d || null; CC_NOTIF_ERR = err || "";
  var list = document.getElementById("notifList"), cnt = document.getElementById("notifCount");
  var headCnt = document.getElementById("notifHeadCount"), foot = document.getElementById("notifFoot");
  var alerts = (d && d.alerts) || [];
  if (cnt) { cnt.hidden = !alerts.length || !!err; cnt.textContent = alerts.length; }
  if (headCnt) { headCnt.hidden = !alerts.length || !!err; headCnt.textContent = alerts.length; }
  if (foot) {
    foot.hidden = !alerts.length || !!err;
    if (alerts.length && !err) foot.textContent = t("notif.foot", { n: alerts.length });
  }
  if (!list) return;
  if (err) { list.innerHTML = '<div class="notif-empty notif-error">' + esc(err) + '</div>'; return; }
  list.innerHTML = alerts.length
    ? alerts.map(function (a) {
        var meta = ccNotifMeta(a);
        var inner = '<span class="notif-ic">' + meta.icon + '</span><span class="notif-txt"><span class="t">' + esc(ccNotifTitle(a)) + '</span><span class="d">' + esc(a.detail || '') + '</span></span>';
        if (meta.tab) return '<button type="button" role="menuitem" class="notif-item ' + esc(a.level || '') + '" onclick="ccNotifGo(\'' + meta.tab + '\')">' + inner + '<span class="notif-arrow">›</span></button>';
        return '<div role="listitem" class="notif-item ' + esc(a.level || '') + '">' + inner + '</div>';
      }).join("")
    : '<div class="notif-empty">' + esc(t("notif.empty")) + '</div>';
}
async function ccLoadNotifs() {
  if (!ME || (ME.role !== "admin" && ME.role !== "owner")) return;
  var list = document.getElementById("notifList");
  if (list) list.innerHTML = '<div class="notif-empty"><span class="spinner"></span> ' + esc(t("notif.loading")) + '</div>';
  try {
    var d = await api("/api/notifications");
    if (!d || !d.ok) { ccRenderNotifs({}, d && d.error ? (t("notif.error") + " (" + d.error + ")") : t("notif.error")); return; }
    ccRenderNotifs(d, "");
  } catch (e) { ccRenderNotifs({}, t("notif.error")); }
}
function ccInitNotifs() {
  var b = document.getElementById("notifBtn"), p = document.getElementById("notifPanel"), r = document.getElementById("notifRefresh");
  if (!b || !p) return;
  function setOpen(open) {
    p.classList.toggle("hidden", !open);
    b.setAttribute("aria-expanded", String(open));
    if (open) ccLoadNotifs();
  }
  b.addEventListener("click", function (e) { e.stopPropagation(); setOpen(p.classList.contains("hidden")); });
  if (r) r.addEventListener("click", function (e) { e.stopPropagation(); ccLoadNotifs(); });
  document.addEventListener("click", function (e) { if (!p.classList.contains("hidden") && !p.contains(e.target) && !b.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !p.classList.contains("hidden")) { setOpen(false); b.focus(); } });
  p.addEventListener("click", function (e) { e.stopPropagation(); });
}

/* ---------- Phase 9 — i18n admin + reseller, RTL ---------- */
const CC_LANG = {
  fr: {
    groups: ["Vue d'ensemble","Contenu","Sources & serveurs","Exploitation","Communauté","Business","Intelligence","Communication","Système"],
    tabs: { dash:"Tableau de bord", support:"Support & tickets", communication:"Annonces & modèles", channels:"Chaînes", movies:"Films", series:"Séries", playlists:"Playlists", discovery:"Content Discovery", wallet:"Portefeuille resellers", sales:"Sales & Marketing AI", sources:"Sources IPTV", servers:"Serveurs", sports:"Sports", live:"Live Creator", monitoring:"Monitoring", maintenance:"Maintenance", users:"Utilisateurs", devices:"Appareils", activation:"Activation", finance:"Finance & tarifs", resellers:"Resellers", reseller:"Espace revendeur", store:"Store / POS", ai:"IA (TokenHarbor)", agents:"AI Center", logs:"Journaux", security:"Sécurité", version:"App / Version", profile:"Mon profil" },
    ui: {
      "brand.center":"Control Center","brand.tag":"Control Center",
      "top.search":"Rechercher un module…","top.notif":"Notifications","top.lang":"Langue / direction","top.theme":"Thème clair / sombre","top.logout":"Déconnexion","top.menu":"Menu","top.collapse":"Réduire / déplier le menu",
      "login.tag":"Admin","login.title":"Connexion administrateur","login.sub":"Gestion IPTV · contenu · serveurs · abonnements","login.email":"Email","login.password":"Mot de passe","login.submit":"Se connecter",
      "notif.title":"Alertes système","notif.refresh":"Actualiser","notif.loading":"Chargement des alertes…","notif.empty":"Aucune alerte — tout est nominal.","notif.error":"Alertes indisponibles","notif.server":"Serveur hors ligne","notif.activation":"Abonnement bientôt expiré","notif.channel":"Chaînes sans flux","notif.foot":"{n} alerte(s) active(s) · actualisé automatiquement",
      "dash.title":"Tableau de bord","dash.sub":"Vue exécutive · métriques réelles issues de la base et des journaux.","dash.d7":"7 jours","dash.d14":"14 jours","dash.refresh":"Actualiser","dash.activity":"Activité sur 14 jours","dash.activityHint":"Actions admin, tests de flux et événements sécurité.","dash.legendAdmin":"Admin","dash.legendTests":"Tests","dash.legendSec":"Sécurité","dash.alerts":"Alertes","dash.alertsHint":"Dérivées de l'état réel du système.","dash.health":"Santé des serveurs","dash.healthHint":"Dernier état connu par serveur.","dash.quick":"Actions rapides","dash.quickHint":"Accès direct aux opérations courantes.","dash.recent":"Activité récente","dash.recentHint":"Dernières actions administrateur journalisées.","dash.agents":"Agents IA","dash.agentsHint":"État réel des agents et approbations en attente.",
      "dash.kpiUsers":"Utilisateurs","dash.appareils":"{n} appareils","dash.kpiChannels":"Chaînes actives","dash.total":"{n} au total","dash.kpiVod":"Contenu VOD","dash.films":"{n} films","dash.seriesEps":"{s} séries · {e} épisodes","dash.kpiServers":"Serveurs opérationnels","dash.offline":"{n} hors ligne","dash.kpiSubs":"Abonnements actifs","dash.expiring":"{n} bientôt expirés","dash.kpiTests":"Tests 24h","dash.sources":"{a}/{b} sources actives","dash.kpiSec":"Sécurité 24h","dash.events":"événements journalisés","dash.kpiAgents":"Agents IA actifs","dash.pending":"{n} approbation(s) en attente",
      "dash.emptyChart":"Aucune série d'activité disponible.","dash.noAlerts":"Aucune alerte","dash.nominal":"Tout est nominal.","dash.noActions":"Aucune action journalisée","dash.noAgents":"Aucun agent configuré","dash.noAgentsHint":"Données réelles uniquement.","dash.pendingAlert":"{n} approbation(s) en attente","dash.actionRequired":"Action requise avant exécution.","dash.view":"Voir","dash.foot":"Sur {d} jours : {l} action(s) admin · {t} test(s) de flux · {s} événement(s) sécurité.","dash.serverUnavailable":"Santé des serveurs indisponible","dash.noServer":"Aucun serveur",
      "quick.users":"Utilisateurs","quick.usersSub":"Comptes & rôles","quick.channels":"Chaînes","quick.channelsSub":"Live & sources","quick.servers":"Serveurs","quick.serversSub":"Santé & capacité","quick.security":"Sécurité","quick.securitySub":"Sessions & audit","quick.monitoring":"Monitoring","quick.monitoringSub":"Tests & latence","quick.ai":"IA & Opik","quick.aiSub":"Agents & observabilité",
      "rsv.secOverview":"Vue d'ensemble","rsv.secAccess":"Nouvel accès","rsv.secClients":"Mes clients","rsv.secWallet":"Portefeuille","rsv.secStudio":"Playlist Studio","rsv.secPerf":"Performance","rsv.secContact":"Support & App",
      "res.title":"Espace revendeur","res.sub":"Génère un accès client (Android ou Xtream) avec prix de gros et carte virtuelle.","res.refresh":"Actualiser","res.myCard":"Ma carte reseller","res.myDash":"Mon tableau de bord","res.contact":"Contact support (recharge de crédit)","res.app":"App Android (pour tes clients)","res.newAccess":"Nouvel accès client","res.d30":"1 mois","res.d90":"3 mois","res.d180":"6 mois","res.d365":"12 mois","res.dunlimited":"Illimité","res.dcustom":"Jours…","res.days":"jours","res.calc":"Calculer le prix","res.generate":"Générer l'accès + carte","res.clientCard":"Carte client","res.myClients":"Mes clients",
      "res.creditLeft":"Crédit restant","res.creditForAccess":"pour acheter des accès","res.sales":"Ventes","res.totalBought":"Total acheté (gros)","res.margin":"Marge cumulée","res.creditOk":"Tu peux générer des accès.","res.creditNone":"Crédit épuisé.","res.credit":"Crédit","res.marginLabel":"Marge","res.version":"Version","res.apk":"APK","res.downloadShare":"⬇ Télécharger / Partager","res.standardFeatures":"Standard","res.proFeatures":"Pack Pro","res.appHint":"Donne le lien APK + le code d'activation au client. L'app inclut chaînes, films, séries, sport et (en Pro) Watch Together + Live Creator TikTok.","res.noCard":"Aucune carte pour l'instant. Choisis la durée, clique « Calculer le prix » puis « Générer l'accès + carte ». La dernière carte générée reste affichée ici.","res.noContact":"Aucun contact configuré — l'admin doit les saisir dans Business → Resellers → Contacts.","res.email":"Email","res.phone":"Téléphone","res.whatsapp":"WhatsApp","res.telegram":"Telegram","res.location":"Localisation","res.openWhatsapp":"Ouvrir WhatsApp","res.calcServer":"Calcul serveur…","res.publicPrice":"Prix public (grille)","res.wholesalePrice":"Prix de gros (ton achat)","res.yourMargin":"Ta marge","res.quoteNote":"Prix serveur exact — identique à la carte générée.","res.creditExhausted":"Crédit épuisé","res.needCredit":"Il te faut {need} DZD (crédit : {credit}). Contacte-nous pour recharger :","res.creditInsufficient":"Crédit insuffisant — contacte-nous","res.accessCreated":"Accès créé : {code}","res.code":"Code","res.pack":"Pack","res.daysCol":"Jours","res.expire":"Expire","res.statusCol":"Statut","res.note":"Note","res.noneClients":"Aucun client","res.urlXtream":"URL Xtream","res.username":"Utilisateur","res.password":"Mot de passe","res.playlist":"Playlist M3U","res.public":"Prix public","res.wholesale":"Prix de gros","res.duration":"Durée : {d} jours · {p} {cur} (gros {w})","res.copied":"Copié","res.copiedLink":"Lien copié",
      "store.title":"Store / POS","store.sub":"Produits, stock, N° de série, ventes. DilanTV est le produit principal : inclus pour tout revendeur, non supprimable, synchronisé avec l'admin.","store.refresh":"Actualiser","store.shopTitle":"Ma boutique — lien client","store.posTitle":"POS — Nouvelle vente","store.productsTitle":"Produits","store.addProduct":"＋ Ajouter un produit","store.serialsTitle":"N° de série (S/N)","store.salesTitle":"Dernières ventes","store.adminTitle":"Store des revendeurs (sync admin)","store.adminHint":"DilanTV est le produit principal : inclus, non supprimable, visible chez tous les revendeurs."
    }
  },
  en: {
    groups: ["Overview","Content","Sources & servers","Operations","Community","Business","Intelligence","Communication","System"],
    tabs: { dash:"Dashboard", support:"Support & tickets", communication:"Announcements & templates", channels:"Channels", movies:"Movies", series:"Series", playlists:"Playlists", discovery:"Content Discovery", wallet:"Reseller wallet", sales:"Sales & Marketing AI", sources:"IPTV sources", servers:"Servers", sports:"Sports", live:"Live Creator", monitoring:"Monitoring", maintenance:"Maintenance", users:"Users", devices:"Devices", activation:"Activation", finance:"Finance & pricing", resellers:"Resellers", reseller:"Reseller area", store:"Store / POS", ai:"AI (TokenHarbor)", agents:"AI Center", logs:"Logs", security:"Security", version:"App / Version", profile:"My profile" },
    ui: {
      "brand.center":"Control Center","brand.tag":"Control Center",
      "top.search":"Search a module…","top.notif":"Notifications","top.lang":"Language / direction","top.theme":"Light / dark theme","top.logout":"Sign out","top.menu":"Menu","top.collapse":"Collapse / expand menu",
      "login.tag":"Admin","login.title":"Administrator sign in","login.sub":"IPTV management · content · servers · subscriptions","login.email":"Email","login.password":"Password","login.submit":"Sign in",
      "notif.title":"System alerts","notif.refresh":"Refresh","notif.loading":"Loading alerts…","notif.empty":"No alerts — everything is nominal.","notif.error":"Alerts unavailable","notif.server":"Server offline","notif.activation":"Subscription expiring soon","notif.channel":"Channels without stream","notif.foot":"{n} active alert(s) · auto-refreshed",
      "dash.title":"Dashboard","dash.sub":"Executive view · real metrics from database and logs.","dash.d7":"7 days","dash.d14":"14 days","dash.refresh":"Refresh","dash.activity":"Activity over 14 days","dash.activityHint":"Admin actions, stream tests and security events.","dash.legendAdmin":"Admin","dash.legendTests":"Tests","dash.legendSec":"Security","dash.alerts":"Alerts","dash.alertsHint":"Derived from actual system state.","dash.health":"Server health","dash.healthHint":"Last known state per server.","dash.quick":"Quick actions","dash.quickHint":"Direct access to common operations.","dash.recent":"Recent activity","dash.recentHint":"Latest logged administrator actions.","dash.agents":"AI agents","dash.agentsHint":"Actual agent state and pending approvals.",
      "dash.kpiUsers":"Users","dash.appareils":"{n} devices","dash.kpiChannels":"Active channels","dash.total":"{n} total","dash.kpiVod":"VOD content","dash.films":"{n} movies","dash.seriesEps":"{s} series · {e} episodes","dash.kpiServers":"Operational servers","dash.offline":"{n} offline","dash.kpiSubs":"Active subscriptions","dash.expiring":"{n} expiring soon","dash.kpiTests":"Tests 24h","dash.sources":"{a}/{b} active sources","dash.kpiSec":"Security 24h","dash.events":"logged events","dash.kpiAgents":"Active AI agents","dash.pending":"{n} pending approval(s)",
      "dash.emptyChart":"No activity series available.","dash.noAlerts":"No alerts","dash.nominal":"Everything is nominal.","dash.noActions":"No logged actions","dash.noAgents":"No agent configured","dash.noAgentsHint":"Real data only.","dash.pendingAlert":"{n} pending approval(s)","dash.actionRequired":"Action required before execution.","dash.view":"View","dash.foot":"Over {d} days: {l} admin action(s) · {t} stream test(s) · {s} security event(s).","dash.serverUnavailable":"Server health unavailable","dash.noServer":"No server",
      "quick.users":"Users","quick.usersSub":"Accounts & roles","quick.channels":"Channels","quick.channelsSub":"Live & sources","quick.servers":"Servers","quick.serversSub":"Health & capacity","quick.security":"Security","quick.securitySub":"Sessions & audit","quick.monitoring":"Monitoring","quick.monitoringSub":"Tests & latency","quick.ai":"AI & Opik","quick.aiSub":"Agents & observability",
      "rsv.secOverview":"Overview","rsv.secAccess":"New access","rsv.secClients":"My clients","rsv.secWallet":"Wallet","rsv.secStudio":"Playlist Studio","rsv.secPerf":"Performance","rsv.secContact":"Support & App",
      "res.title":"Reseller area","res.sub":"Create a client access (Android or Xtream) with wholesale price and virtual card.","res.refresh":"Refresh","res.myCard":"My reseller card","res.myDash":"My dashboard","res.contact":"Support contact (credit top-up)","res.app":"Android app (for your clients)","res.newAccess":"New client access","res.d30":"1 month","res.d90":"3 months","res.d180":"6 months","res.d365":"12 months","res.dunlimited":"Unlimited","res.dcustom":"Days…","res.days":"days","res.calc":"Calculate price","res.generate":"Generate access + card","res.clientCard":"Client card","res.myClients":"My clients",
      "res.creditLeft":"Remaining credit","res.creditForAccess":"to buy accesses","res.sales":"Sales","res.totalBought":"Total purchased (wholesale)","res.margin":"Cumulative margin","res.creditOk":"You can generate accesses.","res.creditNone":"Credit exhausted.","res.credit":"Credit","res.marginLabel":"Margin","res.version":"Version","res.apk":"APK","res.downloadShare":"⬇ Download / Share","res.standardFeatures":"Standard","res.proFeatures":"Pro pack","res.appHint":"Give the APK link + activation code to the client. The app includes channels, movies, series, sports and (in Pro) Watch Together + TikTok Live Creator.","res.noCard":"No card yet. Choose duration, click “Calculate price” then “Generate access + card”. The last generated card stays displayed here.","res.noContact":"No contact configured — the admin must fill them in Business → Resellers → Contacts.","res.email":"Email","res.phone":"Phone","res.whatsapp":"WhatsApp","res.telegram":"Telegram","res.location":"Location","res.openWhatsapp":"Open WhatsApp","res.calcServer":"Server calculation…","res.publicPrice":"Public price (grid)","res.wholesalePrice":"Wholesale price (your cost)","res.yourMargin":"Your margin","res.quoteNote":"Exact server price — identical to the generated card.","res.creditExhausted":"Credit exhausted","res.needCredit":"You need {need} DZD (credit: {credit}). Contact us to top up:","res.creditInsufficient":"Insufficient credit — contact us","res.accessCreated":"Access created: {code}","res.code":"Code","res.pack":"Pack","res.daysCol":"Days","res.expire":"Expires","res.statusCol":"Status","res.note":"Note","res.noneClients":"No clients","res.urlXtream":"Xtream URL","res.username":"Username","res.password":"Password","res.playlist":"M3U playlist","res.public":"Public price","res.wholesale":"Wholesale price","res.duration":"Duration: {d} days · {p} {cur} (wholesale {w})","res.copied":"Copied","res.copiedLink":"Link copied",
      "store.title":"Store / POS","store.sub":"Products, stock, serial numbers, sales. DilanTV is the main product: included for every reseller, non-deletable, synced with the admin.","store.refresh":"Refresh","store.shopTitle":"My shop — client link","store.posTitle":"POS — New sale","store.productsTitle":"Products","store.addProduct":"＋ Add product","store.serialsTitle":"Serial numbers (S/N)","store.salesTitle":"Latest sales","store.adminTitle":"Reseller stores (admin sync)","store.adminHint":"DilanTV is the main product: included, non-deletable, visible in every reseller store."
    }
  },
  ar: {
    groups: ["نظرة عامة","المحتوى","المصادر والخوادم","العمليات","المجتمع","الأعمال","الذكاء الاصطناعي","التواصل","النظام"],
    tabs: { dash:"لوحة التحكم", support:"الدعم والتذاكر", communication:"الإعلانات والقوالب", channels:"القنوات", movies:"الأفلام", series:"المسلسلات", playlists:"قوائم التشغيل", discovery:"مركز اكتشاف المحتوى", wallet:"محفظة الموزعين", sales:"الذكاء التجاري والتسويقي", sources:"مصادر IPTV", servers:"الخوادم", sports:"الرياضة", live:"بث مباشر", monitoring:"المراقبة", maintenance:"الصيانة", users:"المستخدمون", devices:"الأجهزة", activation:"التنشيط", finance:"المالية والأسعار", resellers:"الموزعون", reseller:"فضاء الموزع", store:"المتجر / نقاط البيع", ai:"الذكاء (TokenHarbor)", agents:"مركز الذكاء", logs:"السجلات", security:"الأمان", version:"التطبيق / الإصدار", profile:"ملفي" },
    ui: {
      "brand.center":"مركز التحكم","brand.tag":"مركز التحكم",
      "top.search":"ابحث عن وحدة…","top.notif":"الإشعارات","top.lang":"اللغة / الاتجاه","top.theme":"الوضع الفاتح / الداكن","top.logout":"تسجيل الخروج","top.menu":"القائمة","top.collapse":"طي / توسيع القائمة",
      "login.tag":"مشرف","login.title":"تسجيل دخول المشرف","login.sub":"إدارة IPTV · المحتوى · الخوادم · الاشتراكات","login.email":"البريد الإلكتروني","login.password":"كلمة المرور","login.submit":"تسجيل الدخول",
      "notif.title":"تنبيهات النظام","notif.refresh":"تحديث","notif.loading":"جارٍ تحميل التنبيهات…","notif.empty":"لا توجد تنبيهات — كل شيء طبيعي.","notif.error":"التنبيهات غير متاحة","notif.server":"خادم غير متصل","notif.activation":"اشتراك ينتهي قريباً","notif.channel":"قنوات بدون بث","notif.foot":"{n} تنبيه نشط · تحديث تلقائي",
      "dash.title":"لوحة التحكم","dash.sub":"نظرة تنفيذية · مؤشرات حقيقية من قاعدة البيانات والسجلات.","dash.d7":"7 أيام","dash.d14":"14 يوماً","dash.refresh":"تحديث","dash.activity":"النشاط خلال 14 يوماً","dash.activityHint":"إجراءات المشرف واختبارات البث وأحداث الأمان.","dash.legendAdmin":"المشرف","dash.legendTests":"الاختبارات","dash.legendSec":"الأمان","dash.alerts":"التنبيهات","dash.alertsHint":"مستخرجة من الحالة الفعلية للنظام.","dash.health":"حالة الخوادم","dash.healthHint":"آخر حالة معروفة لكل خادم.","dash.quick":"إجراءات سريعة","dash.quickHint":"وصول مباشر للعمليات الشائعة.","dash.recent":"النشاط الأخير","dash.recentHint":"آخر إجراءات المشرف المسجلة.","dash.agents":"وكلاء الذكاء الاصطناعي","dash.agentsHint":"الحالة الفعلية للوكلاء والموافقات المعلقة.",
      "dash.kpiUsers":"المستخدمون","dash.appareils":"{n} أجهزة","dash.kpiChannels":"القنوات النشطة","dash.total":"{n} إجمالاً","dash.kpiVod":"محتوى VOD","dash.films":"{n} فيلماً","dash.seriesEps":"{s} مسلسلاً · {e} حلقة","dash.kpiServers":"خوادم تعمل","dash.offline":"{n} غير متصل","dash.kpiSubs":"اشتراكات نشطة","dash.expiring":"{n} تنتهي قريباً","dash.kpiTests":"اختبارات 24س","dash.sources":"{a}/{b} مصادر نشطة","dash.kpiSec":"أمان 24س","dash.events":"أحداث مسجلة","dash.kpiAgents":"وكلاء نشطون","dash.pending":"{n} موافقة معلقة",
      "dash.emptyChart":"لا توجد بيانات نشاط متاحة.","dash.noAlerts":"لا توجد تنبيهات","dash.nominal":"كل شيء طبيعي.","dash.noActions":"لا توجد إجراءات مسجلة","dash.noAgents":"لا يوجد وكيل مُعد","dash.noAgentsHint":"بيانات حقيقية فقط.","dash.pendingAlert":"{n} موافقة معلقة","dash.actionRequired":"إجراء مطلوب قبل التنفيذ.","dash.view":"عرض","dash.foot":"خلال {d} يوماً: {l} إجراء مشرف · {t} اختبار بث · {s} حدث أمان.","dash.serverUnavailable":"حالة الخوادم غير متاحة","dash.noServer":"لا يوجد خادم",
      "quick.users":"المستخدمون","quick.usersSub":"الحسابات والأدوار","quick.channels":"القنوات","quick.channelsSub":"البث والمصادر","quick.servers":"الخوادم","quick.serversSub":"الحالة والسعة","quick.security":"الأمان","quick.securitySub":"الجلسات والتدقيق","quick.monitoring":"المراقبة","quick.monitoringSub":"الاختبارات وزمن الاستجابة","quick.ai":"الذكاء وOpik","quick.aiSub":"الوكلاء والمراقبة",
      "rsv.secOverview":"نظرة عامة","rsv.secAccess":"وصول جديد","rsv.secClients":"عملائي","rsv.secWallet":"المحفظة","rsv.secStudio":"استوديو قوائم التشغيل","rsv.secPerf":"الأداء","rsv.secContact":"الدعم والتطبيق",
      "res.title":"فضاء الموزع","res.sub":"أنشئ وصولاً للعميل (Android أو Xtream) بسعر الجملة وببطاقة افتراضية.","res.refresh":"تحديث","res.myCard":"بطاقة الموزع","res.myDash":"لوحة التحكم","res.contact":"التواصل مع الدعم (شحن الرصيد)","res.app":"تطبيق Android (لعملائك)","res.newAccess":"وصول عميل جديد","res.d30":"شهر واحد","res.d90":"3 أشهر","res.d180":"6 أشهر","res.d365":"12 شهراً","res.dunlimited":"غير محدود","res.dcustom":"أيام…","res.days":"أيام","res.calc":"احسب السعر","res.generate":"إنشاء الوصول + البطاقة","res.clientCard":"بطاقة العميل","res.myClients":"عملائي",
      "res.creditLeft":"الرصيد المتبقي","res.creditForAccess":"لشراء أوصول","res.sales":"المبيعات","res.totalBought":"إجمالي الشراء (جملة)","res.margin":"الهامش المتراكم","res.creditOk":"يمكنك إنشاء أوصول.","res.creditNone":"الرصيد منتهٍ.","res.credit":"الرصيد","res.marginLabel":"الهامش","res.version":"الإصدار","res.apk":"APK","res.downloadShare":"⬇ تحميل / مشاركة","res.standardFeatures":"قياسي","res.proFeatures":"باقة Pro","res.appHint":"أعطِ رابط APK ورمز التفعيل للعميل. التطبيق يشمل القنوات والأفلام والمسلسلات والرياضة و(في Pro) Watch Together وLive Creator TikTok.","res.noCard":"لا توجد بطاقة بعد. اختر المدة ثم «احسب السعر» ثم «إنشاء الوصول + البطاقة». تبقى آخر بطاقة هنا.","res.noContact":"لا توجد جهة اتصال مُعدة — على المشرف إدخالها في الأعمال → الموزعون → جهات الاتصال.","res.email":"البريد","res.phone":"الهاتف","res.whatsapp":"واتساب","res.telegram":"تيليغرام","res.location":"الموقع","res.openWhatsapp":"فتح واتساب","res.calcServer":"حساب الخادم…","res.publicPrice":"السعر العام (الشبكة)","res.wholesalePrice":"سعر الجملة (تكلفتك)","res.yourMargin":"هامشك","res.quoteNote":"سعر الخادم الدقيق — مطابق للبطاقة المُنشأة.","res.creditExhausted":"الرصيد منتهٍ","res.needCredit":"تحتاج {need} دج (الرصيد: {credit}). تواصل معنا للشحن:","res.creditInsufficient":"رصيد غير كافٍ — تواصل معنا","res.accessCreated":"تم إنشاء الوصول: {code}","res.code":"الرمز","res.pack":"الباقة","res.daysCol":"الأيام","res.expire":"ينتهي","res.statusCol":"الحالة","res.note":"ملاحظة","res.noneClients":"لا يوجد عملاء","res.urlXtream":"رابط Xtream","res.username":"المستخدم","res.password":"كلمة المرور","res.playlist":"قائمة M3U","res.public":"السعر العام","res.wholesale":"سعر الجملة","res.duration":"المدة: {d} يوماً · {p} {cur} (جملة {w})","res.copied":"تم النسخ","res.copiedLink":"تم نسخ الرابط",
      "store.title":"المتجر / نقاط البيع","store.sub":"المنتجات والمخزون والأرقام التسلسلية والمبيعات. DilanTV هو المنتج الرئيسي: مشمول لكل موزع، غير قابل للحذف، ومتزامن مع المشرف.","store.refresh":"تحديث","store.shopTitle":"متجري — رابط العميل","store.posTitle":"نقطة البيع — بيع جديد","store.productsTitle":"المنتجات","store.addProduct":"＋ إضافة منتج","store.serialsTitle":"الأرقام التسلسلية (S/N)","store.salesTitle":"آخر المبيعات","store.adminTitle":"متاجر الموزعين (مزامنة المشرف)","store.adminHint":"DilanTV هو المنتج الرئيسي: مشمول، غير قابل للحذف، ومرئي لدى جميع الموزعين."
    }
  }
};
let CC_LANG_CUR = "fr";
const CC_TITLES = { fr: "DilanTV — Control Center", en: "DilanTV — Control Center", ar: "DilanTV — مركز التحكم" };
function t(key, vars) {
  const cur = (CC_LANG[CC_LANG_CUR] && CC_LANG[CC_LANG_CUR].ui) || {};
  const fr = CC_LANG.fr.ui || {};
  let out = cur[key] != null ? cur[key] : (fr[key] != null ? fr[key] : key);
  if (vars) for (const k in vars) out = out.split("{" + k + "}").join(String(vars[k]));
  return out;
}
function applyLang(lang) {
  if (!CC_LANG[lang]) lang = "fr";
  CC_LANG_CUR = lang;
  const dict = CC_LANG[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  if (CC_TITLES[lang]) document.title = CC_TITLES[lang];
  try { localStorage.setItem("dilan_lang", lang); } catch (e) {}
  ccWrapLabels();
  $$(".navlink[data-tab]").forEach(a => {
    const k = a.dataset.tab; if (!k) return;
    const el = a.querySelector(".lbl");
    if (el && !a.dataset.lblFr) a.dataset.lblFr = el.textContent.trim();
    if (el && dict.tabs[k]) el.textContent = " " + dict.tabs[k];
  });
  $$(".side-group").forEach(g => {
    if (!g.dataset.lblFr) g.dataset.lblFr = g.textContent.trim();
    const idx = CC_LANG.fr.groups.indexOf(g.dataset.lblFr);
    if (idx >= 0 && dict.groups[idx]) g.textContent = dict.groups[idx];
  });
  $$("[data-i18n]").forEach(el => { const k = el.dataset.i18n; if (k) el.textContent = t(k); });
  $$("[data-i18n-ph]").forEach(el => { const k = el.dataset.i18nPh; if (k) el.setAttribute("placeholder", t(k)); });
  $$("[data-i18n-title]").forEach(el => { const k = el.dataset.i18nTitle; if (k) el.setAttribute("title", t(k)); });
  $$("[data-i18n-aria]").forEach(el => { const k = el.dataset.i18nAria; if (k) el.setAttribute("aria-label", t(k)); });
  $$("[data-lang]").forEach(b => b.classList.toggle("on", b.dataset.lang === lang));
  const b = document.getElementById("langBtn"); if (b) b.textContent = lang.toUpperCase();
  if ($("#crumbs")) ccCrumbs(CURRENT_TAB || "dash");
  if (CC_NOTIF_DATA || CC_NOTIF_ERR) ccRenderNotifs(CC_NOTIF_DATA, CC_NOTIF_ERR);
  if (ME) {
    try {
      if (ME.role === "reseller" && CURRENT_TAB === "reseller") loadResellerSpace();
      else if ((ME.role === "admin" || ME.role === "owner") && CURRENT_TAB === "dash") loadDash();
    } catch (e) {}
  }
}
function ccInitLang() {
  const b = document.getElementById("langBtn"), menu = document.getElementById("langMenu");
  function closeMenu() { if (menu) menu.classList.add("hidden"); if (b) b.setAttribute("aria-expanded", "false"); }
  if (b && menu) {
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      const open = menu.classList.toggle("hidden") === false;
      b.setAttribute("aria-expanded", String(open));
    });
    menu.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-lang]");
      if (btn) { applyLang(btn.dataset.lang); closeMenu(); }
      e.stopPropagation();
    });
    document.addEventListener("click", function (e) { if (!menu.classList.contains("hidden") && !menu.contains(e.target) && !b.contains(e.target)) closeMenu(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });
  }
  $$(".login-lang [data-lang]").forEach(btn => btn.addEventListener("click", function () { applyLang(btn.dataset.lang); }));
}
let CC_INIT = false;
function ccInit() { if (CC_INIT) return; CC_INIT = true; ccInitSidebar(); ccInitSearch(); ccInitNotifs(); ccInitLang(); try { setInterval(function () { if (ME && (ME.role === "admin" || ME.role === "owner") && document.visibilityState !== "hidden") ccLoadNotifs(); }, 60000); } catch (e) {} }

let CURRENT_TAB = "dash";
function nav(name, push = true) {
  if (!TABS.includes(name)) name = "dash";
  if (!ME && name !== "dash") { showLogin(); return; }
  CURRENT_TAB = name;
  $$(".navlink").forEach(a => a.classList.toggle("on", a.dataset.tab === name));
  $$(".tab").forEach(s => s.classList.toggle("hidden", s.id !== "tab-" + name));
  const want = BASE + (name === "dash" ? "" : name);
  if (location.pathname !== want) {
    try { (push ? history.pushState : history.replaceState).call(history, { tab: name }, "", want); } catch (e) {}
  }
  closeSidebar();
  try { ccCrumbs(name); } catch (e) {}
  const fn = { dash: loadDash, support: loadSupport, communication: loadComm, users: loadUsers, devices: loadDevices, channels: loadChannels, movies: loadMovies, series: loadSeries, playlists: loadPlaylists, discovery: loadDiscovery, wallet: loadWalletAdmin, sales: loadSalesAI, sources: loadSources, servers: loadServers, sports: loadSports, live: loadLive, monitoring: loadMonitoring, maintenance: loadMaint, logs: loadLogs, ai: loadAI, agents: loadAgents, activation: loadActivation, finance: loadFinance, resellers: loadResellers, reseller: loadResellerSpace, store: loadStore, security: loadSecurity, version: loadVersion, profile: loadProfile }[name];
  if (fn) fn();
}
function openSidebar() { $("#sidebar").classList.add("open"); $("#scrim").classList.add("show"); }
function closeSidebar() { $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show"); }

/* ---------- Reseller wallet (admin) ---------- */
let WALLET = { overview: null, pricing: null, recharges: null };
async function loadWalletAdmin() {
  const [ov, pr, rc] = await Promise.all([api("/api/wallet/admin/overview"), api("/api/wallet/admin/pricing"), api("/api/wallet/admin/recharges?status=pending")]);
  WALLET.overview = ov.ok ? ov : null; WALLET.pricing = pr.ok ? pr : null; WALLET.recharges = rc.ok ? rc : null;
  walletKpis(); walletResellers(); walletRecharges(); walletPricing(); walletPacks(); walletMethods();
  const sel = $("#wallet-ledger-user");
  if (sel && WALLET.overview) {
    const cur = sel.value;
    sel.innerHTML = `<option value="0">Tous les resellers</option>` + (WALLET.overview.resellers || []).map(r => `<option value="${r.id}">${esc(r.name || r.email)} (#${r.id})</option>`).join("");
    sel.value = cur && [...sel.options].some(o => o.value === cur) ? cur : "0";
  }
  walletLedger();
}
function walletKpis() {
  const el = $("#wallet-kpis"); if (!el) return;
  const t = (WALLET.overview && WALLET.overview.totals) || {};
  el.innerHTML = kpi("Resellers", t.resellers || 0) + kpi("Crédit en circulation", (t.balance || 0) + " DZD", "solde disponible", true) +
    kpi("Total acheté", (t.purchased || 0) + " DZD", "crédit rechargé") + kpi("Total consommé", (t.consumed || 0) + " DZD") +
    kpi("Ventes", t.sales || 0) + kpi("Revenu reseller", (t.revenue || 0) + " DZD") +
    kpi("Recharges en attente", t.pending_recharges || 0, "à vérifier", (t.pending_recharges || 0) > 0);
}
function walletResellers() {
  const el = $("#wallet-resellers"); if (!el) return;
  const rows = (WALLET.overview && WALLET.overview.resellers) || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Reseller</th><th>Solde</th><th>Acheté</th><th>Consommé</th><th>Ventes</th><th>Revenu</th><th>Tier</th><th>Statut</th><th>Dernière</th><th></th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${r.id}</td><td><b>${esc(r.name || r.email)}</b><div class="small muted">${esc(r.email)}</div></td>
      <td><b>${r.balance} DZD</b></td><td>${r.total_purchased}</td><td>${r.total_consumed}</td><td>${r.sales_count}</td><td>${r.revenue} DZD</td>
      <td><select onchange="walletTier(${r.id},this.value)" style="width:110px">${["bronze","silver","gold"].map(t=>`<option value="${t}" ${r.tier===t?"selected":""}>${t}</option>`).join("")}</select></td>
      <td>${r.status === "active" ? badge("ACTIF","ok") : badge("SUSPENDU","bad")}</td>
      <td class="small muted">${r.last_transaction ? fmt(r.last_transaction.ts)+"<br>"+esc(r.last_transaction.type) : "—"}</td>
      <td class="r nowrap"><button class="btn sm primary" onclick="walletCredit(${r.id})">＋ Crédit</button> <button class="btn sm" onclick="walletCredit(${r.id},'set')">Définir</button> <button class="btn sm ${r.status==='active'?'danger':''}" onclick="walletSuspend(${r.id},'${r.status==='active'?'suspended':'active'}')">${r.status==='active'?'Suspendre':'Réactiver'}</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucun reseller");
}
function walletRecharges() {
  const el = $("#wallet-recharges"); if (!el) return;
  const rows = (WALLET.recharges && WALLET.recharges.recharges) || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Reseller</th><th>Montant</th><th>Méthode</th><th>Référence</th><th>Date</th><th></th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${r.id}</td><td>${esc((r.user_name || "") + " #" + r.user_id)}</td><td><b>${r.credit} DZD</b></td><td>${esc(r.method)}</td><td class="small">${esc(r.reference || "—")}</td><td class="small muted">${fmt(r.requested_at)}</td>
      <td class="r nowrap"><button class="btn sm primary" onclick="walletApprove(${r.id})">Approuver</button> <button class="btn sm danger" onclick="walletReject(${r.id})">Rejeter</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucune demande en attente");
}
async function walletLedger() {
  const el = $("#wallet-ledger"); if (!el) return; el.innerHTML = skel(3);
  const uid = ($("#wallet-ledger-user") && $("#wallet-ledger-user").value) || "0";
  const d = await api("/api/wallet/admin/transactions?limit=200&user_id=" + encodeURIComponent(uid));
  if (!d.ok) { el.innerHTML = empty(d.error || "Erreur"); return; }
  const rows = d.transactions || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Date</th><th>Reseller</th><th>Type</th><th>Montant</th><th>Solde après</th><th>Motif</th><th>Réf.</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${r.id}</td><td class="small muted">${fmt(r.ts)}</td><td>${esc(r.user_name || ("#" + r.user_id))}</td><td>${badge(esc(r.type), r.direction === "credit" ? "ok" : "warn")}</td><td><b>${r.amount} DZD</b></td><td>${r.balance_after} DZD</td><td class="small">${esc(r.reason || "")}</td><td class="mono small">${esc(r.ref || "")}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune transaction");
}
function walletPricing() {
  const el = $("#wallet-pricing"); if (!el) return;
  const rows = (WALLET.pricing && WALLET.pricing.pricing) || [];
  if (!rows.length) { el.innerHTML = empty("Tarifs indisponibles"); return; }
  el.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Tier</th><th>Plan</th><th>Durée</th><th>Prix de gros</th><th>Prix public</th><th>Marge</th><th>Actif</th></tr></thead><tbody>` +
    rows.map(r => `<tr data-tier="${esc(r.tier)}" data-plan="${esc(r.plan)}" data-days="${r.days}"><td><b>${esc(r.tier)}</b></td><td>${esc(r.plan)}</td><td>${+r.days === 0 ? "Illimité" : r.days + " j"}</td>
      <td><input type="number" min="0" data-w value="${r.wholesale}" style="width:110px"></td>
      <td><input type="number" min="0" data-r value="${r.retail}" style="width:110px"></td>
      <td>${(r.retail - r.wholesale).toFixed(0)} DZD</td>
      <td><input type="checkbox" data-e ${+r.enabled ? "checked" : ""}></td></tr>`).join("") + `</tbody></table></div>`;
}
async function walletPricingSave() {
  const rows = $$("#wallet-pricing tr[data-tier]");
  let ok = 0, fail = 0;
  for (const tr of rows) {
    const body = { tier: tr.dataset.tier, plan: tr.dataset.plan, days: +tr.dataset.days, wholesale: +tr.querySelector("[data-w]").value, retail: +tr.querySelector("[data-r]").value, enabled: tr.querySelector("[data-e]").checked ? 1 : 0 };
    const d = await api("/api/wallet/admin/pricing", { method: "POST", body: JSON.stringify(body) });
    d.ok ? ok++ : fail++;
  }
  toast(`Tarifs : ${ok} enregistrés${fail ? (", " + fail + " échecs") : ""}`, fail ? "warn" : "ok");
  loadWalletAdmin();
}
function walletPacks() {
  const el = $("#wallet-packs"); if (!el) return;
  const packs = (WALLET.pricing && WALLET.pricing.packs) || [];
  el.innerHTML = packs.map(p => `<div class="list-row"><span><b>${esc(p.name)}</b><div class="small muted">${+p.enabled ? "Actif" : "Désactivé"} · prix ${p.price} DZD</div></span>
    <input type="number" value="${p.credit}" data-pack-credit="${p.id}" style="width:110px" title="Crédit portefeuille">
    <input type="number" value="${p.price}" data-pack-price="${p.id}" style="width:110px" title="Prix payé">
    <label class="check"><input type="checkbox" data-pack-en ${+p.enabled ? "checked" : ""}> actif</label>
    <button class="btn sm" onclick="walletPackSave(${p.id})">💾</button></div>`).join("") +
    `<div class="row" style="margin-top:10px"><input id="wp-name" placeholder="Nouveau pack"><input id="wp-credit" type="number" placeholder="Crédit"><input id="wp-price" type="number" placeholder="Prix"><button class="btn primary sm" onclick="walletPackSave(0)">＋ Ajouter</button></div>`;
}
async function walletPackSave(id) {
  const body = id ? { id, credit: +$(`[data-pack-credit="${id}"]`).value, price: +$(`[data-pack-price="${id}"]`).value, enabled: $(`[data-pack-en="${id}"]`).checked ? 1 : 0, name: (WALLET.pricing.packs.find(x => +x.id === +id) || {}).name }
    : { name: $("#wp-name").value.trim(), credit: +$("#wp-credit").value, price: +$("#wp-price").value, enabled: 1 };
  const d = await api("/api/wallet/admin/pack", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Pack enregistré" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) loadWalletAdmin();
}
function walletMethods() {
  const el = $("#wallet-methods"); if (!el) return;
  const ms = (WALLET.pricing && WALLET.pricing.methods) || [];
  el.innerHTML = ms.map(m => `<div class="list-row"><span><b>${esc(m.name)}</b><div class="small muted mono">${esc(m.mkey)}</div></span>
    <label class="check"><input type="checkbox" data-m-en="${m.id}" ${+m.enabled ? "checked" : ""}> actif</label>
    <label class="check"><input type="checkbox" data-m-proof="${m.id}" ${+m.requires_proof ? "checked" : ""}> preuve</label>
    <button class="btn sm" onclick="walletMethodSave(${m.id})">💾</button></div>`).join("") +
    `<div class="row" style="margin-top:10px"><input id="wm-key" placeholder="clé (ex: ccp)"><input id="wm-name" placeholder="Nom"><button class="btn primary sm" onclick="walletMethodSave(0)">＋ Ajouter</button></div>`;
}
async function walletMethodSave(id) {
  const cur = id ? (WALLET.pricing.methods.find(m => +m.id === +id) || {}) : {};
  const body = id ? { id, mkey: cur.mkey, name: cur.name, enabled: $(`[data-m-en="${id}"]`).checked ? 1 : 0, requires_proof: $(`[data-m-proof="${id}"]`).checked ? 1 : 0, instructions: cur.instructions }
    : { mkey: $("#wm-key").value.trim(), name: $("#wm-name").value.trim(), enabled: 1, requires_proof: 1 };
  const d = await api("/api/wallet/admin/method", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Méthode enregistrée" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) loadWalletAdmin();
}
function walletCredit(id, mode) {
  mode = mode || "add";
  openModal(mode === "set" ? "Définir le solde" : "Créditer le portefeuille",
    `<label class="f">Montant (DZD)</label><input id="wc-amount" type="number" value="1000"><label class="f">Motif obligatoire</label><input id="wc-reason" placeholder="Ex: recharge espèces reçue"><label class="f">Référence (optionnelle)</label><input id="wc-ref" placeholder="REF-...">`,
    async () => {
      const body = { user_id: id, amount: parseFloat($("#wc-amount").value || "0"), mode, reason: $("#wc-reason").value.trim(), ref: $("#wc-ref").value.trim() };
      const d = await api("/api/wallet/admin/credit", { method: "POST", body: JSON.stringify(body) });
      toast(d.ok ? ("Solde : " + d.credit + " DZD (réf " + (d.ref || "") + ")") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
      if (d.ok) { closeModal(); loadWalletAdmin(); }
    }, "Valider");
}
async function walletApprove(id) {
  const d = await api("/api/wallet/admin/recharge/approve", { method: "POST", body: JSON.stringify({ request_id: id, note: "Vérifié par admin" }) });
  toast(d.ok ? (d.duplicate ? "Déjà approuvée (idempotent)" : "Recharge approuvée") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) loadWalletAdmin();
}
async function walletReject(id) {
  const note = prompt("Motif du rejet :", "Paiement non vérifié") || "Paiement non vérifié";
  const d = await api("/api/wallet/admin/recharge/reject", { method: "POST", body: JSON.stringify({ request_id: id, note }) });
  toast(d.ok ? "Recharge rejetée" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) loadWalletAdmin();
}
async function walletSuspend(id, status) {
  const reason = status === "suspended" ? (prompt("Motif de suspension :", "Vérification administrative") || "Vérification administrative") : "Réactivation";
  const d = await api("/api/wallet/admin/status", { method: "POST", body: JSON.stringify({ user_id: id, status, reason }) });
  toast(d.ok ? ("Statut : " + d.status) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) loadWalletAdmin();
}
async function walletTier(id, tier) {
  const d = await api("/api/wallet/admin/tier", { method: "POST", body: JSON.stringify({ user_id: id, tier }) });
  toast(d.ok ? ("Tier : " + tier) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
}
function walletExport() {
  const rows = (WALLET.overview && WALLET.overview.resellers) || [];
  let csv = "id;nom;email;solde;achete;consomme;ventes;revenu;tier;statut\n";
  rows.forEach(r => { csv += [r.id, r.name, r.email, r.balance, r.total_purchased, r.total_consumed, r.sales_count, r.revenue, r.tier, r.status].map(x => `"${String(x == null ? "" : x).replace(/"/g, '""')}"`).join(";") + "\n"; });
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "dilantv-reseller-wallets.csv"; a.click();
  toast("Relevé exporté", "ok");
}

/* ---------- Reseller wallet (espace revendeur) ---------- */
let RSV_WALLET = null, RSV_SIM = { packId: 0, items: [] };
async function loadResellerWallet() {
  const el = $("#rsv-wallet"); if (!el) return; el.innerHTML = skel(3);
  const [me, perf] = await Promise.all([api("/api/wallet/me"), api("/api/wallet/performance")]);
  if (!me.ok) { el.innerHTML = empty(me.error || "Portefeuille indisponible"); return; }
  RSV_WALLET = me;
  const w = me.wallet || {}, packs = me.packs || [], methods = me.methods || [];
  const low = (+w.balance || 0) < 245;
  $("#rsv-perf").innerHTML = perf.ok ? `<div class="kpis">` + kpi("Packs achetés", perf.packs_purchased) + kpi("Crédit reçu", (perf.credit_received || 0) + " DZD") + kpi("Crédit consommé", (perf.total_consumed || 0) + " DZD") + kpi("Ventes", perf.sales_count || 0) + kpi("Revenu réel", (perf.retail_total || 0) + " DZD", null, true) + kpi("Profit réalisé", (perf.profit_total || 0) + " DZD") + `</div>` +
    ((perf.by_plan_duration || []).length ? `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Plan</th><th>Durée</th><th>Quantité</th><th>Gros</th><th>Revenu réel</th></tr></thead><tbody>` + perf.by_plan_duration.map(x => `<tr><td>${esc(x.plan)}</td><td>${x.days} j</td><td>${x.n}</td><td>${x.ws} DZD</td><td>${x.ret} DZD</td></tr>`).join("") + `</tbody></table></div>` : "") : empty("Performance indisponible");
  el.innerHTML = `<div class="kpis">` + kpi("Solde disponible", (w.balance || 0) + " DZD", low ? "⚠ recharge recommandée" : "prêt pour vendre", true) + kpi("Total acheté", (me.total_purchased || 0) + " DZD") + kpi("Total consommé", (me.total_consumed || 0) + " DZD") + kpi("Ventes", me.sales_count || 0) + `</div>` +
    (low ? `<p class="hint" style="color:var(--warn)">Solde faible : le prochain abonnement peut être refusé. Demandez une recharge.</p>` : "") +
    `<h4 style="margin:12px 0 6px">Packs de recharge</h4><div class="wallet-pack-grid">` +
    packs.map(p => `<div class="wallet-pack"><b>${esc(p.name)}</b><div class="big">${p.credit} DZD</div><div class="small muted">Prix ${p.price} DZD · crédit portefeuille</div><button class="btn sm primary" onclick="rsvRecharge(${p.id})">Demander</button><button class="btn sm" onclick="rsvSimInit(${p.id})">Simuler</button></div>`).join("") + `</div>` +
    `<h4 style="margin:12px 0 6px">Demandes en attente</h4>` + ((perf.pending_recharges || []).length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Montant</th><th>Méthode</th><th>Statut</th></tr></thead><tbody>` + perf.pending_recharges.map(r => `<tr><td>${r.id}</td><td>${r.credit} DZD</td><td>${esc(r.method)}</td><td>${statusBadge(r.status)}</td></tr>`).join("") + `</tbody></table></div>` : `<p class="hint">Aucune demande en attente.</p>`) +
    `<h4 style="margin:12px 0 6px">Historique du grand livre</h4>` + ((perf.transactions || []).length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Montant</th><th>Solde</th><th>Motif</th><th></th></tr></thead><tbody>` + perf.transactions.map(t => `<tr><td class="small muted">${fmt(t.ts)}</td><td>${esc(t.type)}</td><td><b>${t.amount} DZD</b></td><td>${t.balance_after} DZD</td><td class="small">${esc(t.reason)}</td><td>${t.type === "recharge" ? `<button class="btn sm" onclick="rsvReceipt('${esc(t.ref || "")}')">Reçu</button>` : ""}</td></tr>`).join("") + `</tbody></table></div>` : empty("Aucune transaction"));
  rsvSimRender();
}
function rsvReceipt(ref) {
  const txt = `DilanTV — Reçu de recharge\nRéférence: ${ref}\nReseller: ${(ME && (ME.name || ME.email)) || ""}\nDate: ${new Date().toLocaleString()}\nMontant crédité: voir portefeuille\n`;
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" })); a.download = "recu-" + String(ref).replace(/[^a-z0-9:\-]/gi, "_") + ".txt"; a.click();
}
function rsvRecharge(packId) {
  const packs = (RSV_WALLET && RSV_WALLET.packs) || [], methods = (RSV_WALLET && RSV_WALLET.methods) || [];
  const p = packs.find(x => +x.id === +packId) || {};
  const key = "rq-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
  openModal("Demande de recharge — " + (p.name || ""),
    `<div class="list-row"><span>Crédit demandé</span><b>${p.credit || 0} DZD</b></div>
     <label class="f">Moyen de paiement</label><select id="rr-method">${methods.map(m => `<option value="${esc(m.mkey)}">${esc(m.name)}</option>`).join("")}</select>
     <label class="f">Référence du paiement</label><input id="rr-ref" placeholder="N° transaction / reçu">
     <label class="f">Preuve (texte ou lien, optionnel)</label><input id="rr-proof" placeholder="Lien screenshot, note…">
     <p class="hint">Le crédit n'est jamais ajouté automatiquement : un admin doit vérifier puis approuver.</p>
     <input type="hidden" id="rr-key" value="${key}">`,
    async () => {
      const d = await api("/api/wallet/recharge/request", { method: "POST", body: JSON.stringify({ pack_id: packId, method: $("#rr-method").value, reference: $("#rr-ref").value.trim(), proof: $("#rr-proof").value.trim(), idempotency_key: $("#rr-key").value }) });
      toast(d.ok ? "Demande envoyée — en attente de validation admin" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
      if (d.ok) { closeModal(); loadResellerWallet(); }
    }, "Envoyer la demande");
}
function rsvSimInit(packId) { RSV_SIM = { packId, items: [] }; rsvSimRender(); const el = $("#rsv-sim"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }
function rsvSimAdd() {
  const plan = $("#sim-plan").value, days = +$("#sim-days").value || 0, qty = Math.max(1, +$("#sim-qty").value || 1);
  RSV_SIM.items.push({ plan, days, qty }); rsvSimRender();
}
function rsvSimRender() {
  const el = $("#rsv-sim"); if (!el) return;
  const packs = (RSV_WALLET && RSV_WALLET.packs) || [];
  if (!packs.length) { el.innerHTML = empty("Packs indisponibles"); return; }
  if (!RSV_SIM.packId) RSV_SIM.packId = packs[0].id;
  el.innerHTML = `<div class="row" style="gap:8px;flex-wrap:wrap"><select id="sim-pack">${packs.map(p => `<option value="${p.id}" ${+p.id === +RSV_SIM.packId ? "selected" : ""}>${esc(p.name)} — ${p.credit} DZD</option>`).join("")}</select>
    <select id="sim-plan"><option value="standard">Standard</option><option value="pro">Pro</option></select>
    <select id="sim-days"><option value="30">1 mois</option><option value="90">3 mois</option><option value="180">6 mois</option><option value="365">12 mois</option><option value="0">Illimité</option></select>
    <input id="sim-qty" type="number" value="1" min="1" style="max-width:90px"><button class="btn sm primary" onclick="rsvSimAdd()">＋ Ajouter</button>
    <button class="btn sm" onclick="rsvSimRun()">Calculer (serveur)</button></div>
    <div id="sim-items" class="small" style="margin-top:8px">${RSV_SIM.items.map((x, i) => `• ${x.qty}× ${x.plan} ${x.days === 0 ? "∞" : x.days + "j"} <button class="btn sm" onclick="RSV_SIM.items.splice(${i},1);rsvSimRender()">✕</button>`).join("<br>") || "Aucune combinaison ajoutée."}</div>
    <div id="sim-result" style="margin-top:8px"></div>`;
  const sel = $("#sim-pack"); if (sel) sel.onchange = () => { RSV_SIM.packId = +sel.value; };
}
async function rsvSimRun() {
  const el = $("#sim-result"); if (!el) return; el.innerHTML = skel(1);
  const d = await api("/api/wallet/simulate", { method: "POST", body: JSON.stringify({ pack_id: RSV_SIM.packId, items: RSV_SIM.items }) });
  if (!d.ok) { el.innerHTML = empty(d.error || "Simulation impossible"); return; }
  el.innerHTML = `<div class="kpis">` + kpi("Coût de gros", d.total_wholesale + " DZD") + kpi("Revenu potentiel", d.total_retail + " DZD") + kpi("Profit potentiel", d.potential_profit + " DZD", null, true) + kpi("Abonnements", d.subscriptions) + kpi("Crédit restant", d.remaining_credit + " DZD") + `</div>` +
    (d.over_budget ? `<p class="hint" style="color:var(--bad)">${esc(d.error)}</p>` : "") +
    `<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Plan</th><th>Durée</th><th>Max</th><th>Gros</th><th>Public</th><th>Revenu potentiel</th><th>Profit potentiel</th><th>Reste</th></tr></thead><tbody>` +
    (d.matrix || []).map(m => `<tr><td>${esc(m.plan)}</td><td>${+m.days === 0 ? "∞" : m.days + " j"}</td><td>${m.max_qty}</td><td>${m.wholesale}</td><td>${m.retail}</td><td>${m.potential_revenue}</td><td><b>${m.potential_profit}</b></td><td>${m.remaining_credit}</td></tr>`).join("") + `</tbody></table></div>
    <p class="hint">Résultats simulés, distincts des ventes réelles. Aucun débit n'a eu lieu.</p>`;
}

/* ---------- Sales & Marketing AI ---------- */
let SALES = { panel: "overview", data: {} };
async function loadSalesAI(panel) {
  SALES.panel = panel || SALES.panel || "overview";
  const [ov, adv, res, fc, cmp, ret, comp, act, cfg] = await Promise.all([
    api("/api/sales/overview"), api("/api/sales/advisor"), api("/api/sales/resellers"), api("/api/sales/forecast"),
    api("/api/sales/campaigns"), api("/api/sales/retention"), api("/api/sales/competitors"), api("/api/sales/activity"), api("/api/sales/settings?x=1")
  ]);
  SALES.data = { ov, adv, res, fc, cmp, ret, comp, act, cfg };
  salesSubnav(); salesRender();
}
function salesSubnav() {
  const el = $("#sales-subnav"); if (!el) return;
  const items = [["overview","Vue d'ensemble"],["advisor","Conseiller AI"],["analytics","Analytique"],["customers","Clients directs"],["resellers","Réseau resellers"],["simulator","Simulateur packs"],["marketing","Studio marketing"],["campaigns","Campagnes"],["retention","Rétention"],["forecast","Prévisions"],["competitors","Concurrence"],["settings","Réglages"],["activity","Activité"]];
  el.innerHTML = items.map(([k, l]) => `<button type="button" class="btn sm ${SALES.panel===k?"primary":""}" onclick="loadSalesAI('${k}')">${esc(l)}</button>`).join("");
}
function salesRender() {
  const el = $("#sales-panel"); if (!el) return;
  const d = SALES.data, m = (d.ov && d.ov.ok) ? d.ov : {};
  const cur = m.currency || "DZD";
  const P = SALES.panel;
  if (P === "overview" || P === "analytics") {
    el.innerHTML = `<div class="kpis">` + kpi("Objectif profit", (m.target_profit || 0) + " " + cur) + kpi("Revenu subscription", (m.subscription_revenue || 0) + " " + cur, "direct + gros reseller", true) + kpi("Contribution", (m.contribution || 0) + " " + cur, "objectif " + (m.target_progress || 0) + "%") + kpi("Dépenses période", (m.expenses || 0) + " " + cur) + kpi("Trésorerie recharges", (m.wallet_cash || 0) + " " + cur, "PAS un revenu") + kpi("Ventes", m.sales || 0, (m.direct_sales || 0) + " direct · " + (m.reseller_sales || 0) + " reseller") + kpi("Nouveaux clients", m.new_customers || 0) + kpi("Renouvellements", m.renewals || 0) + kpi("Actifs", m.active_subscriptions || 0) + kpi("Expirent 30j", m.expiring_30 || 0) + kpi("Expirent 7j", m.expiring_7 || 0, null, (m.expiring_7 || 0) > 0) + kpi("Churn", (m.churn_rate || 0) + "%") + kpi("Resellers actifs", (m.active_resellers || 0) + " / " + (m.total_resellers || 0)) + kpi("ARPU", (m.arpu || 0) + " " + cur) + kpi("Capacité", (m.capacity_utilization || 0) + "%", (m.active_subscriptions || 0) + " / " + (m.capacity || 0)) + `</div>` +
      ((m.series || []).length ? `<div class="card cc-glass" style="margin-top:12px"><h3>Activité par jour</h3><div class="sales-chart">` + m.series.map(x => `<div class="bar"><i style="height:${Math.min(100, (x.rev / Math.max(1, Math.max(...m.series.map(y => +y.rev))) * 100))}%"></i><span>${esc(String(x.d).slice(5))}</span></div>`).join("") + `</div></div>` : "") +
      `<div class="card cc-glass" style="margin-top:12px"><h3>Définitions</h3>${Object.entries(m.definitions || {}).map(([k, v]) => `<div class="list-row"><span class="mono small">${esc(k)}</span><span class="small">${esc(v)}</span></div>`).join("")}</div>`;
  } else if (P === "advisor") {
    const a = (d.adv && d.adv.ok) ? d.adv : {};
    el.innerHTML = `<div class="card cc-glass"><h3>Recommandations — autonomie niveau ${esc(String(a.autonomy || 1))} (${esc(a.mode || "analysis")})</h3><ul>${(a.recommendations || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul><p class="hint">L'agent ne modifie jamais prix, soldes ni écritures : Finance Agent et l'admin gardent l'autorité.</p></div>` +
      `<div class="card cc-glass" style="margin-top:12px"><h3>Top resellers</h3>${salesResellerTable(a.top_resellers || [])}</div>`;
  } else if (P === "customers") {
    el.innerHTML = `<div class="card cc-glass"><h3>Clients directs / leads</h3><div class="row"><input id="lead-name" placeholder="Nom"><input id="lead-phone" placeholder="Téléphone"><select id="lead-source"><option>facebook</option><option>instagram</option><option>tiktok</option><option>whatsapp</option><option>website</option><option>reseller_referral</option><option>organic</option><option>other</option></select><button class="btn primary sm" onclick="salesLeadAdd()">＋ Ajouter</button></div><div class="table-wrap" id="sales-leads" style="margin-top:8px"></div></div>` + ((d.adv && d.adv.metrics) ? `<div class="card cc-glass" style="margin-top:12px"><h3>Acquisition</h3><div class="kpis">` + kpi("Nouveaux clients", d.adv.metrics.new_customers) + kpi("Renouvellements", d.adv.metrics.renewals) + kpi("Churn", (d.adv.metrics.churn_rate || 0) + "%") + kpi("ARPU", (d.adv.metrics.arpu || 0) + " " + cur) + `</div></div>` : "");
    salesLeads();
  } else if (P === "resellers") {
    el.innerHTML = `<div class="card cc-glass"><h3>Réseau resellers — performance réelle</h3>${salesResellerTable((d.res && d.res.resellers) || [])}</div>`;
  } else if (P === "simulator") {
    el.innerHTML = `<div class="card cc-glass"><h3>Comparaison des packs</h3><div id="sales-sim-cards"></div><div class="row" style="margin-top:8px"><input id="sales-sim-user" type="number" placeholder="user_id reseller" style="max-width:180px"><select id="sales-sim-pack"></select><button class="btn sm primary" onclick="salesSimRun()">Calculer</button></div><div id="sales-sim-result" style="margin-top:8px"></div></div>`;
    salesSimCards();
  } else if (P === "marketing" || P === "campaigns") {
    el.innerHTML = `<div class="card cc-glass"><h3>Studio marketing — préparation uniquement</h3><div class="grid cols-2"><div><label class="f">Brief / objectif</label><textarea id="mk-brief" rows="2"></textarea><label class="f">Audience</label><input id="mk-audience" value="Familles algériennes, sport et films"><label class="f">Canal</label><select id="mk-channel"><option>Facebook</option><option>Instagram</option><option>TikTok</option><option>WhatsApp</option><option>Website</option></select></div><div><label class="f">Langue</label><select id="mk-lang"><option value="fr">FR</option><option value="dz">Darija</option><option value="ar">AR</option><option value="en">EN</option></select><label class="f">Budget (DZD)</label><input id="mk-budget" type="number" value="0"><label class="f">Durée (jours)</label><input id="mk-duration" type="number" value="7"></div></div><button class="btn primary" style="margin-top:8px" onclick="salesCampaignGenerate()">Générer un brouillon</button><p class="hint">Aucune publication automatique. Pas de faux témoignages, fausses disponibilités ni fausses promotions.</p></div><div class="card cc-glass" style="margin-top:12px"><h3>Campagnes</h3><div class="table-wrap" id="sales-campaigns"></div></div>`;
    salesCampaigns();
  } else if (P === "retention") {
    const r = (d.ret && d.ret.ok) ? d.ret : {};
    el.innerHTML = ["30","7","3","expired"].map(k => `<div class="card cc-glass" style="margin-top:12px"><h3>${k === "expired" ? "Expirés" : ("Expirent sous " + k + " jours")} — ${(r.counts && r.counts[k]) || 0}</h3><div class="table-wrap">` + (((r.buckets && r.buckets[k]) || []).length ? `<table><thead><tr><th>Code</th><th>Pack</th><th>Expire</th><th>Message préparé</th></tr></thead><tbody>` + r.buckets[k].map(x => `<tr><td class="mono">${esc(x.code)}</td><td>${esc(x.tier || "")}</td><td class="small">${fmt(x.expires_at)}</td><td class="small">${esc(x.message_fr)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun abonnement dans ce groupe")) + `</div></div>`).join("") + `<p class="hint">Messages préparés, aucun envoi automatique.</p>`;
  } else if (P === "forecast") {
    const f = (d.fc && d.fc.forecast) ? d.fc.forecast : {};
    el.innerHTML = `<div class="card cc-glass"><h3>Prévisions interactives</h3><div class="row" style="gap:8px;flex-wrap:wrap"><input id="fc-target" type="number" placeholder="Objectif profit" value="${f.target_profit || 30000}"><input id="fc-exp" type="number" placeholder="Dépenses" value="${f.expenses || 8242}"><input id="fc-budget" type="number" placeholder="Budget marketing" value="${f.marketing_budget || 0}"><input id="fc-cap" type="number" placeholder="Capacité" value="${f.capacity || 100}"><button class="btn sm primary" onclick="salesForecastRun()">Calculer</button></div><div id="sales-forecast" style="margin-top:8px">${salesForecastHtml(f)}</div></div>`;
  } else if (P === "competitors") {
    el.innerHTML = `<div class="card cc-glass"><h3>Veille concurrentielle (sources publiques déclaratives)</h3><div class="row"><input id="cp-name" placeholder="Concurrent"><input id="cp-src" placeholder="URL source publique"><input id="cp-prices" placeholder='Prix JSON {"1m":350}'><button class="btn primary sm" onclick="salesCompetitorAdd()">＋ Noter</button></div><p class="hint">Jamais de scraping de comptes privés ni de contournement d'authentification. La vérification reste déclarative.</p><div class="table-wrap" id="sales-comp" style="margin-top:8px"></div></div>`;
    salesCompetitors();
  } else if (P === "settings") {
    const c = (d.cfg && d.cfg.config) || {};
    el.innerHTML = `<div class="card cc-glass"><h3>Réglages Sales AI</h3><div class="grid cols-2"><div><label class="f">Objectif profit</label><input id="st-target" type="number" value="${c.target_profit || 30000}"><label class="f">Dépenses mensuelles</label><input id="st-exp" type="number" value="${c.monthly_expenses || 8242}"><label class="f">Capacité clients</label><input id="st-cap" type="number" value="${c.capacity || 100}"></div><div><label class="f">Budget marketing</label><input id="st-budget" type="number" value="${c.marketing_budget || 0}"><label class="f">Autonomie (1 analyse, 2 prépare, 3 exécute approuvé)</label><input id="st-auto" type="number" min="1" max="3" value="${c.autonomy || 1}"><label class="f">Langue</label><input id="st-lang" value="${esc(c.language || "fr")}"></div></div><button class="btn primary" style="margin-top:8px" onclick="salesSettingsSave()">Enregistrer</button></div>`;
  } else {
    const a = (d.act && d.act.rows) || [];
    el.innerHTML = `<div class="card cc-glass"><h3>Activité de l'agent</h3><div class="table-wrap">` + (a.length ? `<table><thead><tr><th>#</th><th>Date</th><th>Type</th><th>Détail</th></tr></thead><tbody>` + a.map(x => `<tr><td>${x.id}</td><td class="small muted">${fmt(x.ts)}</td><td class="mono small">${esc(x.kind)}</td><td class="small">${esc(x.detail)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune activité")) + `</div></div>`;
  }
}
function salesResellerTable(rows) {
  if (!rows || !rows.length) return empty("Aucun reseller");
  return `<div class="table-wrap"><table><thead><tr><th>Reseller</th><th>Solde</th><th>Acheté</th><th>Consommé</th><th>Ventes</th><th>Revenu réel</th><th>Profit</th><th>Moy./sem.</th><th>Pack conseillé</th><th>Action</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td><b>${esc(r.name || r.email)}</b><div class="small muted">${esc(r.email || "")}</div></td><td><b>${r.balance} DZD</b></td><td>${r.total_purchased}</td><td>${r.total_consumed}</td><td>${r.sales_count}</td><td>${r.retail_revenue != null ? r.retail_revenue : (r.revenue || 0)} DZD</td><td>${r.profit != null ? r.profit : (r.profit_total || 0)} DZD</td><td>${r.avg_sales_week != null ? r.avg_sales_week : "—"}</td><td>${esc(r.recommended_pack || "—")}</td><td class="small">${esc(r.next_action || "")}</td></tr>`).join("") + `</tbody></table></div>`;
}
async function salesLeadAdd() {
  const d = await api("/api/sales/leads", { method: "POST", body: JSON.stringify({ name: $("#lead-name").value.trim(), phone: $("#lead-phone").value.trim(), source: $("#lead-source").value, status: "new" }) });
  toast(d.ok ? "Lead ajouté" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) salesLeads();
}
async function salesLeads() {
  const el = $("#sales-leads"); if (!el) return;
  const d = await api("/api/sales/leads");
  const rows = (d.leads) || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Nom</th><th>Source</th><th>Statut</th><th>Tél.</th><th>Valeur</th></tr></thead><tbody>` + rows.map(x => `<tr><td>${x.id}</td><td>${esc(x.name)}</td><td>${esc(x.source)}</td><td>${statusBadge(x.status)}</td><td>${esc(x.phone || "")}</td><td>${x.value || 0} DZD</td></tr>`).join("") + `</tbody></table>` : empty("Aucun lead");
}
async function salesCampaignGenerate() {
  toast("Génération du brouillon…", "warn");
  const d = await api("/api/sales/campaigns", { method: "POST", body: JSON.stringify({ brief: $("#mk-brief").value.trim(), audience: $("#mk-audience").value.trim(), channel: $("#mk-channel").value, language: $("#mk-lang").value, budget: +$("#mk-budget").value, duration_days: +$("#mk-duration").value, mode: "prepare" }) });
  toast(d.ok ? ("Brouillon créé (" + (d.source || "template") + ")") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) salesCampaigns();
}
async function salesCampaigns() {
  const el = $("#sales-campaigns"); if (!el) return;
  const d = await api("/api/sales/campaigns");
  const rows = (d.campaigns) || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Titre</th><th>Canal</th><th>Source</th><th>Statut</th><th>Contenu FR</th><th></th></tr></thead><tbody>` + rows.map(x => `<tr><td>${x.id}</td><td><b>${esc(x.title)}</b></td><td>${esc(x.channel)}</td><td>${esc(x.source)}</td><td>${statusBadge(x.status)}</td><td class="small">${esc((x.content_fr || "").slice(0, 140))}</td><td class="nowrap"><button class="btn sm primary" onclick="salesCampaignStatus(${x.id},'approved')">Approuver</button> <button class="btn sm danger" onclick="salesCampaignStatus(${x.id},'rejected')">Rejeter</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucune campagne");
}
async function salesCampaignStatus(id, status) {
  const d = await api("/api/sales/campaign/status", { method: "POST", body: JSON.stringify({ id, status }) });
  toast(d.ok ? ("Campagne " + status) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) salesCampaigns();
}
async function salesForecastRun() {
  const d = await api("/api/sales/forecast", { method: "POST", body: JSON.stringify({ target_profit: +$("#fc-target").value, monthly_expenses: +$("#fc-exp").value, marketing_budget: +$("#fc-budget").value, capacity: +$("#fc-cap").value }) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  $("#sales-forecast").innerHTML = salesForecastHtml(d);
}
function salesForecastHtml(f) {
  if (!f || !f.required_revenue) return "";
  return `<div class="kpis">` + kpi("Revenu requis", f.required_revenue + " DZD") + kpi("Abonnements reseller", f.required_reseller_subscriptions) + kpi("Abonnements directs", f.required_direct_subscriptions) + kpi("Resellers requis", f.required_resellers) + kpi("Crédit wallet requis", f.required_wallet_credit + " DZD") + kpi("Packs Business", (f.recommended_packs && f.recommended_packs.Business) || 0) + kpi("Capacité", f.capacity_ok ? "OK" : "INSUFFISANTE", f.capacity_warning || "", !f.capacity_ok) + `</div>` +
    `<p class="hint">Meilleur cas : ${f.best_case.subscriptions} abonnements / ${f.best_case.revenue} DZD · Pire cas : ${f.worst_case.subscriptions} / ${f.worst_case.revenue} DZD (sensibilité ±20 %).</p>` +
    `<div class="small mono">${(f.formulas || []).map(esc).join("<br>")}</div>`;
}
async function salesCompetitorAdd() {
  let prices = {}; try { prices = JSON.parse($("#cp-prices").value || "{}"); } catch (e) { prices = {}; }
  const d = await api("/api/sales/competitors", { method: "POST", body: JSON.stringify({ name: $("#cp-name").value.trim(), source_url: $("#cp-src").value.trim(), prices, notes: "" }) });
  toast(d.ok ? "Observation ajoutée" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) salesCompetitors();
}
async function salesCompetitors() {
  const el = $("#sales-comp"); if (!el) return;
  const d = await api("/api/sales/competitors");
  const rows = (d.competitors) || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>Concurrent</th><th>Source</th><th>Observé</th><th>Vérifié</th><th>Prix</th></tr></thead><tbody>` + rows.map(x => `<tr><td>${esc(x.name)}</td><td class="small"><a href="${esc(x.source_url)}" target="_blank" rel="noopener">${esc((x.source_url || "").slice(0, 50))}</a></td><td class="small muted">${fmt(x.observed_at)}</td><td>${+x.verified ? badge("Vérifié","ok") : badge("Déclaratif","warn")}</td><td class="mono small">${esc(x.prices_json || "{}")}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune observation");
}
async function salesSettingsSave() {
  const d = await api("/api/sales/settings", { method: "POST", body: JSON.stringify({ sm_target_profit: $("#st-target").value, sm_monthly_expenses: $("#st-exp").value, sm_capacity: $("#st-cap").value, sm_marketing_budget: $("#st-budget").value, sm_autonomy: $("#st-auto").value, sm_language: $("#st-lang").value }) });
  toast(d.ok ? "Réglages enregistrés" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
}
async function salesSimCards() {
  const el = $("#sales-sim-cards"); if (!el) return;
  const d = await api("/api/wallet/admin/pricing");
  const packs = (d.packs || []); const sel = $("#sales-sim-pack");
  if (sel) sel.innerHTML = packs.map(p => `<option value="${p.id}">${esc(p.name)} — ${p.credit} DZD</option>`).join("");
  el.innerHTML = `<div class="wallet-pack-grid">` + packs.map(p => `<div class="wallet-pack"><b>${esc(p.name)}</b><div class="big">${p.credit} DZD</div><div class="small muted">Prix ${p.price} DZD</div><button class="btn sm" onclick="document.getElementById('sales-sim-pack').value=${p.id};document.getElementById('sales-sim-user').focus()">Simuler ce pack</button></div>`).join("") + `</div>`;
}
async function salesSimRun() {
  const el = $("#sales-sim-result"); if (!el) return; el.innerHTML = skel(1);
  const uid = +($("#sales-sim-user").value || 0), pack = +($("#sales-sim-pack").value || 0);
  const d = await api("/api/wallet/simulate", { method: "POST", body: JSON.stringify({ user_id: uid, pack_id: pack, items: [{ plan: "standard", days: 30, qty: 1 }] }) });
  if (!d.ok) { el.innerHTML = empty(d.error || "Simulation impossible"); return; }
  el.innerHTML = `<div class="kpis">` + kpi("Coût 1 Standard 30j", (d.matrix && d.matrix[0] && d.matrix[0].wholesale) || 0) + kpi("Max Standard 30j", (d.matrix && d.matrix[0] && d.matrix[0].max_qty) || 0) + kpi("Profit potentiel", (d.matrix && d.matrix[0] && d.matrix[0].potential_profit) || 0, null, true) + `</div><div class="table-wrap"><table><thead><tr><th>Plan</th><th>Durée</th><th>Max</th><th>Gros</th><th>Public</th><th>Profit potentiel</th><th>Reste</th></tr></thead><tbody>` + (d.matrix || []).map(x => `<tr><td>${esc(x.plan)}</td><td>${x.days} j</td><td>${x.max_qty}</td><td>${x.wholesale}</td><td>${x.retail}</td><td><b>${x.potential_profit}</b></td><td>${x.remaining_credit}</td></tr>`).join("") + `</tbody></table></div>`;
}

/* ---------- Content Discovery Center ---------- */
let DISC = { state: null, kind: "movie", rows: [], reviews: [] };
function discKindLabel(k) { return k === "movie" ? "Films" : k === "series" ? "Séries" : "Chaînes TV"; }
function discStateBadge(s) {
  const v = String(s || "staged").toLowerCase();
  const cls = v === "applied" || v === "linked" || v === "ok" || v === "done" ? "ok" : (v === "rejected" || v === "error" ? "bad" : (v === "ready" ? "warn" : ""));
  return badge(v.toUpperCase(), cls);
}
async function loadDiscovery() {
  const ov = $("#disc-overview"); if (ov) ov.innerHTML = skel();
  const [st, pl, ag, au] = await Promise.all([
    api("/api/discovery/state"), api("/api/discovery/playlists"),
    api("/api/discovery/agent"), api("/api/discovery/audit?limit=120")
  ]);
  DISC.state = st.ok ? st : null;
  discRenderOverview(st);
  discRenderPlaylists(pl);
  discRenderAgent(ag);
  discRenderAudit(au);
  await discLoadKind(DISC.kind || "movie");
  await discLoadReview();
  if ($("#studio-admin")) studioLoad("studio-admin", "/api/discovery/studio");
}
function discRenderOverview(st) {
  const el = $("#disc-overview"); if (!el) return;
  if (!st || !st.ok) { el.innerHTML = empty((st && st.error) || "État indisponible"); return; }
  const t = st.totals || {}, by = st.by_kind || {}, s = st.scheduler || {};
  el.innerHTML = `<div class="kpis">` +
    kpi("Chaînes en base", t.channels, "existantes, non modifiées") +
    kpi("Films", t.movies, "catalogue actuel") +
    kpi("Séries", t.series, "catalogue actuel") +
    kpi("Catégories", t.categories, "préservées") +
    kpi("En attente de revue", t.review_pending, "catégories inconnues", t.review_pending > 0) +
    kpi("Fiches découvertes", t.items_staged, `${by.movie || 0} films · ${by.series || 0} séries · ${by.channel || 0} chaînes`) +
    kpi("Sources", t.sources, `${t.runs || 0} exécution(s)`) +
    kpi("Playlists versionnées", t.playlists, "rollback disponible") + `</div>` +
    `<div class="grid cols-2" style="margin-top:12px"><div class="card cc-glass"><h3>Planificateur</h3>` +
    `<p class="hint">${s.enabled ? (s.paused ? "Activé mais en pause" : "Actif") : "Désactivé"} · intervalle ${Math.round((s.interval_s || 0) / 60)} min · concurrence ${s.concurrency || 0}</p>` +
    `<p class="small muted">Dernier run : ${s.last_run ? fmt(s.last_run) : "—"} · statut ${esc(s.last_status || "idle")} · verrou ${s.lock_until > Math.floor(Date.now() / 1000) ? "actif" : "libre"}</p>` +
    `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" onclick="discScan(false)">▶ Lancer une découverte</button><button class="btn" onclick="discAgent('pause')">⏸ Pause</button><button class="btn" onclick="discAgent('resume')">▶ Reprendre</button><button class="btn" onclick="discSelftest()">✓ Tests de validation</button></div></div>` +
    `<div class="card cc-glass"><h3>Dernières exécutions</h3><div class="table-wrap">` +
    ((st.recent_runs || []).length ? `<table><thead><tr><th>#</th><th>Clé</th><th>Statut</th><th>Début</th><th>Compteurs</th></tr></thead><tbody>` +
      st.recent_runs.map(r => `<tr><td>${r.id}</td><td class="mono">${esc(r.run_key)}</td><td>${discStateBadge(r.status)}</td><td class="small muted">${fmt(r.started)}</td><td class="small mono">${esc(r.counts || "{}")}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune exécution")) +
    `</div></div></div>`;
}
async function discLoadKind(kind) {
  DISC.kind = kind || "movie";
  $$(".disc-kind").forEach(b => b.classList.toggle("on", b.dataset.kind === DISC.kind));
  const el = $("#disc-items"); if (!el) return;
  el.innerHTML = skel();
  const q = ($("#disc-q") && $("#disc-q").value.trim()) || "";
  const d = await api(`/api/discovery/${DISC.kind === "movie" ? "movies" : DISC.kind === "series" ? "series" : "channels"}?limit=80&q=${encodeURIComponent(q)}`);
  if (!d.ok) { el.innerHTML = empty(d.error || "Erreur"); return; }
  DISC.rows = d.rows || [];
  if (!DISC.rows.length) { el.innerHTML = empty("Aucune fiche découverte pour " + discKindLabel(DISC.kind)); return; }
  el.innerHTML = `<table><thead><tr><th>ID</th><th>Titre</th><th>Année</th><th>Catégorie</th><th>Statut</th><th>Source</th><th></th></tr></thead><tbody>` +
    DISC.rows.map(r => `<tr><td>${r.id}</td><td><b>${esc(r.title)}</b><div class="small muted mono">${esc((r.metadata && (r.metadata.url || r.metadata.external_id)) || "")}</div></td><td>${r.year || "—"}</td><td>${esc(r.category || "—")}</td><td>${discStateBadge(r.status)}</td><td class="small muted">#${r.source_id || 0}</td><td class="row" style="gap:4px"><button class="btn sm" onclick="discApplyItem(${r.id})">Valider</button><button class="btn sm" onclick="discRejectItem(${r.id})">Rejeter</button></td></tr>`).join("") + `</tbody></table>`;
}
async function discLoadReview() {
  const el = $("#disc-review"); if (!el) return;
  el.innerHTML = skel();
  const d = await api("/api/discovery/review?status=pending");
  if (!d.ok) { el.innerHTML = empty(d.error || "Erreur"); return; }
  DISC.reviews = d.rows || [];
  if (!DISC.reviews.length) { el.innerHTML = empty("Aucune revue en attente"); return; }
  el.innerHTML = `<table><thead><tr><th>ID</th><th>Nom</th><th>Raison</th><th>Catégorie source</th><th></th></tr></thead><tbody>` +
    DISC.reviews.map(r => `<tr><td>${r.id}</td><td><b>${esc(r.raw_name)}</b><div class="small muted">${esc(r.kind)} · #${r.item_id}</div></td><td>${esc(r.reason)}</td><td>${esc((r.payload && r.payload.category) || "—")}</td><td class="row" style="gap:4px"><button class="btn sm primary" onclick="discReviewAct(${r.id},'approve')">Approuver</button><button class="btn sm" onclick="discReviewAct(${r.id},'reject')">Rejeter</button></td></tr>`).join("") + `</tbody></table>`;
}
async function discApplyItem(id) {
  const row = DISC.rows.find(r => +r.id === +id);
  const cat = prompt("Catégorie existante cible (aucune création implicite) :", (row && (row.category || (row.metadata && row.metadata.category))) || "");
  if (!cat) return;
  const d = await api("/api/discovery/item", { method: "POST", body: JSON.stringify({ id, action: "apply", category: cat }) });
  toast(d.ok ? "Fiche appliquée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) loadDiscovery();
}
async function discRejectItem(id) {
  const d = await api("/api/discovery/item", { method: "POST", body: JSON.stringify({ id, action: "reject" }) });
  toast(d.ok ? "Fiche rejetée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) discLoadKind(DISC.kind);
}
async function discReviewAct(id, action) {
  let category = "";
  if (action === "approve") {
    const r = DISC.reviews.find(x => +x.id === +id);
    category = prompt("Catégorie existante cible :", (r && r.payload && r.payload.category) || "") || "";
    if (!category) return;
  }
  const d = await api("/api/discovery/review", { method: "POST", body: JSON.stringify({ id, action, category }) });
  toast(d.ok ? "Revue traitée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) { discLoadReview(); discLoadKind(DISC.kind); discRefreshState(); }
}
async function discRefreshState() {
  const st = await api("/api/discovery/state");
  DISC.state = st.ok ? st : null;
  discRenderOverview(st);
}
async function discScan(auto) {
  toast("Découverte en cours…", "warn");
  const d = await api("/api/discovery/scan", { method: "POST", body: JSON.stringify({ budget: 3, max_items: 40, auto: !!auto }) });
  toast(d.ok ? (d.duplicate ? "Cycle déjà exécuté (idempotent)" : `Terminé : ${JSON.stringify(d.counts || {})}`) : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) { discRefreshState(); discLoadKind(DISC.kind); discLoadReview(); discRenderAgent(await api("/api/discovery/agent")); }
}
async function discSourceSave() {  const name = $("#disc-s-name").value.trim(), url = $("#disc-s-url").value.trim(), kind = $("#disc-s-kind").value;
  if (!url) return toast("URL requise", "bad");
  const d = await api("/api/discovery/source", { method: "POST", body: JSON.stringify({ name, url, kind, enabled: true, action: "save" }) });
  toast(d.ok ? "Source enregistrée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) { $("#disc-s-name").value = ""; $("#disc-s-url").value = ""; loadDiscovery(); }
}
async function discMoovieland() {
  if (!confirm("Confirmez-vous détenir les droits de diffusion des contenus importés depuis MovieLand ?\nSans cette autorisation, l'import est refusé. Les éléments restent en file de revue, jamais publiés automatiquement.")) return;
  const s = await api("/api/discovery/source", { method: "POST", body: JSON.stringify({ name: "MovieLand", url: "https://www.moovieland.cc", kind: "moovieland", enabled: true, action: "save" }) });
  if (!s.ok) return toast(s.error || "Source refusée", "bad");
  const f = await api("/api/discovery/source", { method: "POST", body: JSON.stringify({ id: s.id, action: "fetch", rights_confirmed: true, max_items: 60, secure: true }) });
  toast(f.ok ? ("MovieLand : " + (f.reviews || 0) + " éléments en revue, " + (f.existing || 0) + " déjà connus") : (f.error || f.message || "Import refusé"), f.ok ? "ok" : "bad");
  if (f.ok) { loadDiscovery(); }
}
async function discSourceFetch(id) {  const d = await api("/api/discovery/source", { method: "POST", body: JSON.stringify({ id, action: "fetch", max_items: 60, auto: false }) });
  toast(d.ok ? ("Source lue · " + JSON.stringify(d.import || {})) : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) { discRefreshState(); discLoadKind(DISC.kind); discLoadReview(); }
}
async function discSourceDelete(id) {
  const d = await api("/api/discovery/source", { method: "POST", body: JSON.stringify({ id, action: "delete" }) });
  toast(d.ok ? "Source supprimée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) loadDiscovery();
}
function discRenderAgent(ag) {
  const el = $("#disc-agent"); if (!el) return;
  const s = (ag && ag.scheduler) || {};
  const lock = (ag && ag.lock) || {};
  el.innerHTML = `<div class="grid cols-2"><div class="card cc-glass"><h3>Agent de découverte</h3>
    <div class="grid cols-2" style="gap:10px">
      <div><label class="f">Intervalle (secondes)</label><input id="disc-a-interval" type="number" min="300" value="${s.interval_s || 21600}"></div>
      <div><label class="f">Concurrence (1–10)</label><input id="disc-a-concurrency" type="number" min="1" max="10" value="${s.concurrency || 3}"></div>
      <div><label class="f">Tentatives max</label><input id="disc-a-retries" type="number" min="1" max="8" value="${s.max_retries || 3}"></div>
      <div><label class="f">État</label><input value="${s.enabled ? (s.paused ? "en pause" : "actif") : "désactivé"}" disabled></div>
    </div>
    <p class="small muted">Verrou : ${lock.active ? "actif jusqu'à " + fmt(lock.until) : "libre"} · dernier statut ${esc(s.last_status || "idle")}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" onclick="discAgentSave()">Enregistrer</button><button class="btn" onclick="discAgent('pause')">Pause</button><button class="btn" onclick="discAgent('resume')">Reprendre</button><button class="btn" onclick="discScan(false)">Run manuel</button><button class="btn" onclick="discScan(true)">Run + auto-approbation</button></div>
  </div><div class="card cc-glass"><h3>Sources de découverte</h3>
    <div class="row"><input id="disc-s-name" placeholder="Nom"><input id="disc-s-url" placeholder="https://…/playlist.m3u"><select id="disc-s-kind"><option value="m3u">M3U</option><option value="json">JSON</option><option value="moovieland">MovieLand (droits requis)</option></select><button class="btn primary" onclick="discSourceSave()">Ajouter</button><button class="btn" onclick="discMoovieland()" title="Import réservé aux sources autorisées">Importer MovieLand (droits requis)</button></div>
    <p class="small muted">Respectez robots.txt, les conditions d'utilisation, les limites de débit et n'ajoutez que des sources autorisées.</p>
    <div class="table-wrap" style="margin-top:8px">` +
    ((DISC.state && DISC.state.sources || []).length ? `<table><thead><tr><th>#</th><th>Nom</th><th>Type</th><th>Statut</th><th>Dernière lecture</th><th></th></tr></thead><tbody>` +
      DISC.state.sources.map(x => `<tr><td>${x.id}</td><td>${esc(x.name)}</td><td>${esc(x.kind)}</td><td>${discStateBadge(x.status)}</td><td class="small muted">${fmt(x.last_fetch)}</td><td class="row" style="gap:4px"><button class="btn sm" onclick="discSourceFetch(${x.id})">Lire</button><button class="btn sm" onclick="discSourceDelete(${x.id})">Suppr.</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucune source")) +
    `</div></div></div>`;
}
async function discAgentSave() {
  const body = { action: "config", interval_s: +$("#disc-a-interval").value, concurrency: +$("#disc-a-concurrency").value, max_retries: +$("#disc-a-retries").value };
  const d = await api("/api/discovery/agent", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Planificateur enregistré" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) discRenderAgent(await api("/api/discovery/agent"));
}
async function discAgent(action) {
  const d = await api("/api/discovery/agent", { method: "POST", body: JSON.stringify({ action }) });
  toast(d.ok ? ("Planificateur : " + action) : (d.error || "Échec"), d.ok ? "ok" : "bad");
  discRenderAgent(await api("/api/discovery/agent"));
  if (action === "run") { discRefreshState(); discLoadKind(DISC.kind); discLoadReview(); }
}
function discRenderPlaylists(d) {
  const el = $("#disc-playlists"); if (!el) return;
  if (!d || !d.ok) { el.innerHTML = empty((d && d.error) || "Erreur"); return; }
  const pls = d.playlists || [];
  el.innerHTML = (pls.length ? pls.map(p => `<div class="card cc-glass"><div class="card-head"><div><h3>${esc(p.name)}</h3><p class="hint">Version active v${p.active_version} · ${esc(p.format)}</p></div><div class="row" style="gap:6px"><button class="btn sm" onclick="discPlaylistValidate(${p.id})">Valider</button><button class="btn sm" onclick="discPlaylistBuild()">Régénérer</button></div></div>` +
    `<div class="table-wrap"><table><thead><tr><th>Version</th><th>Entrées</th><th>Taille</th><th>Note</th><th>Créée</th><th></th></tr></thead><tbody>` +
    (p.versions || []).map(v => `<tr><td>v${v.version}${+v.version === +p.active_version ? " (active)" : ""}</td><td>${v.entries}</td><td>${v.size}</td><td class="small">${esc(v.note)}</td><td class="small muted">${fmt(v.created_at)}</td><td>${+v.version === +p.active_version ? "" : `<button class="btn sm" onclick="discPlaylistRollback(${p.id},${v.version})">Rollback</button>`}</td></tr>`).join("") +
    `</tbody></table></div></div>`).join("") : empty("Aucune playlist versionnée — générez-en une"));
}
async function discPlaylistBuild() {
  const name = prompt("Nom de la playlist :", "master");
  if (!name) return;
  const d = await api("/api/discovery/playlist", { method: "POST", body: JSON.stringify({ action: "build", name, save: true, limit: 20000, base_url: location.origin }) });
  toast(d.ok ? `Playlist v${d.version} enregistrée (${d.entries} entrées)` : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) discRenderPlaylists(await api("/api/discovery/playlists"));
}
async function discPlaylistRollback(id, version) {
  if (!confirm(`Restaurer la version v${version} ? L'historique est conservé.`)) return;
  const d = await api("/api/discovery/playlist", { method: "POST", body: JSON.stringify({ action: "rollback", playlist_id: id, version }) });
  toast(d.ok ? `Rollback effectué (v${d.version})` : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok) discRenderPlaylists(await api("/api/discovery/playlists"));
}
async function discPlaylistValidate(id) {
  const d = await api("/api/discovery/playlist", { method: "POST", body: JSON.stringify({ action: "validate", playlist_id: id }) });
  toast(d.ok ? `Playlist cohérente (${d.entries} entrées)` : ("Incohérences : " + (d.issues || []).slice(0, 6).join(" · ")), d.ok ? "ok" : "bad");
}
function discRenderAudit(au) {
  const el = $("#disc-audit"); if (!el) return;
  if (!au || !au.ok) { el.innerHTML = empty((au && au.error) || "Erreur"); return; }
  const rows = au.rows || [];
  el.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Date</th><th>Acteur</th><th>Action</th><th>Détail</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${r.id}</td><td class="small muted">${fmt(r.ts)}</td><td class="small">${esc(r.actor)}</td><td class="mono small">${esc(r.action)}</td><td class="small">${esc(r.detail)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun événement");
}
async function discSelftest() {
  const d = await api("/api/discovery/selftest", { method: "POST", body: "{}" });
  if (!d.ok && !d.tests) return toast(d.error || "Échec", "bad");
  const rows = d.tests || [];
  openModal("Tests — Content Discovery", `<p class="hint">${d.passed}/${d.total} tests passés sur le serveur de production.</p><div class="table-wrap"><table><thead><tr><th>Test</th><th>Résultat</th><th>Détail</th></tr></thead><tbody>` +
    rows.map(t => `<tr><td class="mono small">${esc(t.name)}</td><td>${t.pass ? badge("OK", "ok") : badge("ÉCHEC", "bad")}</td><td class="small">${esc(t.detail)}</td></tr>`).join("") + `</tbody></table></div>`, null, "Fermer", true);
  toast(`${d.passed}/${d.total} tests passés`, d.ok ? "ok" : "bad");
}

/* ---------- dashboard ---------- */
let DASH_SERIES = [], DASH_DAYS = 7;
function kpi(label, val, sub, accent) { return `<div class="kpi ${accent ? "accent" : ""}"><div class="k"><span>${esc(label)}</span></div><div class="v">${esc(val == null ? "—" : val)}</div><div class="s">${esc(sub || "")}</div></div>`; }
function setDashPeriod(days) {
  DASH_DAYS = days;
  $$("#dash-period .seg-btn").forEach(b => b.classList.toggle("on", Number(b.dataset.days) === days));
  renderDashChart();
}
function renderDashChart() {
  const box = $("#dash-chart"), foot = $("#dash-chart-foot");
  if (!box) return;
  const all = DASH_SERIES || [];
  if (!all.length) { box.innerHTML = `<div class="chart-empty">${esc(t('dash.emptyChart'))}</div>`; if (foot) foot.textContent = ""; return; }
  const rows = all.slice(-DASH_DAYS);
  const max = Math.max(1, ...rows.map(r => (r.logs || 0) + (r.tests || 0) + (r.security || 0)));
  const fmtDay = d => { const dt = new Date(d * 1000); return dt.toLocaleDateString(undefined, { day: "2-digit", month: "short" }); };
  box.innerHTML = rows.map((r, i) => {
    const total = (r.logs || 0) + (r.tests || 0) + (r.security || 0);
    const h = v => v ? Math.max(3, Math.round((v / max) * 100)) : 0;
    const lbl = rows.length > 7 ? (i % 2 === 0 ? fmtDay(r.day) : "") : fmtDay(r.day);
    return `<div class="chart-col" title="${fmtDay(r.day)} · admin ${r.logs || 0} · tests ${r.tests || 0} · sécurité ${r.security || 0}">
      <div class="chart-stack">
        ${r.tests ? `<div class="chart-bar tests" style="height:${h(r.tests)}%"></div>` : ""}
        ${r.logs ? `<div class="chart-bar logs" style="height:${h(r.logs)}%"></div>` : ""}
        ${r.security ? `<div class="chart-bar sec" style="height:${h(r.security)}%"></div>` : ""}
        ${total === 0 ? `<div class="chart-bar" style="height:2px;background:var(--line)"></div>` : ""}
      </div>
      <div class="chart-day">${esc(lbl)}</div>
    </div>`;
  }).join("");
  const sum = rows.reduce((a, r) => ({ logs: a.logs + (r.logs || 0), tests: a.tests + (r.tests || 0), security: a.security + (r.security || 0) }),
    { logs: 0, tests: 0, security: 0 });
  if (foot) foot.textContent = t('dash.foot', { d: rows.length, l: sum.logs, t: sum.tests, s: sum.security });
}
async function loadDashCinema() {
  const hero = $("#dash-hero"), row = $("#dash-new"), meta = $("#dash-new-meta");
  if (!hero && !row) return;
  let d;
  try { d = await api("/api/movies?limit=13"); } catch (e) { d = { ok: false }; }
  const movies = (d && d.ok && d.rows) ? d.rows : [];
  const yearOf = (n) => { const m = /\((\d{4})\)/.exec(n || ""); return m ? m[1] : ""; };
  const safeImg = (u) => String(u || "").replace(/['"\\\n\r<>]/g, "");
  const heroM = movies[0] || null;
  if (hero) {
    if (!heroM) { hero.innerHTML = empty("Aucun film à la une"); }
    else {
      const y = yearOf(heroM.name);
      hero.innerHTML = `
        <div class="tv-hero-bg" style="background-image:url('${safeImg(heroM.logo)}')"></div>
        <div class="tv-hero-scrim"></div>
        <div class="tv-hero-body">
          <span class="badge info">À LA UNE</span>
          <h2>${esc(heroM.name)}</h2>
          <div class="small muted">${esc(heroM.category || "")}${y ? " · " + y : ""}</div>
          <div class="row" style="margin-top:14px">
            <button class="btn primary" onclick="nav('movies')">▶ Voir les films</button>
            <button class="btn" onclick="nav('series')">Séries</button>
            <button class="btn" onclick="nav('channels')">Chaînes</button>
          </div>
        </div>`;
    }
  }
  if (row) {
    const list = movies.slice(1, 13);
    row.innerHTML = list.length ? list.map(m => {
      const y = yearOf(m.name);
      return `<button class="tv-poster" onclick="nav('movies')" title="${esc(m.name)}">
        <span class="tv-poster-img" style="background-image:url('${safeImg(m.logo)}')"></span>
        <span class="tv-poster-name">${esc(m.name)}</span>
        <span class="tv-poster-meta">${y}</span></button>`;
    }).join("") : empty("Aucun film");
    if (meta) meta.textContent = (d && d.total) ? (d.total + " films · du plus récent au plus ancien") : "";
  }
}
async function loadDash() {
  const box = $("#dash-kpis");
  loadDashCinema();
  box.innerHTML = `<div class="kpi"><div class="skel" style="width:60%"></div></div>`.repeat(8);
  let d;
  try { d = await api("/api/dashboard"); } catch (e) { d = { ok: false, error: "Service indisponible" }; }
  if (!d || !d.ok) {
    // Repli honnête sur les endpoints existants si /api/dashboard n'est pas déployé.
    const [s, n, srv] = await Promise.all([api("/api/stats"), api("/api/notifications"), api("/api/servers")]).catch(() => [{}, {}, {}]);
    if (!s || !s.ok) { box.innerHTML = empty((d && d.error) || (s && s.error) || "Erreur"); return; }
    d = { ok: true, stats: Object.assign({}, s.stats, { users_7d: null, security_24h: null }), alerts: n.alerts || [], series: [], recent: [], agents: [] };
  }
  const st = d.stats || {};
  const pct = (st.servers && st.servers_working != null) ? `${st.servers_working}/${st.servers}` : "—";
  box.innerHTML =
    kpi(t("dash.kpiUsers"), st.users, (st.devices != null ? t("dash.appareils", { n: st.devices }) : ""), true) +
    kpi(t("dash.kpiChannels"), st.channels_active, (st.channels != null ? t("dash.total", { n: st.channels }) : "")) +
    kpi(t("dash.kpiVod"), (st.movies != null ? t("dash.films", { n: st.movies }) : "—"), (st.series != null ? t("dash.seriesEps", { s: st.series, e: st.episodes || 0 }) : "")) +
    kpi(t("dash.kpiServers"), pct, (st.servers_offline != null ? t("dash.offline", { n: st.servers_offline }) : "")) +
    kpi(t("dash.kpiSubs"), st.activations_active, (st.activations_expiring != null ? t("dash.expiring", { n: st.activations_expiring }) : "")) +
    kpi(t("dash.kpiTests"), st.tests_24h, (st.sources != null ? t("dash.sources", { a: st.sources_enabled, b: st.sources }) : "")) +
    kpi(t("dash.kpiSec"), d.security_24h != null ? d.security_24h : "—", t("dash.events")) +
    kpi(t("dash.kpiAgents"), st.agents_enabled != null ? `${st.agents_enabled}/${st.agents || 0}` : "—", (st.approvals_pending != null ? t("dash.pending", { n: st.approvals_pending }) : ""));
  const alerts = d.alerts || [];
  const alertBox = $("#dash-alerts");
  if (alertBox) alertBox.innerHTML = alerts.length
    ? alerts.map(a => `<div class="alert-row ${esc(a.level || "")}"><span>${a.level === "bad" ? "⛔" : a.level === "warn" ? "⚠️" : "ℹ️"}</span><div><div class="t">${esc(a.title || a.kind || "")}</div><div class="d">${esc(a.detail || "")}</div></div></div>`).join("")
    : `<div class="alert-row"><span>✅</span><div><div class="t">${esc(t('dash.noAlerts'))}</div><div class="d">${esc(t('dash.nominal'))}</div></div></div>`;
  const srv = d.servers || [];
  const healthEl = $("#dash-health");
  if (healthEl) {
    if (srv.length) healthEl.innerHTML = srv.map(x => `<div class="dash-row"><span>${statusBadge(x.last_status)}</span><div><div class="t">${esc(x.name)}</div><div class="d">${esc(x.role || "")}</div></div><span class="meta">${x.latency_ms || 0} ms</span></div>`).join("");
    else {
      // /api/dashboard n'inclut pas la liste des serveurs : on la charge à part.
      api("/api/servers").then(r => {
        const list = (r && r.servers) || [];
        healthEl.innerHTML = list.length ? list.map(x => `<div class="dash-row"><span>${statusBadge(x.last_status)}</span><div><div class="t">${esc(x.name)}</div><div class="d">${esc(x.role || "")}</div></div><span class="meta">${x.latency_ms || 0} ms</span></div>`).join("") : empty(t("dash.noServer"));
      }).catch(() => { healthEl.innerHTML = empty(t("dash.serverUnavailable")); });
      healthEl.innerHTML = `<div class="skel" style="height:44px;border-radius:10px;margin-bottom:6px"></div>`.repeat(3);
    }
  }
  DASH_SERIES = d.series || [];
  renderDashChart();
  const recentEl = $("#dash-recent");
  if (recentEl) {
    const recent = d.recent || [];
    recentEl.innerHTML = recent.length ? `<div class="dash-list">` + recent.map(r => `<div class="dash-row"><div><div class="t">${esc(r.action || "action")}</div><div class="d">${esc((r.email || "système") + (r.detail ? " · " + r.detail : ""))}</div></div><span class="meta">${ago(r.ts)}</span></div>`).join("") + `</div>` : empty(t("dash.noActions"));
  }
  const agentsEl = $("#dash-agents");
  if (agentsEl) {
    const agents = d.agents || [];
    const rows = [];
    if (agents.length) rows.push(...agents.map(a => `<div class="dash-row"><span>${statusBadge(a.enabled ? (a.last_status || "ACTIF") : "INACTIF")}</span><div><div class="t">${esc(a.name || ("Agent #" + a.id))}</div><div class="d">${esc(a.mode || "manual")}${a.last_run ? " · " + ago(a.last_run) : ""}</div></div></div>`));
    else rows.push(`<div class="dash-row"><div><div class="t">${esc(t('dash.noAgents'))}</div><div class="d">${esc(t('dash.noAgentsHint'))}</div></div></div>`);
    if (st.approvals_pending) rows.push(`<div class="dash-row"><div><div class="t">${esc(t('dash.pendingAlert', { n: st.approvals_pending }))}</div><div class="d">${esc(t('dash.actionRequired'))}</div></div><span class="meta"><button class="btn sm" onclick="nav('agents')">${esc(t('dash.view'))}</button></span></div>`);
    agentsEl.innerHTML = `<div class="dash-list">` + rows.join("") + `</div>`;
  }
}

/* ---------- users ---------- */
let USERS = [];
const ROLE_NAMES = { owner: "Owner", admin: "Admin", reseller: "Reseller", user: "Utilisateur", suspended: "Suspendu" };
function renderUsers() {
  const el = $("#users"); if (!el) return;
  const q = ($("#u-q") ? $("#u-q").value : "").trim().toLowerCase();
  const f = $("#u-filter") ? $("#u-filter").value : "";
  const rows = USERS.filter(u => (!q || ((u.email || "") + " " + (u.name || "")).toLowerCase().includes(q)) && (!f || u.role === f));
  const cnt = $("#u-count"); if (cnt) cnt.textContent = rows.length + " / " + USERS.length + " compte(s)";
  if (!rows.length) { el.innerHTML = empty("Aucun utilisateur"); return; }
  el.innerHTML = `<table><thead><tr><th>ID</th><th>Email</th><th>Nom</th><th>Rôle</th><th>Créé</th><th></th></tr></thead><tbody>` +
    rows.map(u => `<tr><td>${u.id}</td><td>${esc(u.email)}</td><td>${esc(u.name || "—")}</td><td>${badge(ROLE_NAMES[u.role] || u.role, u.role === "suspended" ? "bad" : (u.role === "admin" || u.role === "owner" ? "info" : ""))}</td><td class="small muted">${fmt(u.created_at)}</td><td class="r nowrap">` +
      (u.role !== "owner" ? (u.role === "suspended"
        ? `<button class="btn sm" onclick="suspendUser(${u.id}, false, 'user')">Réactiver</button> `
        : `<button class="btn sm" onclick="suspendUser(${u.id}, true)">Suspendre</button> `) : "") +
      `<button class="btn sm danger" onclick="delUser(${u.id})">Suppr.</button></td></tr>`).join("") + `</tbody></table>`;
}
async function loadUsers() {
  const el = $("#users"); if (!el) return;
  el.innerHTML = skel();
  const d = await api("/api/users");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  USERS = d.users || [];
  renderUsers();
}
function suspendUser(id, suspend, restore) {
  const label = suspend ? "Suspendre ce compte et révoquer ses sessions ?" : "Réactiver ce compte ?";
  confirmBox(label, async () => {
    const d = await api("/api/security/suspend", { method: "POST", body: JSON.stringify({ user_id: id, suspend, restore_role: restore || "user" }) });
    closeModal(); toast(d.ok ? (suspend ? "Compte suspendu" : "Compte réactivé") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadUsers();
  }, suspend);
}
async function addUser() {
  const email = $("#u-email").value.trim(), password = $("#u-pass").value, role = $("#u-role").value;
  const d = await api("/api/users", { method: "POST", body: JSON.stringify({ email, password, role }) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  $("#u-email").value = ""; $("#u-pass").value = ""; toast("Utilisateur créé", "ok"); loadUsers();
}
function delUser(id) { confirmBox("Supprimer cet utilisateur ?", async () => { const d = await api("/api/users/" + id, { method: "DELETE" }); toast(d.ok ? "Supprimé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadUsers(); }); }

/* ---------- devices ---------- */
async function loadDevices() {
  const el = $("#devices"); el.innerHTML = skel();
  const d = await api("/api/devices");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  if (!d.devices.length) { el.innerHTML = empty("Aucun appareil"); return; }
  el.innerHTML = `<table><thead><tr><th>Code / client</th><th>Appareil</th><th>Plateforme</th><th>Version</th><th>IP</th><th>Dernière activité</th></tr></thead><tbody>` +
    d.devices.map(x => `<tr><td class="mono">${esc(x.user_id)}${x.code_note ? `<br><small class="muted">${esc(String(x.code_note).slice(0, 40))}</small>` : ""}</td><td class="small" title="${esc(x.device_id || "")}">${esc((x.device_id || x.name || "—").slice(0, 24))}</td><td>${esc(x.platform || "—")}</td><td>${esc(x.app_version || "—")}</td><td class="small muted">${esc(x.ip || "—")}</td><td class="small muted">${fmt(x.last_seen)} <span class="muted">(${ago(x.last_seen)})</span></td></tr>`).join("") + `</tbody></table>`;
}

/* ---------- channels ---------- */
let chCatsLoaded = false;
let chCatList = [];
/** Libellé de catégorie sans emoji / logo de tête (même règle que l'app). */
function catLabel(name) {
  let s = String(name == null ? "" : name).replace(/[\u200B-\u200F\uFEFF\uFE0E\uFE0F]/g, "");
  s = s.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0E\uFE0F]+$/u, "");
  s = s.replace(/\s+/g, " ").trim();
  return s || String(name == null ? "" : name).trim();
}
async function loadChannelCats() {
  const set = new Set();
  try {
    const d = await api("/api/categories");
    if (d.ok) {
      (d.master || []).forEach(x => { if (x && x.name) set.add(x.name); });
      (d.categories || []).forEach(x => { if (x.category) set.add(catLabel(x.category)); });
    }
  } catch (e) {}
  chCatList = [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
  chCatsLoaded = true;
}
function chCatOptions(selected) {
  const cur = selected || "";
  let html = chCatList.map(x => `<option value="${esc(x)}"${x === cur ? " selected" : ""}>${esc(x)}</option>`).join("");
  if (cur && !chCatList.includes(cur)) html = `<option value="${esc(cur)}" selected>${esc(cur)}</option>` + html;
  return html + `<option value="__new__">＋ Nouvelle catégorie…</option>`;
}
function fillChannelCatSelect(selected) {
  const sel = $("#m-cat"); if (!sel) return;
  sel.innerHTML = chCatOptions(selected);
  if (selected) sel.value = selected;
}
async function chAddCategory() {
  const name = prompt("Nouvelle catégorie :", "");
  if (!name || !name.trim()) return null;
  const d = await api("/api/categories", { method: "POST", body: JSON.stringify({ name: name.trim() }) });
  if (!d.ok) { toast(d.error || "Erreur", "bad"); return null; }
  const nm = (d.category && d.category.name) || name.trim();
  chCatList = [...new Set(chCatList.concat([nm]))].sort((a, b) => a.localeCompare(b));
  fillChannelCatSelect(nm);
  toast("Catégorie ajoutée", "ok");
  return nm;
}
async function loadChannels() {
  if (!chCatsLoaded) await loadChannelCats();
  const sel = $("#ch-cat"); if (sel) sel.innerHTML = `<option value="">Toutes catégories</option>` + chCatList.map(x => `<option>${esc(x)}</option>`).join("");
  chFetch();
}
function chSearch() { state.ch.q = $("#ch-q").value.trim(); state.ch.cat = $("#ch-cat").value; state.ch.page = 1; chFetch(); }
async function chFetch() {
  const el = $("#channels"); el.innerHTML = skel();
  const p = new URLSearchParams({ q: state.ch.q, category: state.ch.cat });
  const d = await api("/api/channels?" + p);
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  state.ch.rows = d.channels || [];
  renderChannels();
}
function renderChannels() {
  const rows = state.ch.rows, total = rows.length, pages = Math.max(1, Math.ceil(total / PER));
  state.ch.page = Math.min(state.ch.page, pages);
  const slice = rows.slice((state.ch.page - 1) * PER, state.ch.page * PER);
  state.ch.byId = {}; rows.forEach(c => state.ch.byId[c.id] = c);
  const el = $("#channels");
  el.innerHTML = slice.length ? `<table><thead><tr><th>ID</th><th>Nom</th><th>Catégorie</th><th>Statut</th><th>Flux</th><th></th></tr></thead><tbody>` +
    slice.map(c => `<tr><td>${c.id}</td><td><strong>${esc(c.name)}</strong></td><td>${esc(c.category)}</td><td>${c.active ? badge("active", "ok") : badge("inactive", "bad")}</td><td class="tr" title="${esc(c.url)}">${esc((c.url || "").slice(0, 60))}</td><td class="r nowrap"><button class="btn sm" onclick="editChannelById(${c.id})">Éditer</button> <button class="btn sm" onclick="secureChannel(${c.id})" title="Chiffrer l'URL du flux au repos">🔒</button> <button class="btn sm danger" onclick="delChannel(${c.id})">✕</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucune chaîne");
  $("#ch-pager").innerHTML = `<span>${total} chaîne(s) · page ${state.ch.page}/${pages}</span><button class="btn sm" ${state.ch.page <= 1 ? "disabled" : ""} onclick="chPage(-1)">‹</button><button class="btn sm" ${state.ch.page >= pages ? "disabled" : ""} onclick="chPage(1)">›</button>`;
}
function chPage(d) { state.ch.page += d; renderChannels(); }
async function secureChannel(id, restore) {
  const d = await api("/api/channels/secure", { method: "POST", body: JSON.stringify({ channel_id: id, restore: !!restore }) });
  toast(d.ok ? (d.restored ? "URL restaurée" : ("URL chiffrée : " + (d.masked || ""))) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) chFetch();
}
function channelForm(c = {}) {
  return `<label class="f">Nom</label><input id="m-name" value="${esc(c.name || "")}">
    <label class="f">URL du flux</label><input id="m-url" value="${esc(c.url || "")}" placeholder="https://…/index.m3u8">
    <div class="row" style="gap:10px">
      <div style="flex:1"><label class="f">Catégorie</label>
        <div class="row" style="gap:6px;align-items:center">
          <select id="m-cat" style="flex:1" onchange="if(this.value==='__new__'){chAddCategory();}">${chCatOptions(c.category || "")}</select>
          <button class="btn sm" type="button" onclick="chAddCategory()" title="Ajouter une catégorie">＋</button>
        </div>
      </div>
      <div style="flex:1"><label class="f">Logo (URL)</label><input id="m-logo" value="${esc(c.logo || "")}"></div>
    </div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="m-active" ${c.active === 0 ? "" : "checked"}> Chaîne active</label>`;
}
function openChannelModal() {
  openModal("Nouvelle chaîne", channelForm(), async () => {
    const body = { name: $("#m-name").value.trim(), url: $("#m-url").value.trim(), category: (($("#m-cat").value === "__new__") ? "" : $("#m-cat").value.trim()), logo: $("#m-logo").value.trim(), active: $("#m-active").checked };
    if (!body.name) return toast("Nom requis", "bad");
    const d = await api("/api/channels", { method: "POST", body: JSON.stringify(body) });
    if (!d.ok) return toast(d.error || "Erreur", "bad");
    toast("Chaîne créée", "ok"); closeModal(); chCatsLoaded = false; chFetch();
  }, "Créer");
}
function editChannel(c) {
  openModal("Éditer la chaîne", channelForm(c), async () => {
    const body = { id: c.id, name: $("#m-name").value.trim(), url: $("#m-url").value.trim(), category: (($("#m-cat").value === "__new__") ? "" : $("#m-cat").value.trim()), logo: $("#m-logo").value.trim(), active: $("#m-active").checked };
    const d = await api("/api/channels", { method: "PUT", body: JSON.stringify(body) });
    if (!d.ok) return toast(d.error || "Erreur", "bad");
    toast("Enregistré", "ok"); closeModal(); chFetch();
  }, "Enregistrer");
}
function editChannelById(id) { const c = state.ch.byId && state.ch.byId[id]; if (c) editChannel(c); }
function delChannel(id) { confirmBox("Supprimer cette chaîne ?", async () => { const d = await api("/api/channels?id=" + id, { method: "DELETE" }); toast(d.ok ? "Supprimée" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); chFetch(); }); }

/* ---------- gestion des catégories (ajouter / modifier) ---------- */
async function openCategoryManager() {
  openModal("Gérer les catégories", `<div id="catmgr"><div class="small muted">Chargement…</div></div>`, () => closeModal(), "Fermer");
  await catMgrReload();
}
async function catMgrReload() {
  const el = $("#catmgr"); if (!el) return;
  el.innerHTML = `<div class="small muted">Chargement…</div>`;
  const d = await api("/api/categories");
  if (!d.ok) { el.innerHTML = empty(d.error || "erreur"); return; }
  const rows = (d.master || []).slice();
  if (!rows.length) (d.master_categories || []).forEach(n => rows.push({ name: n, raw: n, n: 0 }));
  el.innerHTML = `
    <p class="small muted">${rows.length} catégorie(s) · triées A→Z · sans icône dans le nom. Modifier renomme aussi les chaînes et les playlists personnalisées qui l'utilisent.</p>
    <div class="row" style="margin:8px 0 12px">
      <input id="catmgr-new" placeholder="Nouvelle catégorie…" style="flex:1" onkeydown="if(event.key==='Enter')catMgrAdd()">
      <button class="btn primary" onclick="catMgrAdd()">＋ Ajouter</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Catégorie</th><th>Chaînes</th><th class="r">Action</th></tr></thead><tbody>
    ${rows.map(c => `<tr><td><strong>${esc(catLabel(c.name))}</strong></td><td>${c.n != null ? c.n : "—"}</td><td class="r"><button class="btn sm" onclick="catMgrRename(${esc(JSON.stringify(c.cat_id || ""))},${esc(JSON.stringify(c.raw || c.name || ""))})">Modifier</button></td></tr>`).join("")}
    </tbody></table></div>`;
}
async function catMgrAdd() {
  const inp = $("#catmgr-new"); const name = ((inp && inp.value) || "").trim();
  if (!name) return toast("Nom requis", "bad");
  const d = await api("/api/categories", { method: "POST", body: JSON.stringify({ name }) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  toast(d.existing ? "Catégorie déjà présente" : "Catégorie ajoutée", "ok");
  chCatsLoaded = false; await catMgrReload();
}
async function catMgrRename(catId, oldName) {
  const name = prompt("Nouveau nom de la catégorie :", catLabel(oldName));
  if (!name || !name.trim()) return;
  const d = await api("/api/categories", { method: "PUT", body: JSON.stringify({ cat_id: catId || "", old_name: oldName || "", name: name.trim(), scope: "channels" }) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  toast("Catégorie renommée" + (d.affected ? " · " + d.affected + " chaîne(s)" : ""), "ok");
  chCatsLoaded = false; await catMgrReload();
}

/* ---------- catégories / doublons ---------- */
async function openCategories() {
  openModal("Catégories & doublons", "<div id='catpane'>" + skel(3) + "</div>", () => closeModal(), "Fermer");
  const d = await api("/api/categories");
  const pane = $("#catpane");
  if (!pane) return;
  if (!d.ok) { pane.innerHTML = empty(d.error || "erreur"); return; }
  const dup = d.duplicates || [];
  state.cat.dup = dup;
  const head = `<p class="small muted">${d.total} chaînes · ${(d.categories || []).length} catégories · <strong>${dup.length}</strong> groupe(s) de doublons (même nom, casse/accents différents).</p>`;
  const body = dup.length ? dup.map((g, i) => {
    const canon = g.items[0], alts = g.items.slice(1);
    return `<div class="alert" style="margin:8px 0"><div style="flex:1">
        <div class="t">Garder : ${esc(canon.category)} <span class="badge ok">${canon.n}</span></div>
        <div class="small muted">Fusionner → ${alts.map(x => esc(x.category) + " (" + x.n + ")").join(", ")}</div>
      </div><button class="btn sm" onclick="mergeDupGroup(${i})">Fusionner</button></div>`;
  }).join("") : empty("Aucun doublon détecté 🎉");
  const allBtn = dup.length ? `<div style="margin-top:12px"><button class="btn primary" onclick="mergeAllDups()">Fusionner tous les doublons</button></div>` : "";
  pane.innerHTML = head + body + allBtn;
}
async function mergeDupGroup(i) {
  const g = (state.cat.dup || [])[i]; if (!g) return;
  const canon = g.items[0].category;
  await doMerge(g.items.slice(1).map(x => ({ from: x.category, to: canon })), false);
}
async function mergeAllDups() { await doMerge([], true); }
async function doMerge(mappings, applyDetected) {
  const d = await api("/api/categories/merge", { method: "POST", body: JSON.stringify({ scope: "channels", mappings, applyDetected: !!applyDetected }) });
  toast(d.ok ? ("Fusion OK · " + d.moved + " chaîne(s) déplacée(s)") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) { chCatsLoaded = false; openCategories(); }
}

/* ---------- movies ---------- */
function movieForm() {
  const yr = new Date().getFullYear();
  return `<label class="f">Titre</label><input id="mv-f-name" placeholder="Nom du film">
    <label class="f">Fichier video (optionnel — remplace l'URL)</label><input id="mv-f-file" type="file" accept=".mp4,.mkv,.webm,.mov,.m4v,.avi,.ts,video/*">
    <p class="hint" id="mv-f-progress"></p>
    <label class="f">ou URL du flux</label><input id="mv-f-url" placeholder="https://…/film.mp4">
    <div class="row" style="gap:10px">
      <div style="flex:1"><label class="f">Catégorie</label><input id="mv-f-cat" placeholder="ex. ACTION"></div>
      <div style="flex:1"><label class="f">Année</label><input id="mv-f-year" type="number" min="1900" max="2100" value="${yr}"></div>
    </div>
    <label class="f">Affiche (URL)</label><input id="mv-f-logo" placeholder="https://…/poster.jpg">
    <label class="f">Extension</label><input id="mv-f-ext" value="mp4" placeholder="mp4">`;
}
async function uploadMovieFile(file, meta, onProgress) {
  const init = await api("/api/movies/upload/init", { method: "POST", body: JSON.stringify({ name: file.name, size: file.size }) });
  if (!init.ok) throw new Error(init.error || "initialisation de l'envoi impossible");
  const id = init.upload_id;
  const chunk = Number(init.chunk_size) || 2 * 1024 * 1024;
  let sent = 0;
  for (let off = 0, i = 0; off < file.size; off += chunk, i++) {
    const buf = await file.slice(off, off + chunk).arrayBuffer();
    let res = null, lastErr = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await raw("/api/movies/upload/chunk", {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          "x-upload-id": id,
          "x-chunk-index": String(i)
        },
        body: buf
      });
      if (res && res.body && res.body.ok) break;
      lastErr = (res && res.body && res.body.error) || "morceau rejete";
      await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
    }
    if (!res || !res.body || !res.body.ok) throw new Error(lastErr || ("echec du morceau " + (i + 1)));
    sent += buf.byteLength;
    onProgress(Math.min(99, Math.round(sent * 100 / Math.max(1, file.size))));
  }
  const fin = await api("/api/movies/upload/finish", {
    method: "POST",
    body: JSON.stringify({ upload_id: id, name: meta.name, category: meta.category, year: meta.year, logo: meta.logo })
  });
  if (!fin.ok) throw new Error(fin.error || "assemblage du fichier impossible");
  onProgress(100);
  return fin;
}
function openMovieModal() {
  openModal("Nouveau film", movieForm(), async () => {
    const body = {
      name: $("#mv-f-name").value.trim(),
      url: $("#mv-f-url").value.trim(),
      category: $("#mv-f-cat").value.trim(),
      year: Number($("#mv-f-year").value || 0),
      logo: $("#mv-f-logo").value.trim(),
      ext: $("#mv-f-ext").value.trim() || "mp4"
    };
    const fi = $("#mv-f-file");
    const file = fi && fi.files && fi.files[0];
    if (file && !body.name) body.name = file.name.replace(/\.[^.]+$/, "");
    if (!body.name) return toast("Titre requis", "bad");
    if (file) {
      const btn = $("#modal-ok"), prog = $("#mv-f-progress");
      btn.disabled = true; const old = btn.textContent; btn.textContent = "Envoi…";
      if (prog) prog.textContent = "Preparation de l'envoi…";
      try {
        await uploadMovieFile(file, body, pct => { if (prog) prog.textContent = "Envoi " + pct + " %"; });
        toast("Film ajouté", "ok"); closeModal(); mvFetch();
      } catch (e) {
        if (prog) prog.textContent = "";
        toast("Echec upload : " + (e && e.message ? e.message : e), "bad");
      } finally {
        btn.disabled = false; btn.textContent = old;
      }
      return;
    }
    if (!body.url) return toast("URL du flux requise", "bad");
    const d = await api("/api/movies", { method: "POST", body: JSON.stringify(body) });
    if (!d.ok) return toast(d.error || "Erreur", "bad");
    toast("Film ajouté", "ok"); closeModal(); mvFetch();
  }, "Ajouter");
}
function mvSearch() { state.mv.q = $("#mv-q").value.trim(); state.mv.cat = $("#mv-cat").value.trim(); state.mv.page = 1; mvFetch(); }
async function loadMovies() { mvFetch(); }
async function mvFetch() {
  const el = $("#movies"); el.innerHTML = skel();
  const p = new URLSearchParams({ q: state.mv.q, category: state.mv.cat, page: state.mv.page, limit: PER });
  const d = await api("/api/movies?" + p);
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const rows = d.rows || [], pages = Math.max(1, Math.ceil((d.total || 0) / PER));
  el.innerHTML = rows.length ? `<table><thead><tr><th></th><th>ID</th><th>Titre</th><th>Catégorie</th><th>Flux</th></tr></thead><tbody>` +
    rows.map(m => `<tr><td>${poster(m.logo)}</td><td>${m.id}</td><td><strong>${esc(m.name)}</strong></td><td>${esc(m.category)}</td><td class="tr" title="${esc(m.url)}">${esc((m.url || "").slice(0, 60))}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun film");
  loadVodStats();
  $("#mv-pager").innerHTML = `<span>${d.total || 0} film(s) · page ${d.page}/${pages}</span><button class="btn sm" ${d.page <= 1 ? "disabled" : ""} onclick="mvPage(-1)">‹</button><button class="btn sm" ${d.page >= pages ? "disabled" : ""} onclick="mvPage(1)">›</button>`;
}
function mvPage(d) { state.mv.page += d; mvFetch(); }

/* ---------- series ---------- */
function seriesForm() {
  const yr = new Date().getFullYear();
  return `<label class="f">Titre</label><input id="sr-f-name" placeholder="Nom de la série">
    <div class="row" style="gap:10px">
      <div style="flex:1"><label class="f">Catégorie</label><input id="sr-f-cat" placeholder="ex. DRAMA"></div>
      <div style="flex:1"><label class="f">Année</label><input id="sr-f-year" type="number" min="1900" max="2100" value="${yr}"></div>
    </div>
    <label class="f">Affiche (URL)</label><input id="sr-f-cover" placeholder="https://…/cover.jpg">
    <label class="f">Synopsis</label><textarea id="sr-f-plot" rows="3" placeholder="Résumé de la série"></textarea>`;
}
function openSeriesModal() {
  openModal("Nouvelle série", seriesForm(), async () => {
    const body = {
      name: $("#sr-f-name").value.trim(),
      category: $("#sr-f-cat").value.trim(),
      year: Number($("#sr-f-year").value || 0),
      cover: $("#sr-f-cover").value.trim(),
      plot: $("#sr-f-plot").value.trim()
    };
    if (!body.name) return toast("Titre requis", "bad");
    const d = await api("/api/series", { method: "POST", body: JSON.stringify(body) });
    if (!d.ok) return toast(d.error || "Erreur", "bad");
    toast("Série créée — ajoute le premier épisode", "ok"); closeModal();
    await srFetch();
    openEpisodeModal({ series_id: d.id, series_name: body.name, season: 1, num: 1 });
  }, "Ajouter");
}
function openEpisodeModal(opts = {}) {
  const sid = Number(opts.series_id || state.sr.currentId || 0);
  const sname = opts.series_name || state.sr.currentName || ("#" + sid);
  if (!sid) return toast("Ouvre d'abord une série pour ajouter un épisode", "bad");
  const eps = (opts.series_id && opts.series_id !== state.sr.currentId) ? [] : (state.sr.episodes || []);
  let season = Number(opts.season || 0);
  let num = Number(opts.num || 0);
  if (!season) season = eps.length ? Math.max(...eps.map(e => Number(e.season) || 1)) : 1;
  if (!num) num = Math.max(0, ...eps.filter(e => (Number(e.season) || 1) === season).map(e => Number(e.num) || 0)) + 1;
  const html = `<label class="f">Série</label><input value="${esc(sname)}" disabled>
    <div class="row" style="gap:10px">
      <div style="flex:1"><label class="f">Saison</label><input id="ep-f-season" type="number" min="1" value="${season}"></div>
      <div style="flex:1"><label class="f">N° épisode</label><input id="ep-f-num" type="number" min="1" value="${num}"></div>
    </div>
    <label class="f">Titre (optionnel)</label><input id="ep-f-title" placeholder="ex. Épisode ${num}">
    <label class="f">URL du flux</label><input id="ep-f-url" placeholder="https://…/episode.mp4">
    <label class="f">Extension</label><input id="ep-f-ext" value="mp4" placeholder="mp4">`;
  openModal("Ajouter un épisode — " + sname, html, async () => {
    const body = {
      series_id: sid,
      season: Math.max(1, Number($("#ep-f-season").value || 1)),
      num: Math.max(0, Number($("#ep-f-num").value || 0)),
      title: $("#ep-f-title").value.trim(),
      url: $("#ep-f-url").value.trim(),
      ext: $("#ep-f-ext").value.trim() || "mp4"
    };
    if (!body.url) return toast("URL du flux requise", "bad");
    const d = await api("/api/episodes", { method: "POST", body: JSON.stringify(body) });
    if (!d.ok) return toast(d.error || "Erreur", "bad");
    toast("Épisode ajouté", "ok"); closeModal();
    state.sr.currentId = sid; state.sr.currentName = sname;
    await loadEpisodes(sid, sname); srFetch();
  }, "Ajouter");
}
function srSearch() { state.sr.q = $("#sr-q").value.trim(); state.sr.cat = $("#sr-cat").value.trim(); state.sr.page = 1; srFetch(); }
async function loadSeries() { srFetch(); }
async function srFetch() {
  const el = $("#series"); el.innerHTML = skel();
  const p = new URLSearchParams({ q: state.sr.q, category: state.sr.cat, page: state.sr.page, limit: PER });
  const d = await api("/api/series?" + p);
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const rows = d.rows || [], pages = Math.max(1, Math.ceil((d.total || 0) / PER));
  state.sr.byId = {}; rows.forEach(s => state.sr.byId[s.id] = s);
  el.innerHTML = rows.length ? `<table><thead><tr><th></th><th>ID</th><th>Titre</th><th>Catégorie</th><th>Épisodes</th><th></th></tr></thead><tbody>` +
    rows.map(s => `<tr><td>${poster(s.cover)}</td><td>${s.id}</td><td><strong>${esc(s.name)}</strong></td><td>${esc(s.category)}</td><td>${badge(s.episodes || 0, "info")}</td><td class="r"><button class="btn sm" onclick="loadEpisodesById(${s.id})">Épisodes</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucune série");
  loadVodStats();
  $("#sr-pager").innerHTML = `<span>${d.total || 0} série(s) · page ${d.page}/${pages}</span><button class="btn sm" ${d.page <= 1 ? "disabled" : ""} onclick="srPage(-1)">‹</button><button class="btn sm" ${d.page >= pages ? "disabled" : ""} onclick="srPage(1)">›</button>`;
}
function srPage(d) { state.sr.page += d; srFetch(); }
async function loadEpisodes(sid, name) {
  state.sr.currentId = sid; state.sr.currentName = name;
  $("#sr-detail-card").classList.remove("hidden");
  $("#sr-detail-title").textContent = "Épisodes — " + name;
  $("#sr-detail-hint").textContent = "Chargement…"; $("#sr-episodes").innerHTML = skel(3);
  const d = await api("/api/episodes?series_id=" + sid);
  if (!d.ok) { state.sr.episodes = []; $("#sr-episodes").innerHTML = empty(d.error); return; }
  const rows = d.rows || [];
  state.sr.episodes = rows;
  $("#sr-detail-hint").textContent = rows.length + " épisode(s)";
  $("#sr-episodes").innerHTML = rows.length ? `<table><thead><tr><th>Saison</th><th>N°</th><th>Titre</th><th>Flux</th></tr></thead><tbody>` +
    rows.map(e => `<tr><td>${e.season}</td><td>${e.num}</td><td>${esc(e.title)}</td><td class="tr" title="${esc(e.url)}">${esc((e.url || "").slice(0, 60))}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun épisode");
  $("#sr-detail-card").scrollIntoView({ behavior: "smooth", block: "start" });
}
function loadEpisodesById(id) { const s = state.sr.byId && state.sr.byId[id]; loadEpisodes(id, s ? s.name : ("#" + id)); }

/* ---------- playlists ---------- */
async function loadPlaylists() {
  const el = $("#playlists"); el.innerHTML = skel();
  const d = await api("/api/playlists");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  el.innerHTML = (d.playlists || []).length ? `<table><thead><tr><th>ID</th><th>Nom</th><th>URL</th><th>Créé</th></tr></thead><tbody>` +
    d.playlists.map(p => `<tr><td>${p.id}</td><td>${esc(p.name)}</td><td class="tr" title="${esc(p.url)}">${esc(p.url)}</td><td class="small muted">${fmt(p.created_at)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune playlist");
}
async function addPlaylist() {
  const name = $("#p-name").value.trim(), url = $("#p-url").value.trim();
  const d = await api("/api/playlists", { method: "POST", body: JSON.stringify({ name, url }) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  $("#p-name").value = ""; $("#p-url").value = ""; toast("Playlist ajoutée", "ok"); loadPlaylists();
}

/* ---------- sources ---------- */
async function loadSources() {
  loadAgg();
  loadRec();
  const el = $("#sources"); el.innerHTML = skel();
  const d = await api("/api/iptv/sources");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  el.innerHTML = (d.sources || []).length ? `<table><thead><tr><th>Nom</th><th>Type</th><th>URL</th><th>Activée</th><th>Statut</th><th></th></tr></thead><tbody>` +
    d.sources.map(s => `<tr><td><strong>${esc(s.name)}</strong></td><td>${badge(s.kind || "m3u")}</td><td class="tr" title="${esc(s.url)}">${esc((s.url || "").slice(0, 55))}</td><td><label class="check"><input type="checkbox" ${s.enabled ? "checked" : ""} onchange="toggleSource(${s.id}, this.checked)"></label></td><td>${statusBadge(s.status)}</td><td class="r"><button class="btn sm danger" onclick="delSource(${s.id})">✕</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucune source");
}
async function addSource() {
  const name = $("#s-name").value.trim(), url = $("#s-url").value.trim();
  const d = await api("/api/iptv/sources", { method: "POST", body: JSON.stringify({ name, url, kind: "m3u" }) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  $("#s-name").value = ""; $("#s-url").value = ""; toast("Source ajoutée", "ok"); loadSources();
}
async function toggleSource(id, on) { const d = await api("/api/iptv/sources", { method: "PUT", body: JSON.stringify({ id, enabled: on }) }); toast(d.ok ? "Source " + (on ? "activée" : "désactivée") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); }
function delSource(id) { confirmBox("Supprimer la source ?", async () => { const d = await api("/api/iptv/sources?id=" + id, { method: "DELETE" }); toast(d.ok ? "Supprimée" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadSources(); }); }

/* ---------- aggregator (unified catalog) ---------- */
async function loadAgg() {
  const k = $("#agg-kpis"), t = $("#agg-servers");
  if (!k || !t) return;
  loadAggDash();
  k.innerHTML = skel(4); t.innerHTML = skel(3);
  const d = await api("/api/aggregator/state");
  if (!d.ok) { k.innerHTML = empty(d.error); t.innerHTML = ""; return; }
  const T = d.totals || {};
  k.innerHTML = kpi("Chaînes (toutes)", T.channels) + kpi("Unifiées", T.unified, null, true) + kpi("Liens serveurs", T.links) + kpi("Secours", T.backups) + kpi("Primary", d.primary_server ? d.primary_server.name : "—");
  const runs = d.runs || [];
  t.innerHTML = `<table><thead><tr><th>ID</th><th>Serveur</th><th>Hôte</th><th>Rôle</th><th>État</th><th>Synchro</th><th></th></tr></thead><tbody>` +
    (d.servers || []).map(s => {
      const sy = s.sync || {}, tot = sy.total || 0, done = sy.status === "done";
      const cur = done ? tot : Math.min(sy.cursor || 0, tot);
      const pct = done ? 100 : (tot ? Math.min(99, Math.round(cur / tot * 100)) : 0);
      const prog = tot ? `<div class="small">${cur}/${tot} <span class="muted">(${pct}%)</span> ${done ? badge("à jour", "ok") : badge(sy.status || "…")}</div>` : `<span class="muted small">jamais synchronisé</span>`;
      return `<tr><td>${s.id}</td><td><strong>${esc(s.name)}</strong></td><td class="small">${esc(s.host || "")}</td><td>${roleBadge(s.role)}</td><td>${statusBadge(s.status)}</td><td>${prog}</td>
      <td class="r nowrap"><button class="btn sm" onclick="openServerCatalog(${s.id})">Catalogue</button> <button class="btn sm primary" onclick="aggSyncOne(${s.id},this)" ${s.enabled ? "" : "disabled"}>Sync</button> <button class="btn sm" onclick="aggStopServer(${s.id})" ${sy.status === "merging" ? "" : "disabled"}>Stop</button></td></tr>`;
    }).join("") + `</tbody></table>` +
    `<div style="margin-top:16px"><h3>Historique de synchronisation</h3>` +
    (runs.length ? `<table><thead><tr><th>#</th><th>Serveur</th><th>Statut</th><th>Vues</th><th>Créées</th><th>Liens</th><th>Fin</th></tr></thead><tbody>` +
      runs.map(r => `<tr><td>${r.id}</td><td>${esc(r.name || ("#" + r.server_id))}</td><td>${statusBadge(r.status)}</td><td>${r.seen}</td><td>${r.created}</td><td>${r.linked}</td><td class="small muted">${r.finished ? fmt(r.finished) : "—"}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun historique")) + `</div>`;
}
async function aggRepin() {
  const d = await api("/api/aggregator/repin", { method: "POST", body: "{}" });
  toast(d.ok ? `Primary épinglé sur ${d.primary_server.name} · ${d.updated} chaîne(s)` : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadAgg();
}
async function aggStopServer(id) {
  const d = await api("/api/aggregator/stop", { method: "POST", body: JSON.stringify({ server_id: id }) });
  toast(d.ok ? ("Serveur #" + id + " arrêté") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadAgg();
}
async function loadAggDash(refresh) {
  const el = $("#dash-agg-stats"); if (!el) return;
  el.innerHTML = skel(4);
  const d = await api("/api/aggregator/dashboard" + (refresh ? "?refresh=1" : ""));
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  el.innerHTML = kpi("Master chaînes", d.master.channels) + kpi("Catégories", d.master.categories) + kpi("Serveurs", d.servers, "", true) +
    kpi("Avec secours", d.with_backups) + kpi("Sans secours", d.without_backups) + kpi("URLs secours", d.backup_urls) +
    kpi("Injoignables", d.unhealthy) + kpi("Non appariés", d.unmatched) + kpi("Dernière synchro", d.last_sync ? ago(d.last_sync) : "—");
}
async function analyzeNewServer() { openModal("Analyser un serveur (onboarding)", `<div id="an-srv">${skel(3)}</div>`, () => closeModal(), "Fermer"); anSrvLoad(); }
async function anSrvLoad() {
  const d = await api("/api/aggregator/state"); const el = $("#an-srv"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const servers = d.servers || [];
  el.innerHTML = `<p class="small muted">L'analyse n'ajoute que des secours aux chaînes master. Les chaînes inconnues vont dans « Non appariés » — <b>aucune création automatique</b>.</p>
    <table><thead><tr><th>Serveur</th><th>Rôle</th><th>Sync</th><th></th></tr></thead><tbody>` +
    servers.map(s => `<tr><td>${esc(s.name)}</td><td>${roleBadge(s.role)}</td><td>${s.sync ? badge(s.sync.status || "?") : badge("jamais")}</td><td class="r"><button class="btn sm primary" onclick="anRun(${s.id},this)" ${s.enabled ? "" : "disabled"}>Analyser</button></td></tr>`).join("") + `</tbody></table>`;
}
async function anRun(id, btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  let done = false, guard = 0, last = null;
  do { const r = await api("/api/aggregator/analyze", { method: "POST", body: JSON.stringify({ server_id: id }) }); if (!r.ok) { toast(r.error || "échec", "bad"); break; } last = r; done = r.done; guard++; } while (!done && guard < 12);
  toast(`#${id} ${last ? (last.matched + " liés · " + last.backups + " secours · " + last.unmatched_total + " non appariés") : "?"}`, last && last.ok ? "ok" : "bad");
  loadAgg(); loadRec();
}
async function findMissingUI() {
  const d = await api("/api/aggregator/find-missing", { method: "POST", body: "{}" });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  openModal("Chaînes master sans secours", `<p class="small muted">${d.count} chaîne(s) master sans aucun secours localisé.</p>` +
    ((d.sample || []).length ? `<table><thead><tr><th>ID</th><th>Nom</th><th>Catégorie</th><th></th></tr></thead><tbody>` +
      d.sample.map(c => `<tr><td>${c.id}</td><td>${esc(c.name)}</td><td>${esc(c.category)}</td><td class="r"><button class="btn sm" onclick="openChannelMgr(${c.id})">Gérer</button></td></tr>`).join("") + `</tbody></table>` : empty("Toutes les chaînes ont un secours")), () => closeModal(), "Fermer");
}
async function validateBackupsUI() {
  toast("Validation des secours…");
  let total = 0, guard = 0;
  do { const d = await api("/api/aggregator/validate-backups", { method: "POST", body: JSON.stringify({ limit: 30 }) }); if (!d.ok) { toast(d.error || "échec", "bad"); break; } total += d.tested; guard++; if (d.tested === 0) break; } while (guard < 40);
  toast("Validation terminée · " + total + " URL testées", "ok"); loadAgg();
}
async function repointNow() {
  if (!confirm("Repointer les chaînes vers la meilleure source disponible ? (ID et catégories conservés)")) return;
  toast("Repoint des chaînes…");
  const d = await api("/api/aggregator/repoint", { method: "POST", body: "{}" });
  toast(d.ok ? ("Repoint : " + (d.repoint || 0) + " chaîne(s)" + (d.dead != null ? (" · " + d.dead + " sans source") : "")) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadAgg();
}
async function optimizeSpeedUI() {
  if (!confirm("Tester la vitesse des flux (primaire + secours) et prioriser les plus rapides ? Cela peut prendre du temps.")) return;
  toast("Optimisation vitesse…");
  let tested = 0, guard = 0, last = null;
  do {
    const d = await api("/api/aggregator/optimize-streams", { method: "POST", body: JSON.stringify({ limit: 60, reset: guard === 0 }) });
    if (!d.ok) { toast(d.error || "échec", "bad"); break; }
    last = d; tested += d.tested || 0; guard++;
    if (guard % 5 === 0) toast("Vitesse : " + tested + " flux testés…");
  } while (!last.done && guard < 900);
  toast("Vitesse : " + tested + " flux testés" + (last && last.done ? " (terminé)" : " — relancez pour continuer"), "ok"); loadAgg();
}
async function generateMaster() { const d = await api("/api/aggregator/master-meta", { method: "POST", body: "{}" }); toast(d.ok ? ("Master : " + d.categories + " catégories · " + d.ordered + " ordre") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadAgg(); }
async function exportPlaylist() {
  try {
    const r = await fetch(API + "/api/aggregator/playlist.m3u", { headers: { authorization: "Bearer " + ACCESS } });
    if (!r.ok) { toast("Erreur export", "bad"); return; }
    const blob = await r.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "dilantv-master.m3u"; a.click(); toast("Playlist exportée", "ok");
  } catch (e) { toast("Erreur : " + e.message, "bad"); }
}
function restoreLast() { confirmBox("Restaurer la dernière réconciliation (annule les secours/chaînes ajoutés par le dernier run) ?", async () => { const d = await api("/api/aggregator/restore", { method: "POST", body: "{}" }); toast(d.ok ? ("Restauré : -" + (d.removed_backups || 0) + " secours, -" + (d.removed_channels || 0) + " chaînes") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadAgg(); loadRec(); }); }
async function openServerCatalog(id) {
  state.catSrv = { id, page: 1, rows: [] };
  openModal("Catalogue du serveur #" + id,
    `<div class="row" style="gap:8px"><input id="cat-q" placeholder="Rechercher…" oninput="catalogLoad(1)" style="flex:1"><input id="cat-cat" placeholder="catégorie" oninput="catalogLoad(1)" style="max-width:150px"></div><div id="cat-res" style="margin-top:10px">${skel(4)}</div>`,
    () => closeModal(), "Fermer");
  catalogLoad(1);
}
async function catalogLoad(page) {
  const id = state.catSrv.id; state.catSrv.page = page || 1;
  const q = $("#cat-q") ? $("#cat-q").value.trim() : "", cat = $("#cat-cat") ? $("#cat-cat").value.trim() : "";
  const d = await api("/api/aggregator/catalog?" + new URLSearchParams({ server_id: id, q, category: cat, page: state.catSrv.page, limit: 40 }));
  const el = $("#cat-res"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const pages = Math.max(1, Math.ceil(d.total / 40));
  state.catSrv.rows = d.rows || [];
  el.innerHTML = `<div class="small muted">${esc(d.server.name)} · ${d.total} chaîne(s) · ${(d.categories || []).length} catégories · ${d.state ? ("état " + (d.state.status || "—")) : ""}</div>
    <table><thead><tr><th>#</th><th>Nom</th><th>Catégorie</th><th>Qualité</th><th>EPG</th><th>Lié</th><th></th></tr></thead><tbody>` +
    state.catSrv.rows.map((r, i) => `<tr><td>${r.id}</td><td>${esc(r.name)}</td><td>${esc(r.category)}</td><td>${esc(r.quality || "—")}</td><td class="small">${esc(r.tvg_id || "—")}</td><td>${r.channel_id ? badge("#" + r.channel_id, "ok") : badge("non")}</td><td class="r nowrap">${r.preview ? `<button class="btn sm" title="Aperçu" onclick="catalogPreview(${i})">▶</button>` : ""} <button class="btn sm primary" onclick="catalogAssign(${id},${i})">Utiliser</button>${r.channel_id ? ` <button class="btn sm" onclick="openChannelMgr(${r.channel_id})">Gérer</button>` : ""}</td></tr>`).join("") +
    `</tbody></table><div class="pager"><span>page ${d.page}/${pages}</span><button class="btn sm" ${d.page <= 1 ? "disabled" : ""} onclick="catalogLoad(${d.page - 1})">‹</button><button class="btn sm" ${d.page >= pages ? "disabled" : ""} onclick="catalogLoad(${d.page + 1})">›</button></div>`;
}
function catalogPreview(i) {
  const r = state.catSrv && state.catSrv.rows ? state.catSrv.rows[i] : null;
  if (!r || !r.preview) return toast("Aperçu indisponible", "bad");
  studioPlayer(r.preview, r.kind || "ts", r.name || "");
}
let AS = null;
function catalogAssign(sid, i) {
  const r = state.catSrv && state.catSrv.rows ? state.catSrv.rows[i] : null;
  if (!r) return;
  AS = { sid, row: r };
  const cid = r.channel_id || "";
  openModal("Utiliser ce flux — " + (r.name || ""),
    `<div class="small muted">Serveur #${sid} · ${esc(r.category || "")} · qualité ${esc(r.quality || "—")}</div>
     <div class="row" style="gap:8px;margin-top:10px"><button class="btn sm" onclick="AS&&AS.row&&studioPlayer(AS.row.preview,AS.row.kind||'ts',AS.row.name||'')">▶ Aperçu</button></div>
     <label class="f">Chaîne master cible</label>
     <div class="row" style="gap:6px"><input id="as-q" placeholder="Rechercher une chaîne…" oninput="asSearch()" style="flex:1"><input id="as-cid" type="number" min="1" value="${cid}" placeholder="ID"><button class="btn sm" onclick="asSearch()">🔍</button></div>
     <div id="as-res" class="small" style="margin-top:6px;max-height:170px;overflow:auto"></div>
     <label class="f">Action</label>
     <select id="as-mode"><option value="primary">Remplacer l'URL principale</option><option value="backup">Ajouter comme secours</option></select>
     <p class="hint">Le flux est testé avant affectation. L'ancienne URL est conservée dans l'historique.</p>`,
    async () => {
      const channel_id = Number($("#as-cid").value || 0);
      if (!channel_id) return toast("Choisis une chaîne master", "bad");
      const mode = $("#as-mode").value;
      const d = await api("/api/aggregator/catalog/apply", { method: "POST", body: JSON.stringify({ server_id: AS.sid, stream_id: AS.row.stream_id, ext: AS.row.ext, mode, channel_id }) });
      if (!d.ok) return toast(d.error || "Erreur", "bad");
      toast(mode === "primary" ? "URL principale mise à jour" : "Secours ajouté", "ok");
      closeModal();
    }, "Utiliser");
  if (cid) api("/api/aggregator/channel?id=" + cid).then(d => { const el = $("#as-res"); if (el && d && d.ok && d.channel) el.innerHTML = `<div class="small muted">Chaîne liée : #${cid} ${esc(d.channel.name)}</div>`; }).catch(() => {});
}
async function asSearch() {
  const q = $("#as-q") ? $("#as-q").value.trim() : ""; const el = $("#as-res"); if (!el || q.length < 2) return;
  const d = await api("/api/aggregator/channels?" + new URLSearchParams({ q, limit: 15, page: 1 }));
  if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error || "Erreur"); return; }
  const rows = d.rows || [];
  el.innerHTML = rows.length ? rows.map(r => `<div class="row" style="justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line)"><span>#${r.id} · ${esc(r.name)}</span><button class="btn sm" onclick="asPick(${r.id},${esc(JSON.stringify(r.name))})">Choisir</button></div>`).join("") : `<div class="small muted">Aucune chaîne</div>`;
}
function asPick(id, name) { const el = $("#as-cid"); if (el) el.value = id; const res = $("#as-res"); if (res) res.innerHTML = `<div class="small muted">Chaîne sélectionnée : #${id} ${esc(name)}</div>`; }
function chmPreviewSrc(i) { const d = CHM && CHM.data ? CHM.data : null; const s = d && d.sources ? d.sources[i] : null; if (!s || !s.preview) return toast("Aperçu indisponible", "bad"); studioPlayer(s.preview, s.kind || "ts", (d.channel && d.channel.name) || s.name || ""); }
function chmPreviewBk(i) { const d = CHM && CHM.data ? CHM.data : null; const b = d && d.backups ? d.backups[i] : null; if (!b || !b.preview) return toast("Aperçu indisponible", "bad"); studioPlayer(b.preview, b.kind || "ts", (d.channel && d.channel.name) || ""); }
let CHM = null;
async function openChannelMgr(id) { openModal("Gérer la chaîne", `<div id="chm">${skel(3)}</div>`, () => closeModal(), "Fermer"); chmLoad(id); }
async function chmLoad(id) {
  const d = await api("/api/aggregator/card?id=" + id);
  const el = $("#chm"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  CHM = { id, data: d, backups: (d.backups || []).map(b => b.server_id).filter(x => x) };
  renderCHM();
}
function renderCHM() {
  const d = CHM.data, id = CHM.id, ch = d.channel, ps = d.primary_server;
  let h = `<div class="row" style="justify-content:space-between"><strong>${esc(ch.name)}</strong><span class="small muted">ID ${id}</span></div>
    <div class="grid cols-2" style="margin-top:10px">
      <div><h3>Master</h3>
        <div class="kv"><span>Primary</span><b>${ps ? esc(ps.name) : "—"}${ps && ps.role ? " (" + esc(ps.role) + ")" : ""}</b></div>
        <div class="kv"><span>Statut primary</span><b>${statusBadge(ch.primary_status)}</b></div>
        <div class="kv"><span>EPG / tvg-id</span><b>${esc(ch.tvg_id || "—")}</b></div>
        <div class="kv"><span>Catégorie</span><b>${esc(ch.category || "—")}</b></div></div>
      <div><h3>Secours</h3>
        <div class="kv"><span>Nombre</span><b>${d.backup_count || 0}</b></div>
        ${(d.backups || []).slice(0, 6).map(b => `<div class="kv"><span>${esc(b.server || "?")}</span><b>${statusBadge(b.health || b.status)}</b></div>`).join("")}</div>
    </div>
    <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="btn sm" onclick="chmFind()">Trouver des correspondances</button>
      <button class="btn sm" onclick="chmAddVerified()">Ajouter les secours vérifiés</button>
    </div>`;
  h += `<h3 style="margin-top:16px">Sources (tous les serveurs)</h3><table><thead><tr><th>Serveur</th><th>Rôle</th><th>Santé</th><th>URL (masquée)</th><th>Aperçu</th><th></th></tr></thead><tbody>` +
    (d.sources || []).map((s, i) => `<tr><td>${esc(s.name)}</td><td>${roleBadge(s.role)}</td><td>${statusBadge(s.health)}</td><td class="tr small">${esc((s.url || "").slice(0, 40))}</td><td>${s.preview ? `<button class="btn sm" onclick="chmPreviewSrc(${i})">▶</button>` : ""}</td><td class="r nowrap">${s.is_primary ? badge("primary", "ok") : `<button class="btn sm" onclick="chmSetPrimary(${s.server_id})">Définir primary</button>`}</td></tr>`).join("") + `</tbody></table>`;
  h += `<h3 style="margin-top:16px">Ordre des secours</h3>`;
  if (CHM.backups.length) h += `<table><tbody>` + CHM.backups.map((sid, i) => { const s = (d.sources || []).find(x => x.server_id === sid) || {}; const bk = (d.backups || [])[i] || {}; return `<tr><td>${i + 1}</td><td>${esc(s.name || ("#" + sid))}</td><td>${bk.preview ? `<button class="btn sm" onclick="chmPreviewBk(${i})">▶</button>` : ""}</td><td class="r nowrap"><button class="btn sm" ${i === 0 ? "disabled" : ""} onclick="chmMove(${i},-1)">↑</button> <button class="btn sm" ${i === CHM.backups.length - 1 ? "disabled" : ""} onclick="chmMove(${i},1)">↓</button> <button class="btn sm danger" onclick="chmRemove(${i})">✕</button></td></tr>`; }).join("") + `</tbody></table>`;
  else h += empty("Aucun secours défini");
  const avail = (d.sources || []).filter(s => !s.is_primary && CHM.backups.indexOf(s.server_id) < 0);
  if (avail.length) h += `<div class="row" style="margin-top:10px;gap:8px"><select id="chm-add">${avail.map(s => `<option value="${s.server_id}">${esc(s.name)}</option>`).join("")}</select><button class="btn primary" onclick="chmAdd()">Ajouter en secours</button></div>`;
  h += `<div id="chm-find" style="margin-top:12px"></div>`;
  $("#chm").innerHTML = h;
}
async function chmFind() {
  const el = $("#chm-find"); if (!el) return;
  el.innerHTML = skel(2);
  const d = await api("/api/aggregator/find?id=" + CHM.id);
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const rows = d.matches || [];
  el.innerHTML = `<h3>Correspondances trouvées (${rows.length})</h3>` + (rows.length
    ? `<table><thead><tr><th>Serveur</th><th>Importé</th><th>Nettoyé</th><th>Confiance</th><th></th></tr></thead><tbody>` +
      rows.slice(0, 30).map(m => `<tr><td>#${m.server_id}</td><td class="small">${esc(m.name)}</td><td>${esc(m.cleaned)}</td><td>${Math.round(m.confidence * 100)}%</td><td class="r"><button class="btn sm" onclick="chmLink(${m.server_id},'${esc(String(m.stream_id))}')">Lier</button></td></tr>`).join("") + `</tbody></table>`
    : empty("Aucune correspondance"));
}
async function chmLink(sid, streamId) { const d = await api("/api/aggregator/link", { method: "POST", body: JSON.stringify({ channel_id: CHM.id, server_id: sid, stream_id: streamId }) }); toast(d.ok ? "Lié comme secours" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); if (d.ok) chmLoad(CHM.id); }
async function chmAddVerified() { const d = await api("/api/aggregator/backups", { method: "POST", body: JSON.stringify({ channel_id: CHM.id }) }); toast(d.ok ? ("+" + d.added + " secours vérifiés") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); if (d.ok) chmLoad(CHM.id); }
async function chmApply(backups) { const d = await api("/api/aggregator/channel", { method: "POST", body: JSON.stringify({ channel_id: CHM.id, backup_server_ids: backups }) }); if (!d.ok) return toast(d.error || "Erreur", "bad"); await chmLoad(CHM.id); toast("Secours mis à jour", "ok"); }
async function chmSetPrimary(sid) { const d = await api("/api/aggregator/channel", { method: "POST", body: JSON.stringify({ channel_id: CHM.id, primary_server_id: sid }) }); toast(d.ok ? "Primary mis à jour" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); if (d.ok) await chmLoad(CHM.id); }
function chmAdd() { const v = parseInt($("#chm-add").value, 10); chmApply(CHM.backups.concat([v])); }
function chmRemove(i) { const b = CHM.backups.slice(); b.splice(i, 1); chmApply(b); }
function chmMove(i, d) { const b = CHM.backups.slice(); const j = i + d; if (j < 0 || j >= b.length) return; const t = b[i]; b[i] = b[j]; b[j] = t; chmApply(b); }
function aggStatus(html, cls) {
  const el = $("#agg-status");
  if (el) el.innerHTML = html == null ? "" : `<span class="${cls || ""}">${html}</span>`;
}
async function apiTimeout(path, opts, ms) {
  if (typeof AbortController === "undefined") return api(path, opts);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms || 60000);
  try {
    const r = await api(path, Object.assign({}, opts, { signal: ctrl.signal }));
    return r;
  } catch (e) {
    return { ok: false, error: "délai dépassé (" + Math.round((ms || 60000) / 1000) + "s)" };
  } finally { clearTimeout(t); }
}
async function aggSyncOne(id, btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  aggStatus(`Synchronisation du serveur #${id}…`);
  let d = await apiTimeout("/api/aggregator/sync", { method: "POST", body: JSON.stringify({ server_id: id, max_ms: 10000 }) }, 25000);
  if (d && d.busy) { await new Promise(r => setTimeout(r, 5000)); d = await apiTimeout("/api/aggregator/sync", { method: "POST", body: JSON.stringify({ server_id: id, max_ms: 10000 }) }, 25000); }
  const msg = d.ok ? `#${id} : ${d.fetched === false ? "fusion" : "lecture"} · +${d.created || 0} chaînes, ${d.linked || 0} liens${d.partial ? " (partiel, reclique pour continuer)" : " · à jour"}` : `#${id} : ${d.error || "échec"}`;
  toast(msg, d.ok ? "ok" : "bad");
  aggStatus(msg, d.ok ? "" : "bad");
  if (btn) btn.disabled = false;
  loadAgg();
}
async function aggSyncAll() {
  return aggSyncList(false);
}
async function aggSyncHealthy() {
  return aggSyncList(true);
}
async function aggSyncList(healthyOnly) {
  const d = await api("/api/aggregator/state"); if (!d.ok) { toast(d.error || "Erreur", "bad"); aggStatus("Erreur: " + (d.error || "state indisponible"), "bad"); return; }
  let list = (d.servers || []).filter(s => s.enabled);
  if (healthyOnly) list = list.filter(s => (s.status || "").toUpperCase() === "WORKING" && s.sync && s.sync.status === "done");
  if (!list.length) { toast("Aucun serveur à synchroniser", "bad"); aggStatus("Aucun serveur sélectionné."); return; }
  const lines = [];
  aggStatus(`Synchronisation de ${list.length} serveur(s)…`);
  for (const s of list) {
    aggStatus(`Synchronisation de ${lines.length + 1}/${list.length} · #${s.id} ${esc(s.name)}…`);
    toast(`#${s.id} ${s.name}…`);
    let r = await apiTimeout("/api/aggregator/sync", { method: "POST", body: JSON.stringify({ server_id: s.id, max_ms: 10000 }) }, 25000);
    if (r && r.busy) { await new Promise(res => setTimeout(res, 5000)); r = await apiTimeout("/api/aggregator/sync", { method: "POST", body: JSON.stringify({ server_id: s.id, max_ms: 10000 }) }, 25000); }
    const line = r.ok
      ? `#${s.id} ${s.name} : +${r.created || 0} chaînes, ${r.linked || 0} liens${r.partial ? " (partiel)" : " · à jour"}`
      : `#${s.id} ${s.name} : ${r.error || "échec"}`;
    lines.push(`<div class="${r.ok ? "" : "bad"}">${line}</div>`);
    aggStatus(lines.join(""));
    toast(line, r.ok ? "ok" : "bad");
  }
  aggStatus(lines.join("") + `<div class="muted">Terminé. Reclique pour poursuivre les serveurs « partiels ».</div>`);
  loadAgg();
}
async function openUnified() {
  openModal("Chaînes unifiées", `<div class="row" style="gap:8px"><input id="uni-q" placeholder="Rechercher…" oninput="uniFetch()" style="flex:1"><label class="check"><input type="checkbox" id="uni-multi" onchange="uniFetch()"> multi-sources</label></div><div id="uni-results" style="margin-top:10px">${skel(3)}</div>`, () => closeModal(), "Fermer");
  uniFetch();
}
async function uniFetch() {
  const q = $("#uni-q") ? $("#uni-q").value : "", multi = ($("#uni-multi") && $("#uni-multi").checked) ? "1" : "";
  const d = await api("/api/aggregator/channels?" + new URLSearchParams({ q, multi, limit: 50 }));
  const el = $("#uni-results"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  el.innerHTML = (d.rows || []).length
    ? `<div class="small muted">${d.total} résultat(s)</div><table><thead><tr><th>ID</th><th>Nom</th><th>Catégorie</th><th>Sources</th><th>Secours</th><th></th></tr></thead><tbody>` +
      d.rows.map(r => `<tr><td>${r.id}</td><td>${esc(r.name)}</td><td>${esc(r.category)}</td><td>${r.srcs > 1 ? badge(r.srcs + " src", "ok") : r.srcs}</td><td>${r.bks}</td><td class="r"><button class="btn sm" onclick="openChannelMgr(${r.id})">Gérer</button></td></tr>`).join("") + `</tbody></table>`
    : empty("Aucune chaîne");
}
async function loadDups() {
  const d = await api("/api/aggregator/duplicates"); if (!d.ok) return toast(d.error || "Erreur", "bad");
  const body = `<p class="small muted">${d.multiSource} chaîne(s) multi-sources · ${d.groups} groupe(s) de variantes` +
    (d.placeholders ? ` · ${d.placeholders} coquille(s) fournisseur ignorée(s)` : "") + `</p>` +
    ((d.sample || []).length ? `<table><thead><tr><th>ID</th><th>Nom</th><th>Catégorie</th><th>Sources</th></tr></thead><tbody>` + d.sample.map(r => `<tr><td>${r.id}</td><td>${esc(r.name)}</td><td class="small">${esc(r.category || "")}</td><td>${badge(r.srcs, "ok")}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun doublon"));
  openModal("Doublons / recouvrements", body, () => closeModal(), "Fermer");
}

/* ---------- reconciliation (matching / review / corrections / rollback) ---------- */
async function loadRec() {
  const el = $("#rec-sum"); if (!el) return;
  const d = await api("/api/aggregator/reconcile/history");
  if (!d.ok) { el.textContent = d.error || ""; return; }
  el.textContent = d.pending_reviews + " doublon(s) à revoir · " + d.pending_corrections + " correction(s) de nom en attente";
}
async function runReconcileAll() {
  const d0 = await api("/api/aggregator/state"); if (!d0.ok) return toast("Erreur", "bad");
  toast("Réconciliation en cours…");
  for (const s of (d0.servers || []).filter(x => x.enabled)) {
    let guard = 0, last = null;
    do {
      const r = await api("/api/aggregator/reconcile", { method: "POST", body: JSON.stringify({ server_id: s.id, limit: 300, reset: guard === 0 }) });
      if (!r.ok) { toast(`#${s.id} : ${r.error || "échec"}`, "bad"); break; }
      last = r; guard++;
    } while (!last.done && guard < 400);
    if (last) toast(`#${s.id} ${s.name} : ${last.matched} liés · ${last.created} créés · ${last.backups} secours · ${last.reviews} à revoir`, "ok");
  }
  loadAgg(); loadRec();
}
function openReviews() { openModal("Doublons possibles — revue manuelle", `<div id="rv">${skel(4)}</div>`, () => closeModal(), "Fermer"); rvLoad(); }
async function rvLoad() {
  const d = await api("/api/aggregator/review"); const el = $("#rv"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const rows = d.reviews || [];
  el.innerHTML = rows.length ? `<div class="small muted">Confirmer = ajouter comme secours au master. Différent = garder séparé (jamais fusionné automatiquement).</div>
    <table><thead><tr><th>Importé</th><th>Conf.</th><th>Master candidat</th><th></th></tr></thead><tbody>` +
    rows.map(r => `<tr><td class="small">${esc(r.imported_name)}</td><td>${Math.round((r.confidence || 0) * 100)}%</td><td>${esc(r.candidate_name)}</td><td class="r nowrap"><button class="btn sm primary" onclick="rvAct(${r.id},'merge')">Fusionner</button> <button class="btn sm" onclick="rvAct(${r.id},'different')">Différent</button></td></tr>`).join("") + `</tbody></table>`
    : empty("Aucune revue en attente");
}
async function rvAct(id, action) { const d = await api("/api/aggregator/review", { method: "POST", body: JSON.stringify({ id, action }) }); toast(d.ok ? "Traité" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); rvLoad(); loadRec(); }
function openCorrections() { openModal("Corrections de noms (master)", `<div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="small muted">Propositions pour les chaînes existantes — validation manuelle.</span><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm" onclick="corrScan()">Scanner (400)</button><button class="btn sm" onclick="corrToggleAll()">Tout sélectionner</button><button class="btn sm primary" onclick="corrApplySelection(1)">Appliquer la sélection</button><button class="btn sm" onclick="corrApplySelection(0)">Rejeter la sélection</button><button class="btn sm" onclick="corrApplyAll(1)">Tout appliquer</button></div></div><div id="cor" style="margin-top:10px">${skel(4)}</div>`, () => closeModal(), "Fermer"); corrLoad(); }
async function corrLoad() {
  const d = await api("/api/aggregator/corrections"); const el = $("#cor"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const rows = d.corrections || [];
  el.innerHTML = rows.length ? `<div class="small muted">Cochez des lignes puis « Appliquer la sélection », ou « Tout appliquer » pour traiter toutes les propositions en attente.</div>
    <table><thead><tr><th style="width:34px"><input type="checkbox" id="cor-head" onclick="corrToggleAll(this.checked)"></th><th>Actuel</th><th>Proposé</th><th></th></tr></thead><tbody>` +
    rows.map(c => `<tr><td><input type="checkbox" class="cor-chk" value="${c.id}"></td><td class="small">${esc(c.current_name)}</td><td><strong>${esc(c.proposed_name)}</strong></td><td class="r nowrap"><button class="btn sm primary" onclick="corrAct(${c.id},1)">Appliquer</button> <button class="btn sm" onclick="corrAct(${c.id},0)">Rejeter</button></td></tr>`).join("") + `</tbody></table>`
    : empty("Aucune proposition (lancez « Scanner »)");
}
function corrToggleAll(checked) { const on = (checked === undefined) ? true : !!checked; document.querySelectorAll('.cor-chk').forEach(x => x.checked = on); const h = $("#cor-head"); if (h) h.checked = on; }
async function corrApplySelection(apply) {
  const ids = Array.from(document.querySelectorAll('.cor-chk:checked')).map(x => parseInt(x.value, 10)).filter(Boolean);
  if (!ids.length) return toast("Aucune sélection : cochez des lignes ou « Tout sélectionner »", "bad");
  toast((apply ? "Application" : "Rejet") + " de " + ids.length + " proposition(s)…");
  const d = await api("/api/aggregator/corrections", { method: "POST", body: JSON.stringify({ ids, apply: !!apply }) });
  toast(d.ok ? ((apply ? (d.applied || 0) + " nom(s) corrigé(s)" : (d.rejected || 0) + " rejeté(s)")) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  corrLoad(); loadRec();
}
async function corrApplyAll(apply) {
  if (!confirm(apply ? "Appliquer TOUTES les corrections de noms en attente ?" : "Rejeter toutes les corrections en attente ?")) return;
  toast("Traitement de toutes les propositions…");
  const d = await api("/api/aggregator/corrections", { method: "POST", body: JSON.stringify({ all: true, apply: !!apply }) });
  toast(d.ok ? ((apply ? (d.applied || 0) + " nom(s) corrigé(s)" : (d.rejected || 0) + " rejeté(s)")) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  corrLoad(); loadRec();
}
async function corrScan() { const d = await api("/api/aggregator/corrections", { method: "POST", body: JSON.stringify({ scan: true, limit: 400 }) }); toast(d.ok ? ("+" + d.proposed + " proposition(s)" + (d.done ? "" : " · relancez pour continuer")) : (d.error || "Erreur"), d.ok ? "ok" : "bad"); corrLoad(); loadRec(); }
async function corrAct(id, apply) { const d = await api("/api/aggregator/corrections", { method: "POST", body: JSON.stringify({ id, apply: !!apply }) }); toast(d.ok ? (apply ? "Nom corrigé" : "Rejeté") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); corrLoad(); loadRec(); }
function openRollback() { openModal("Rollback — annuler une réconciliation", `<div id="rb">${skel(4)}</div>`, () => closeModal(), "Fermer"); rbLoad(); }
async function rbLoad() {
  const d = await api("/api/aggregator/reconcile/history"); const el = $("#rb"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const runs = (d.runs || []).filter(r => r.status !== "rolled_back");
  el.innerHTML = runs.length ? `<div class="small muted">Annule les secours et chaînes créés par un run. Les masters ne sont jamais supprimés s'ils préexistaient.</div>
    <table><thead><tr><th>Run</th><th>Serveur</th><th>Créés</th><th>Secours</th><th>Statut</th><th></th></tr></thead><tbody>` +
    runs.map(r => `<tr><td>${r.id}</td><td>${esc(r.name || ("#" + r.server_id))}</td><td>${r.created || 0}</td><td>${r.backups || 0}</td><td>${statusBadge(r.status)}</td><td class="r"><button class="btn sm danger" onclick="rbAct(${r.id})">Rollback</button></td></tr>`).join("") + `</tbody></table>`
    : empty("Aucun run annulable");
}
async function rbAct(id) { const d = await api("/api/aggregator/rollback", { method: "POST", body: JSON.stringify({ run_id: id }) }); toast(d.ok ? ("Rollback : -" + d.removed_backups + " secours, -" + d.removed_links + " liens, -" + d.removed_channels + " chaînes") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); rbLoad(); loadRec(); }

/* ---------- servers ---------- */
const ROLE_LABELS = { primary: "Primary", reserve: "Reserve", backup1: "Backup 1", backup2: "Backup 2", backup3: "Backup 3", backup4: "Backup 4", backup5: "Backup 5", disabled: "Disabled" };
function roleBadge(r) { const k = r === "primary" ? "ok" : (String(r).startsWith("backup") ? "info" : (r === "disabled" ? "bad" : "")); return badge(ROLE_LABELS[r] || r, k); }
function hostOf(u) { try { const p = new URL(u); return p.hostname + (p.port ? ":" + p.port : ""); } catch { return (u || "").slice(0, 32); } }
function spark(vals) { if (!vals || !vals.length) return empty("Pas encore d'historique"); const max = Math.max.apply(null, vals.concat([1])); return '<div class="spark">' + vals.map(v => `<span style="height:${Math.max(3, Math.round((v || 0) / max * 100))}%" title="${v || 0} ms"></span>`).join("") + '</div>'; }
async function loadServers() {
  const el = $("#servers"), sum = $("#servers-sum"), rank = $("#servers-rank");
  el.innerHTML = skel(); sum.innerHTML = ""; if (rank) rank.innerHTML = skel(3);
  const [d, r] = await Promise.all([api("/api/servers"), api("/api/servers/roles")]);
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const sv = d.servers || [];
  state.sv = {}; sv.forEach(s => state.sv[s.id] = s);
  const scores = {}; (r.ok ? (r.servers || []) : []).forEach(x => scores[x.id] = x);
  const working = sv.filter(s => (s.last_status || "").toUpperCase() === "WORKING").length;
  const off = sv.filter(s => (s.last_status || "").toUpperCase() === "OFFLINE").length;
  const authf = sv.filter(s => (s.last_status || "").toUpperCase() === "AUTH_FAIL").length;
  sum.innerHTML = kpi("Serveurs", sv.length, "", true) + kpi("En ligne", working, "") + kpi("Hors ligne", off, "") + kpi("Auth refusée", authf, "");
  el.innerHTML = sv.length ? `<table><thead><tr><th>ID</th><th>Nom</th><th>Rôle</th><th>Hôte</th><th>Statut</th><th>Score</th><th>Latence</th><th>Test</th><th></th></tr></thead><tbody>` +
    sv.map(s => { const sc = scores[s.id] || {}; return `<tr><td>${s.id}</td><td><strong>${esc(s.name)}</strong></td><td>${roleBadge(s.role)}${sc.locked ? ' <span title="position verrouillée">🔒</span>' : ""}</td><td class="small">${esc(hostOf(s.url))}</td><td>${statusBadge(s.last_status)}</td><td>${sc.score != null ? "<b>" + sc.score + "</b>" : "—"}</td><td>${s.latency_ms || 0} ms</td><td class="small muted">${ago(s.last_check)}</td><td class="r nowrap"><button class="btn sm" onclick="openServerDetails(${s.id})">Détails</button> <button class="btn sm" onclick="diagServer(${s.id}, this)">Diag</button> <button class="btn sm" onclick="editServerById(${s.id})">Éditer</button> <button class="btn sm" onclick="serverLock(${s.id}, ${sc.locked ? 0 : 1})" title="verrouiller la position">${sc.locked ? "🔓" : "🔒"}</button> <button class="btn sm danger" onclick="delServer(${s.id})">✕</button></td></tr>`; }).join("") + `</tbody></table>` : empty("Aucun serveur");
  if (rank) {
    const rk = (r.ok ? (r.ranking || []) : []);
    rank.innerHTML = (r.mode === "smart" ? badge("Smart Mode actif", "ok") : badge("Mode manuel")) +
      `<div class="small muted" style="margin:8px 0">Classement des serveurs secondaires par performance mesurée (latence API, fiabilité, santé des flux). Le PRIMARY n'est jamais modifié.</div>` +
      (rk.length ? `<table><thead><tr><th>Rang</th><th>Serveur</th><th>Score</th><th>Fiabilité</th><th>API moy.</th><th>Rôle</th><th></th></tr></thead><tbody>` +
        rk.map(s => `<tr><td>#${s.rank}</td><td>${esc(s.name)}</td><td><b>${s.score}</b></td><td>${s.reliability}%</td><td>${s.avg_api_ms} ms</td><td>${roleBadge(s.role)}</td><td class="r">${s.locked ? badge("verrouillé") : `<button class="btn sm" onclick="serverLock(${s.id},1)">Verrouiller</button>`}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun serveur secondaire"));
  }
  loadSmartMode();
}
function serverForm(s = {}) {
  const roles = ["primary", "reserve", "backup1", "backup2", "backup3", "backup4", "backup5", "disabled"];
  const host = s.url ? hostOf(s.url) : "";
  return `<label class="f">Nom</label><input id="srv-name" value="${esc(s.name || "")}">
    ${s.id ? `<div class="small muted" style="margin:6px 0">Hôte actuel : <b>${esc(host)}</b> · identifiants masqués (sécurité). Renseigne les nouveaux identifiants ci-dessous.</div>` : ""}
    <label class="f">Nouvelle URL complète (facultatif)</label><input id="srv-url" value="" placeholder="http://host:8080/player_api.php?username=…&password=…">
    <label class="f">Nouvel utilisateur (facultatif)</label><input id="srv-user" value="" placeholder="username">
    <label class="f">Nouveau mot de passe (facultatif)</label><input id="srv-pass" type="password" value="" placeholder="password">
    <label class="f">Rôle</label><select id="srv-role">${roles.map(r => `<option value="${r}" ${(s.role || "reserve") === r ? "selected" : ""}>${ROLE_LABELS[r]}</option>`).join("")}</select>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="srv-enabled" ${s.enabled === 0 ? "" : "checked"}> Activé</label>
    ${s.id ? `<button type="button" class="btn sm" style="margin-top:12px" onclick="reauthServer(${s.id})">Re-auth (tester)</button>` : ""}`;
}
async function reauthServer(id) {
  const url = ($("#srv-url") && $("#srv-url").value || "").trim();
  const usr = ($("#srv-user") && $("#srv-user").value || "").trim();
  const pwd = ($("#srv-pass") && $("#srv-pass").value) || "";
  if (!url && !usr && !pwd) return toast("Renseigne une URL ou un utilisateur/mot de passe", "bad");
  toast("Test des identifiants…");
  const d = await api("/api/servers/re-auth", { method: "POST", body: JSON.stringify({ id, url, username: usr, password: pwd }) });
  toast(d.ok ? "Identifiants valides — URL enregistrée" : (d.error || "Identifiants refusés"), d.ok ? "ok" : "bad");
  if (d.ok) { closeModal(); loadServers(); }
}
function openServerModal() { openModal("Nouveau serveur", serverForm(), async () => {
  const body = { name: $("#srv-name").value.trim(), url: $("#srv-url").value.trim(), role: $("#srv-role").value, enabled: $("#srv-enabled").checked };
  if (!body.url) return toast("URL requise", "bad");
  const d = await api("/api/servers", { method: "POST", body: JSON.stringify(body) });
  if (!d.ok) return toast(d.error || "Erreur", "bad"); toast("Serveur ajouté — synchronisation du catalogue…", "ok"); closeModal(); loadServers();
  if (d.id) aggSyncOne(d.id);
}, "Créer"); }
function editServer(s) { openModal("Éditer le serveur", serverForm(s), async () => {
  const role = $("#srv-role").value;
  const url = ($("#srv-url").value || "").trim();
  const usr = ($("#srv-user").value || "").trim();
  const pwd = $("#srv-pass").value || "";
  const body = { id: s.id, name: $("#srv-name").value.trim(), role, enabled: role === "disabled" ? false : $("#srv-enabled").checked };
  if (url || usr || pwd) {
    const r = await api("/api/servers/re-auth", { method: "POST", body: JSON.stringify({ id: s.id, url, username: usr, password: pwd }) });
    if (!r.ok) return toast(r.error || "Identifiants refusés — rien n'a été modifié", "bad");
    toast("Identifiants valides — enregistrement…", "ok");
  }
  const save = async () => {
    const d = await api("/api/servers", { method: "PUT", body: JSON.stringify(body) });
    if (!d.ok) return toast(d.error || "Erreur", "bad");
    toast(d.demoted && d.demoted.length ? ("Enregistré · ancien primary rétrogradé (#" + d.demoted.join(",#") + ")") : "Enregistré", "ok");
    closeModal(); loadServers();
  };
  if (role === "primary" && s.role !== "primary") confirmBox("Définir « " + s.name + " » comme serveur PRIMARY ?\nLe primary actuel sera rétrogradé en Reserve.", save, false);
  else await save();
}, "Enregistrer"); }
function editServerById(id) { const s = state.sv && state.sv[id]; if (s) editServer(s); }
function delServer(id) { confirmBox("Supprimer ce serveur ?", async () => { const d = await api("/api/servers?id=" + id, { method: "DELETE" }); toast(d.ok ? "Supprimé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadServers(); }); }
async function testServer(id, btn) { if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; } const d = await api("/api/servers/test", { method: "POST", body: JSON.stringify({ id }) }); toast(d.ok ? ("Test: " + d.status + " · " + d.ms + " ms") : (d.error || "Échec"), d.ok ? (d.status === "WORKING" ? "ok" : "bad") : "bad"); loadServers(); }

/* ---------- server diagnostics + details (Phase 3) ---------- */
async function repointBadChannels(btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  const d = await api("/api/aggregator/repoint-bad", { method: "POST", body: JSON.stringify({ dry: false }) });
  if (btn) { btn.disabled = false; btn.textContent = "Re-pointer 401"; }
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  toast("Re-pointées : " + (d.affected || 0) + " · sans alternative : " + (d.no_alt || 0), (d.affected ? "ok" : "bad"));
  loadServers();
}
async function repairServerUrls(btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  const d = await api("/api/servers/repair-urls", { method: "POST", body: "{}" });
  if (btn) { btn.disabled = false; btn.textContent = "Réparer les URL"; }
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  const fx = (d.fixed || []).length, ls = (d.lost || []).length;
  toast(fx ? ("URL restaurées : " + fx + (ls ? " · " + ls + " irrécupérable(s)" : "")) : (ls ? (ls + " serveur(s) sans identifiants récupérables") : "Aucune URL corrompue"), fx ? "ok" : (ls ? "bad" : "ok"));
  if (ls) console.warn("Serveurs sans identifiants", d.lost);
  loadServers();
}
async function diagServer(id, btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  const d = await api("/api/servers/diag", { method: "POST", body: JSON.stringify({ id }) });
  toast(d.ok ? ("#" + id + " : " + d.status + " · DNS " + d.dns.ms + "ms · API " + d.api.ms + "ms · " + d.total_ms + "ms") : (d.error || "Échec"), d.ok ? (d.status === "WORKING" ? "ok" : "bad") : "bad");
  loadServers();
  if (!$("#modal").classList.contains("hidden")) serverDetails(id);
}
function openServerDetails(id) { openModal("Détails serveur", "<div id='srv-det'>" + skel(4) + "</div>", () => closeModal(), "Fermer"); serverDetails(id); }
async function serverDetails(id) {
  const d = await api("/api/servers/diag?id=" + id);
  const el = $("#srv-det"); if (!el) return;
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const m = d.latest || {}, ag = d.aggregates || {}, cat = d.catalog || {}, st = d.streams || {};
  el.innerHTML =
    `<div class="row" style="justify-content:space-between;gap:8px;align-items:center"><strong>${esc(d.server.name)}</strong>
      <button class="btn sm primary" onclick="diagServer(${id}, this)">Lancer un diagnostic</button></div>
     <div class="grid cols-2" style="margin-top:12px">
       <div><h3>Général</h3>
         <div class="kv"><span>Rôle</span><b>${esc(ROLE_LABELS[d.server.role] || d.server.role)}</b></div>
         <div class="kv"><span>Actif</span><b>${d.server.enabled ? "oui" : "non"}</b></div>
         <div class="kv"><span>URL</span><b class="small">${esc(d.server.url)}</b></div></div>
       <div><h3>Réseau (dernière mesure)</h3>
         <div class="kv"><span>DNS</span><b>${m.dns_ms || 0} ms</b></div>
         <div class="kv"><span>IP</span><b>${esc(m.ip || "—")}</b></div>
         <div class="kv"><span>HTTP</span><b>${m.http_ms || 0} ms (${m.http_status || 0})</b></div>
         <div class="kv"><span>API</span><b>${m.api_ms || 0} ms</b></div>
         <div class="kv"><span>Total</span><b>${m.total_ms || 0} ms</b></div>
         <div class="kv"><span>Min / Moy / Max</span><b>${ag.min_ms || 0} / ${Math.round(ag.avg_ms || 0)} / ${ag.max_ms || 0} ms</b></div>
         <div class="kv"><span>Auth</span><b>${m.auth === 1 ? "OK" : (m.auth === 0 ? "refusée" : "—")}</b></div>
         <div class="kv"><span>Fiabilité</span><b>${d.reliability || 0}%</b></div></div>
     </div>
     <div class="grid cols-2" style="margin-top:12px">
       <div><h3>Catalogue IPTV</h3>
         <div class="kv"><span>Chaînes</span><b>${cat.total || 0}</b></div>
         <div class="kv"><span>Catégories</span><b>${cat.categories || 0}</b></div>
         <div class="kv"><span>Dernière synchro</span><b>${cat.last_sync ? fmt(cat.last_sync) : "—"}</b></div></div>
       <div><h3>Streams</h3>
         <div class="kv"><span>OK</span><b>${st.ok || 0}</b></div>
         <div class="kv"><span>En échec</span><b>${st.fail || 0}</b></div>
         <div class="kv"><span>Liens</span><b>${st.n || 0}</b></div></div>
     </div>
     <div style="margin-top:12px"><h3>Historique API (ms)</h3>${spark((d.history || []).map(h => h.api_ms))}</div>`;
}

/* ---------- roles + Smart Mode (Phase 4) ---------- */
async function serversSmartSet(mode) {
  const d = await api("/api/servers/optimize", { method: "POST", body: JSON.stringify({ mode }) });
  toast(d.ok ? (d.message || ("Mode " + mode + (d.changed ? " · " + d.changed + " rôle(s) ajusté(s)" : ""))) : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadServers();
}
async function serverLock(id, locked) {
  const d = await api("/api/servers/lock", { method: "POST", body: JSON.stringify({ id, locked: !!locked }) });
  toast(d.ok ? (locked ? "Position verrouillée" : "Position déverrouillée") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadServers();
}

/* ---------- Smart Mode 2.0 : décision temps réel ---------- */
const SMART_ROLE_META = {
  PRIMARY:        { label: "PRIMARY",        kind: "ok" },
  BEST_PERFORMER: { label: "Best performer", kind: "info" },
  STANDBY:        { label: "Standby",        kind: "" },
  OVERLOADED:     { label: "Surchargé",      kind: "warn" },
  UNHEALTHY:      { label: "Indisponible",   kind: "bad" },
  RECOVERING:     { label: "Reprise (test)", kind: "warn" }
};
function smartRoleBadge(r) { const m = SMART_ROLE_META[r] || { label: r || "—", kind: "" }; return badge(m.label, m.kind); }
function fmtKbps(v) { return v == null ? "—" : (v >= 1000 ? (v / 1000).toFixed(1) + " Mb/s" : Math.round(v) + " kb/s"); }
async function loadSmartMode() {
  const k = $("#smart-kpis"), tb = $("#smart-servers"), tl = $("#smart-timeline");
  if (!k) return;
  k.innerHTML = ""; tb.innerHTML = skel(4); tl.innerHTML = "";
  let d;
  try { d = await api("/api/smart/status"); } catch (e) { d = { ok: false }; }
  if (!d || !d.ok) { tb.innerHTML = empty((d && d.error) || "Smart Mode indisponible"); tl.innerHTML = ""; return; }
  const sm = d.smart_mode === "smart";
  k.innerHTML =
    kpi("Mode", sm ? "Smart" : "Manuel", sm ? "décision automatique" : "priorité manuelle", sm) +
    kpi("Serveurs sains", (d.healthy_servers || 0) + " / " + (d.total_servers || 0), "sur l'ensemble du parc") +
    kpi("Latence primaire", d.latency_ms != null ? d.latency_ms + " ms" : "—", d.jitter_ms != null ? "jitter " + d.jitter_ms + " ms" : "jitter inconnu") +
    kpi("Débit mesuré (primaire seul)", fmtKbps(d.measured_throughput_kbps), "pas d'agrégation multi-serveurs");
  const rows = d.servers || [];
  tb.innerHTML = rows.length
    ? `<table><thead><tr><th>Rôle dynamique</th><th>Serveur</th><th>Score</th><th>Latence</th><th>Jitter</th><th>Débit mesuré</th><th>Dispo.</th><th>Verrou</th></tr></thead><tbody>` +
      rows.map(s => `<tr>
        <td>${smartRoleBadge(s.role)}</td>
        <td><strong>${esc(s.name)}</strong>${s.id === d.primary ? ' <span class="badge ok">en service</span>' : ""}</td>
        <td><b>${s.score != null ? s.score : "—"}</b></td>
        <td>${s.latency_ms != null ? s.latency_ms + " ms" : "—"}</td>
        <td>${s.jitter_ms != null ? s.jitter_ms + " ms" : '<span class="muted">inconnu</span>'}</td>
        <td>${fmtKbps(s.throughput_kbps)}${s.throughput_source === "measured" ? ' <span class="badge info">mesuré</span>' : (s.throughput_kbps == null ? ' <span class="muted small">inconnu</span>' : "")}</td>
        <td>${s.availability != null ? Math.round(s.availability * 100) + "%" : '<span class="muted">—</span>'}</td>
        <td>${s.locked ? '🔒' : '<span class="muted">—</span>'}</td>
      </tr>`).join("") + `</tbody></table>` +
      `<div class="small muted" style="margin-top:8px">« Débit mesuré (primaire seul) » = mesure du serveur en service uniquement. Ce n'est pas une somme : aucune agrégation de bande passante n'est revendiquée.</div>`
    : empty("Aucun serveur");
  const hist = d.timeline || [];
  tl.innerHTML = hist.length
    ? hist.map(e => {
        const det = e.detail || {};
        const isProm = e.kind === "promote";
        const label = isProm ? "Promotion" : (e.kind === "failover_required" ? "Bascule" : (e.kind || "info"));
        const to = det.server != null ? det.server : (e.server_id || null);
        const from = det.from != null ? "#" + det.from + " → " : "";
        return `<div class="list-row">${badge(label, isProm ? "ok" : "warn")}<span>${esc(det.reason || "")}</span>` +
          `<span class="small muted" style="margin-left:auto">${from}#${to != null ? to : "—"}${det.score != null ? " · score " + det.score : ""} · ${ago(e.ts)}</span></div>`;
      }).join("")
    : empty("Aucune bascule enregistrée");
  state.smart = d;
}
async function smartPreview(btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  const d = await api("/api/smart/apply", { method: "POST", body: JSON.stringify({ dry_run: true }) });
  if (btn) { btn.disabled = false; btn.textContent = "Aperçu (dry-run)"; }
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  const ch = (d.applied && d.applied.changed) || [];
  toast(ch.length ? ("Aperçu : " + ch.map(c => "#" + c.server + " → " + c.to).join(", ")) : ("Aucun changement (" + ((d.applied && d.applied.reason) || "à jour") + ")"), ch.length ? "ok" : "");
  loadSmartMode();
}
async function smartApply(btn) {
  const cur = (state.smart && state.smart.primary_name) || "le serveur en service";
  confirmBox("Appliquer la décision Smart ?\n" + cur + " pourra être rétrogradé et un autre serveur promu, d'après les mesures réelles confirmées.", async () => {
    btn = btn || document.querySelector('#tab-servers .btn.primary');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
    const d = await api("/api/smart/apply", { method: "POST", body: JSON.stringify({ dry_run: false }) });
    if (btn) { btn.disabled = false; btn.textContent = "Appliquer la promotion"; }
    if (!d.ok) { toast(d.error || "Erreur", "bad"); return; }
    const ch = (d.applied && d.applied.changed) || [];
    toast(ch.length ? ("Appliqué : " + ch.map(c => "#" + c.server + " → " + c.to).join(", ")) : ("Aucun changement (" + ((d.applied && d.applied.reason) || "à jour") + ")"), ch.length ? "ok" : "");
    closeModal(); loadServers();
  });
}

/* ---------- Playlist Studio (générateur pro + lecteur de test) ---------- */
const STUDIO = {};
const LANG_HINTS = [[/^(ar|arab|arabic|beur)\b/i, "AR"], [/^(fr|french|franc)\b/i, "FR"],
  [/^(en|eng|english|uk|us|usa|gb)\b/i, "EN"], [/^(es|esp|spanish)\b/i, "ES"],
  [/^(de|ger|deutsch)\b/i, "DE"], [/^(it|ita|ital)\b/i, "IT"], [/^(tr|turk)\b/i, "TR"],
  [/^(pt|port)\b/i, "PT"], [/^(nl|dut)\b/i, "NL"], [/^(ru|rus)\b/i, "RU"]];
function studioLangOf(name, cat) {
  const s = ((cat || "") + " " + (name || "")).trim();
  for (const [re, tag] of LANG_HINTS) if (re.test(s)) return tag;
  return "";
}
async function studioLoad(mount, apiBase) {
  const el = $("#" + mount); if (!el) return;
  el.innerHTML = skel(5);
  let d; try { d = await api(apiBase); } catch (e) { d = { ok: false }; }
  if (!d || !d.ok) { el.innerHTML = empty((d && d.error) || "Studio indisponible"); return; }
  const cats = d.categories || [], chans = d.channels || [];
  const byCat = {}; for (const c of chans) { (byCat[c.category] = byCat[c.category] || []).push(c); }
  const catOrder = cats.map(c => c.name);
  const chanOrder = {}, chanSel = {};
  for (const c of cats) { const list = (byCat[c.name] || []).map(x => x.id); chanOrder[c.name] = list.slice(); chanSel[c.name] = new Set(list); }
  STUDIO[mount] = { apiBase, cats, byCat, catOrder, catSel: new Set(catOrder), chanOrder, chanSel,
    active: catOrder[0] || "", canSave: !!(ME && (ME.role === "admin" || ME.role === "owner")) };
  studioRender(mount);
  try { if (mount === "studio-reseller") rsvPlaylistInfo(); } catch (e) {}
}
function studioRender(mount) {
  const el = $("#" + mount), S = STUDIO[mount]; if (!el || !S) return;
  const selCats = S.catOrder.filter(c => S.catSel.has(c));
  el.innerHTML = `
    <div class="grid cols-2">
      <div>
        <div class="row" style="justify-content:space-between"><h3>Catégories</h3>
          <span class="small muted">${selCats.length}/${S.catOrder.length} cochées</span></div>
        <div class="row" style="margin:6px 0"><button class="btn sm" onclick="studioSelectAll('${mount}',true)">Tout cocher</button>
          <button class="btn sm" onclick="studioSelectAll('${mount}',false)">Tout décocher</button></div>
        <div class="studio-list" id="${mount}-cats"></div>
      </div>
      <div>
        <div class="row" style="justify-content:space-between"><h3>Chaînes</h3>
          <select id="${mount}-catsel" onchange="studioSetCat('${mount}',this.value)" style="max-width:60%">
            ${selCats.map(c => `<option ${c === S.active ? "selected" : ""}>${esc(c)}</option>`).join("") || `<option>(aucune catégorie cochée)</option>`}
          </select></div>
        <div class="studio-list" id="${mount}-chans" style="margin-top:6px"></div>
      </div>
    </div>
    <div class="row" style="margin-top:12px">
      <input id="${mount}-name" placeholder="nom de la playlist" style="max-width:240px">
      <button class="btn primary" onclick="studioBuild('${mount}', this)">Générer la playlist</button>
      <a id="${mount}-dl" class="btn hidden" download>⬇ Télécharger .m3u</a>
    </div>
    <div class="table-wrap" style="margin-top:12px"><pre id="${mount}-out" class="mono small" style="white-space:pre-wrap;max-height:320px;overflow:auto;margin:0;padding:12px"></pre></div>`;
  studioRenderCats(mount);
  studioRenderChans(mount);
}
function studioRenderCats(mount) {
  const S = STUDIO[mount]; const el = $("#" + mount + "-cats"); if (!S || !el) return;
  el.innerHTML = S.catOrder.map((c, i) => {
    const n = (S.byCat[c] || []).length;
    const on = S.catSel.has(c);
    return `<div class="studio-row ${on ? "" : "off"}">
      <label class="check" style="margin:0"><input type="checkbox" ${on ? "checked" : ""} onchange="studioCatToggle('${mount}',${esc(JSON.stringify(c))},this.checked)"> <span>${esc(c)}</span></label>
      <span class="small muted">${n}</span>
      <span class="row" style="margin-left:auto;gap:4px">
        <button class="btn sm" ${i === 0 ? "disabled" : ""} onclick="studioCatMove('${mount}',${i},-1)">↑</button>
        <button class="btn sm" ${i === S.catOrder.length - 1 ? "disabled" : ""} onclick="studioCatMove('${mount}',${i},1)">↓</button>
      </span></div>`;
  }).join("") || empty("Aucune catégorie");
}
function studioRenderChans(mount) {
  const S = STUDIO[mount]; const el = $("#" + mount + "-chans"); if (!S || !el) return;
  const cat = S.active;
  if (!cat || !S.catSel.has(cat)) { el.innerHTML = empty("Coche une catégorie pour voir ses chaînes"); return; }
  const list = (S.byCat[cat] || []); const order = S.chanOrder[cat] || [];
  const pos = {}; order.forEach((id, i) => pos[id] = i);
  const sorted = list.slice().sort((a, b) => (pos[a.id] ?? 1e9) - (pos[b.id] ?? 1e9));
  const sel = S.chanSel[cat] || new Set();
  el.innerHTML = sorted.map((c) => {
    const i = order.indexOf(c.id); const on = sel.has(c.id); const lg = studioLangOf(c.name, cat);
    return `<div class="studio-row ${on ? "" : "off"}">
      <label class="check" style="margin:0"><input type="checkbox" ${on ? "checked" : ""} onchange="studioChanToggle('${mount}',${esc(JSON.stringify(cat))},${c.id},this.checked)"> <span class="studio-name" title="${esc(c.name)}">${esc(c.name)}</span></label>
      ${lg ? `<span class="badge info">${lg}</span>` : ""}
      <span class="row" style="margin-left:auto;gap:4px">
        <button class="btn sm" title="Tester cette chaîne" onclick="studioTest('${mount}',${c.id},${esc(JSON.stringify(c.name))})">▶</button>
        <button class="btn sm" ${i <= 0 ? "disabled" : ""} onclick="studioChanMove('${mount}',${esc(JSON.stringify(cat))},${c.id},-1)">↑</button>
        <button class="btn sm" ${i < 0 || i >= order.length - 1 ? "disabled" : ""} onclick="studioChanMove('${mount}',${esc(JSON.stringify(cat))},${c.id},1)">↓</button>
      </span></div>`;
  }).join("") || empty("Aucune chaîne");
}
function studioSelectAll(mount, on) {
  const S = STUDIO[mount]; if (!S) return;
  S.catSel = on ? new Set(S.catOrder) : new Set();
  if (!S.catSel.has(S.active)) S.active = S.catOrder.find(c => S.catSel.has(c)) || "";
  studioRender(mount);
}
function studioCatToggle(mount, name, on) {
  const S = STUDIO[mount]; if (!S) return;
  if (on) S.catSel.add(name); else S.catSel.delete(name);
  if (!S.catSel.has(S.active)) S.active = S.catOrder.find(c => S.catSel.has(c)) || "";
  studioRenderCats(mount); studioRenderChans(mount);
}
function studioCatMove(mount, index, dir) {
  const S = STUDIO[mount]; if (!S) return;
  const j = index + dir; if (j < 0 || j >= S.catOrder.length) return;
  const a = S.catOrder; [a[index], a[j]] = [a[j], a[index]];
  studioRenderCats(mount);
}
function studioSetCat(mount, cat) { const S = STUDIO[mount]; if (!S) return; S.active = cat; studioRenderChans(mount); }
function studioChanToggle(mount, cat, id, on) {
  const S = STUDIO[mount]; if (!S) return;
  const set = S.chanSel[cat] || (S.chanSel[cat] = new Set());
  if (on) set.add(id); else set.delete(id);
  studioRenderChans(mount);
}
function studioChanMove(mount, cat, id, dir) {
  const S = STUDIO[mount]; if (!S) return;
  const order = S.chanOrder[cat] || (S.chanOrder[cat] = []);
  const i = order.indexOf(id); if (i < 0) return;
  const j = i + dir; if (j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  studioRenderChans(mount);
}
async function studioBuild(mount, btn) {
  const S = STUDIO[mount]; if (!S) return;
  const cats = S.catOrder.filter(c => S.catSel.has(c));
  const order = {};
  for (const c of cats) { const sel = S.chanSel[c] || new Set(); order[c] = (S.chanOrder[c] || []).filter(id => sel.has(id)); }
  const name = (($("#" + mount + "-name") || {}).value || "studio").trim() || "studio";
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  const d = await api(S.apiBase + "/build", { method: "POST", body: JSON.stringify({ categories: cats, channel_order: order, name, save: S.canSave, base_url: location.origin }) });
  if (btn) { btn.disabled = false; btn.textContent = "Générer la playlist"; }
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  const out = $("#" + mount + "-out"); if (out) out.textContent = d.content || "";
  const dl = $("#" + mount + "-dl");
  if (dl) { const blob = new Blob([d.content || ""], { type: "audio/x-mpegurl" }); dl.href = URL.createObjectURL(blob); dl.download = name + ".m3u"; dl.classList.remove("hidden"); }
  toast("Playlist générée : " + (d.entries || 0) + " chaînes" + (d.saved ? " · sauvegardée (version)" : ""), "ok");
}
/* sélection courante d'un Studio.
   Une catégorie cochée EN ENTIER part en catégorie (pas en liste d'IDs : le
   catalogue peut dépasser 60 000 chaînes). Seules les catégories partiellement
   cochées envoient leurs chaînes choisies. */
function studioSelection(mount) {
  const S = STUDIO[mount]; if (!S) return { categories: [], channels: [] };
  const cats = []; const chans = [];
  const meta = {}; for (const x of (S.cats || [])) meta[x.name] = x;
  for (const c of S.catOrder) {
    if (!S.catSel.has(c)) continue;
    const list = S.byCat[c] || [];
    const total = Math.max(list.length, (meta[c] && meta[c].count) || 0);
    const sel = S.chanSel[c] || new Set();
    const picked = (S.chanOrder[c] || []).filter(id => sel.has(id));
    if (picked.length >= total) cats.push(c);
    else for (const id of picked) chans.push(id);
  }
  return { categories: cats, channels: chans };
}

/* --- lecteur de test : propre, sans barre de commandes --- */
let SP = { hls: null, mpeg: null };
function studioLoadScript(src) {
  return new Promise((res, rej) => {
    const ex = document.querySelector('script[data-src="' + src + '"]');
    if (ex) {
      if (ex.dataset.loaded === "1") return res();
      ex.addEventListener("load", () => res(), { once: true });
      ex.addEventListener("error", () => rej(new Error("échec chargement " + src)), { once: true });
      return;
    }
    const s = document.createElement("script"); s.src = src; s.async = true; s.dataset.src = src;
    s.onload = () => { s.dataset.loaded = "1"; res(); };
    s.onerror = () => rej(new Error("échec chargement " + src));
    document.head.appendChild(s);
  });
}
function studioStatus(html) { const st = $("#sp-status"); if (st) st.innerHTML = html; }
function studioStopPlayer() {
  try { if (SP.hls) SP.hls.destroy(); if (SP.mpeg) SP.mpeg.destroy(); } catch (e) {}
  if (SP.timer) { clearTimeout(SP.timer); SP.timer = 0; }
  const v = $("#sp-video"); if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} }
  SP = { hls: null, mpeg: null, timer: 0, attempt: 0, url: "", kind: "" };
}
async function studioTest(mount, id, name) {
  const S = STUDIO[mount]; if (!S) return;
  const d = await api(S.apiBase + "/preview?id=" + id);
  if (!d.ok) return toast(d.error || "Flux indisponible", "bad");
  studioPlayer(d.url, d.kind, d.name || name);
}
function studioPlayer(url, kind, name) {
  const html = `<div style="position:relative;background:#000;border-radius:12px;overflow:hidden;min-height:180px">
      <video id="sp-video" playsinline autoplay style="width:100%;max-height:62vh;min-height:180px;display:block;background:#000"></video>
      <div id="sp-status" style="position:absolute;left:10px;top:10px"></div>
    </div>
    <div class="small muted" style="margin-top:8px">${esc(name || "")} · <b>clic</b> = son / lecture-pause · <b>double-clic</b> = plein écran · bascule automatique de source</div>`;
  studioStopPlayer();
  openModal("Test de la chaîne", html, () => { studioStopPlayer(); closeModal(); }, "Fermer", true);
  const mo = new MutationObserver(() => { if ($("#modal").classList.contains("hidden")) { studioStopPlayer(); mo.disconnect(); } });
  try { mo.observe($("#modal"), { attributes: true, attributeFilter: ["class"] }); } catch (e) {}
  studioStart(url, kind);
}
function studioPlay() {
  const v = $("#sp-video"); if (!v) return;
  // Démarrage avec son ; les navigateurs peuvent refuser : on relance en muet
  // puis un clic sur l'image active le son (geste utilisateur).
  v.muted = false;
  const p = v.play();
  if (p && p.catch) p.catch(() => {
    v.muted = true;
    const q = v.play(); if (q && q.catch) q.catch(() => {});
  });
}
function studioWithB(url, b) {
  if (!b) return url;
  return url + (url.indexOf("?") >= 0 ? "&" : "?") + "b=" + b;
}
function studioRetry(reason) {
  const v = $("#sp-video"); if (!v || !SP.url) return;
  if (SP.attempt >= 5) {
    studioStatus('<span class="badge bad">flux indisponible — aucune source ne répond</span>');
    if (SP.timer) { clearTimeout(SP.timer); SP.timer = 0; }
    return;
  }
  SP.attempt++;
  studioStatus('<span class="badge warn">changement de source… ' + SP.attempt + '/5</span>');
  try { if (SP.hls) SP.hls.destroy(); if (SP.mpeg) SP.mpeg.destroy(); } catch (e) {}
  SP.hls = null; SP.mpeg = null;
  try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
  setTimeout(() => { if (SP.url && !$("#modal").classList.contains("hidden")) studioAttach(); }, 400 * SP.attempt);
}
function studioArmWatchdog() {
  const v = $("#sp-video"); if (!v) return;
  if (SP.timer) clearTimeout(SP.timer);
  SP.timer = setTimeout(() => {
    if (!SP.url) return;
    if (v.readyState < 2 || v.currentTime <= 0) studioRetry("délai");
  }, 13000);
}
function studioAttach() {
  const v = $("#sp-video"); if (!v || !SP.url) return;
  const url = studioWithB(SP.url, SP.attempt);
  const kind = SP.kind;
  studioStatus('<span class="badge">connexion…</span>');
  studioArmWatchdog();
  const loaded = () => { if (SP.timer) { clearTimeout(SP.timer); SP.timer = 0; } };
  v.addEventListener("playing", loaded, { once: true });
  if (kind === "hls") {
    if (!window.Hls) {
      studioLoadScript("/vendor/hls.min.js").then(() => studioAttach(), (e) => studioStatus('<span class="badge bad">' + esc(String(e.message || e)) + "</span>"));
      return;
    }
    if (Hls.isSupported()) {
      SP.hls = new Hls({ enableWorker: false, lowLatencyMode: true, backBufferLength: 30 });
      SP.hls.loadSource(url); SP.hls.attachMedia(v);
      SP.hls.on(Hls.Events.MANIFEST_PARSED, () => { studioPlay(); });
      SP.hls.on(Hls.Events.ERROR, (e, data) => { if (data && data.fatal) studioRetry("hls"); });
    } else if (v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = url; studioPlay();
    } else {
      studioStatus('<span class="badge bad">HLS non supporté par ce navigateur</span>');
    }
    return;
  }
  if (!window.mpegts) {
    studioLoadScript("/vendor/mpegts.min.js").then(() => studioAttach(), (e) => studioStatus('<span class="badge bad">' + esc(String(e.message || e)) + "</span>"));
    return;
  }
  if (mpegts.getFeatureList().mseLivePlayback) {
    SP.mpeg = mpegts.createPlayer({ type: "mpegts", isLive: true, url }, {
      enableWorker: false, enableStashBuffer: true, stashInitialSize: 256 * 1024,
      lazyLoad: false, autoCleanupSourceBuffer: true, reuseRedirectedURL: true,
      liveBufferLatencyChasing: true, liveBufferLatencyMaxLatency: 4.0, liveBufferLatencyMinRemain: 0.5
    });
    SP.mpeg.attachMediaElement(v);
    SP.mpeg.on(mpegts.Events.ERROR, () => { if (v.currentTime <= 0) studioRetry("mpegts"); });
    SP.mpeg.load();
    const p = SP.mpeg.play(); if (p && p.catch) p.catch(() => {});
    studioPlay();
  } else {
    v.src = url; studioPlay();
  }
}
async function studioStart(url, kind) {
  const v = $("#sp-video"); if (!v) return;
  studioStopPlayer();
  SP.url = url || ""; SP.kind = kind || "ts"; SP.attempt = 0;
  if (!SP.url) { studioStatus('<span class="badge bad">aucune URL de flux</span>'); return; }
  if (!v.dataset.bound) {
    v.dataset.bound = "1";
    v.addEventListener("click", () => {
      if (v.paused) { v.muted = false; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
      else v.pause();
    });
    v.addEventListener("dblclick", () => { if (v.requestFullscreen) v.requestFullscreen(); });
    v.addEventListener("playing", () => studioStatus('<span class="badge ok">LIVE</span>' + (v.muted ? ' <span class="badge warn">muet — cliquez pour le son</span>' : "")));
    v.addEventListener("waiting", () => studioStatus('<span class="badge warn">tampon…</span>'));
    v.addEventListener("error", () => studioRetry("native"));
  }
  studioAttach();
}

/* ---------- monitoring ---------- */
async function runMonitoringTest(btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Test…'; }
  const d = await api("/api/aggregator/optimize-streams", { method: "POST", body: JSON.stringify({ limit: 40 }) });
  if (btn) { btn.disabled = false; btn.textContent = "▶ Tester maintenant"; }
  toast(d.ok ? ((d.tested || 0) + " flux testés") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadMonitoring();
}
async function loadMonitoring() {
  const k = $("#mon-kpis"); k.innerHTML = "";
  const d = await api("/api/monitoring");
  if (!d.ok) { $("#mon-tests").innerHTML = empty(d.error); return; }
  const total = (d.tests || []).length;
  const okN = (d.byStatus || []).filter(x => /working|ok/i.test(x.status)).reduce((a, x) => a + x.n, 0);
  const srcLabel = d.source === "stream_speed" ? "Moteur de vitesse" : "Tests manuels";
  k.innerHTML = kpi("Tests récents", total, srcLabel) + kpi("OK", okN, "") + kpi("Débit moyen (24h)", Math.round(d.avg.kbps || 0) + " kb/s", "") + kpi("Latence moyenne", Math.round(d.avg.ms || 0) + " ms", "");
  $("#mon-tests").innerHTML = (d.tests || []).length ? `<table><thead><tr><th>Statut</th><th>Débit</th><th>Latence</th><th>URL</th><th>Quand</th></tr></thead><tbody>` +
    d.tests.map(t => `<tr><td>${statusBadge(t.status)}</td><td>${t.kbps || 0} kb/s</td><td>${t.total_ms || 0} ms</td><td class="tr" title="${esc(t.url)}">${esc((t.url || "").slice(0, 55))}</td><td class="small muted">${ago(t.ts)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun test enregistré");
  $("#mon-servers").innerHTML = (d.servers || []).length ? d.servers.map(s => `<div class="list-row"><span>${statusBadge(s.last_status)}</span><strong>${esc(s.name)}</strong><span class="small muted" style="margin-left:auto">${s.latency_ms || 0} ms · ${s.fails || 0} échecs</span></div>`).join("") : empty("Aucun serveur");
  $("#mon-maint").innerHTML = (d.maintenance || []).length ? `<table><thead><tr><th>Type</th><th>Statut</th><th>Traité</th><th>Fin</th></tr></thead><tbody>` +
    d.maintenance.map(m => `<tr><td>${esc(m.kind)}</td><td>${statusBadge(m.status)}</td><td>${m.processed || 0}</td><td class="small muted">${fmt(m.finished)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune maintenance");
}

/* ---------- maintenance ---------- */
async function loadAudit() {
  const sum = $("#audit-sum"), list = $("#audit-list");
  if (sum) sum.innerHTML = skel(2);
  const d = await api("/api/audit");
  if (!d.ok) { if (sum) sum.innerHTML = empty(d.error); return; }
  const s = d.summary || {};
  if (sum) sum.innerHTML = kpi("Audités", s.audited) + kpi("Sans audio (vivants)", s.no_audio_alive, null, true) + kpi("Sans vidéo", s.no_video) + kpi("HEVC", s.hevc) + kpi("H264", s.h264);
  if (list) list.innerHTML = (d.no_audio || []).length ? `<table><thead><tr><th>Chaîne</th><th>Hôte</th><th>Vidéo</th><th>URL</th></tr></thead><tbody>` +
    d.no_audio.map(x => `<tr><td>${esc(x.name || ("#" + (x.channel_id || "?")))}</td><td class="small">${esc(x.host)}</td><td>${badge(x.video || "—")}</td><td class="small muted tr" title="${esc(x.url)}">${esc((x.url || "").slice(0, 60))}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun flux sans audio détecté");
}
async function auditScan() {
  toast("Scan qualité en cours…");
  const d = await api("/api/audit/scan?limit=20");
  toast(d.ok ? `Testés : ${d.tested} · sans audio : ${d.no_audio} · HEVC : ${d.hevc}` : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  loadAudit();
}
async function namesClean() {
  const d = await api("/api/names/autoclean?limit=300");
  toast(d.ok ? `Noms nettoyés : ${d.cleaned}` : (d.error || "Erreur"), d.ok ? "ok" : "bad");
}

async function loadMaint() {
  loadAudit();
  const el = $("#maint"); el.innerHTML = skel();
  const d = await api("/api/iptv/maintenance");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  el.innerHTML = (d.logs || []).length ? `<table><thead><tr><th>ID</th><th>Type</th><th>Statut</th><th>Traité</th><th>Début</th><th>Fin</th></tr></thead><tbody>` +
    d.logs.map(l => `<tr><td>${l.id}</td><td>${esc(l.kind)}</td><td>${statusBadge(l.status)}</td><td>${l.processed || 0}</td><td class="small muted">${fmt(l.started)}</td><td class="small muted">${fmt(l.finished)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun cycle");
}
async function runMaintenance() { const d = await api("/api/iptv/maintenance", { method: "POST", body: "{}" }); toast(d.ok ? "Cycle programmé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadMaint(); }

/* ---------- logs ---------- */
async function loadLogs() {
  const el = $("#logs"); el.innerHTML = skel();
  const [m, a] = await Promise.all([api("/api/iptv/maintenance"), api("/api/admin/logs")]);
  el.innerHTML = (m.ok && (m.logs || []).length) ? `<table><thead><tr><th>ID</th><th>Type</th><th>Statut</th><th>Début</th><th>Fin</th><th>Note</th></tr></thead><tbody>` +
    m.logs.map(l => `<tr><td>${l.id}</td><td>${esc(l.kind)}</td><td>${statusBadge(l.status)}</td><td class="small muted">${fmt(l.started)}</td><td class="small muted">${fmt(l.finished)}</td><td class="small">${esc(l.note || "")}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun journal de maintenance");
  const au = $("#audit");
  au.innerHTML = (a.ok && (a.logs || []).length) ? `<table><thead><tr><th>Quand</th><th>Admin</th><th>Action</th><th>Détail</th></tr></thead><tbody>` +
    a.logs.map(l => `<tr><td class="small muted">${fmt(l.ts)}</td><td>${esc(l.email || l.user_id)}</td><td>${badge(l.action)}</td><td class="small">${esc(l.detail)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune action enregistrée");
}

/* ---------- AI ---------- */
async function loadAI() {
  const d = await api("/api/ai/config");
  if (!d.ok) { $("#ai-status").textContent = d.error || "erreur"; return; }
  $("#ai-enabled").checked = !!d.enabled; $("#ai-base").value = d.base || ""; if ($("#ai-path")) $("#ai-path").value = d.path || "/chat/completions";
  $("#ai-status").textContent = "Clé configurée : " + (d.has_key ? "oui" : "non") + " · dernier test : " + (d.last_test ? fmt(d.last_test) : "—") + " · statut : " + (d.last_status || "—");
  loadModels(true, d.model);
}
async function loadModels(keep, want) {
  const d = await api("/api/ai/models");
  if (!d.ok) { $("#ai-status").textContent = "Modèles : " + (d.error || "échec"); return; }
  const sel = $("#ai-model"), cur = sel.value; sel.innerHTML = "";
  (d.models || []).forEach(m => {
    const id = (typeof m === "string") ? m : (m.id || m.name || "");
    if (!id) return;
    const o = document.createElement("option"); o.value = id; o.textContent = id; sel.appendChild(o);
  });
  const target = want || (keep ? cur : "");
  if (target) sel.value = target;
  if (!sel.value && sel.options.length) sel.value = sel.options[0].value;
}
function toggleKey() {
  const i = $("#ai-key"); i.type = i.type === "password" ? "text" : "password";
}
async function saveAI() {
  let model = $("#ai-model").value;
  if (!model || model === "undefined") model = "deepseek-v4.1-flash:free";
  const base = normalizeBase($("#ai-base").value.trim());
  $("#ai-base").value = base;
  const path = ($("#ai-path") && $("#ai-path").value.trim()) || "/chat/completions";
  const body = { enabled: $("#ai-enabled").checked, base, model, path };
  const k = $("#ai-key").value.trim(); if (k) body.key = k;
  const d = await api("/api/ai/config", { method: "POST", body: JSON.stringify(body) });
  if (d.ok) {
    $("#ai-key").value = "";                    // on ne vide la clé qu'en cas de succès
    toast(k ? "Clé + configuration enregistrées" : "Configuration enregistrée", "ok");
    loadAI();                                   // recharge le statut (base normalisée, clé présente)
  } else {
    toast(d.error || "Erreur", "bad");
    $("#ai-status").textContent = "Erreur d'enregistrement : " + (d.error || "inconnue") + " (la clé saisie est conservée)";
  }
}
function normalizeBase(b) {
  b = String(b || "").trim().replace(/\/(chat\/completions|responses|completions)\/?$/i, "").replace(/\/+$/, "");
  if (!/\/v\d+$/i.test(b)) b += "/v1";
  return b;
}
async function testAI() {
  $("#ai-status").textContent = "Test en cours…";
  const d = await api("/api/ai/test", { method: "POST", body: JSON.stringify({ model: $("#ai-model").value }) });
  if (d.ok) {
    $("#ai-status").innerHTML = "✅ OK · base <code>" + esc(normalizeBase($("#ai-base").value)) + "</code> · endpoint <code>" + esc(d.url || "/chat/completions") + "</code>" + (d.reply ? (" · réponse : " + esc(d.reply)) : "");
  } else {
    const hint = d.http === 429 ? " 💡 La base est correcte ; c'est une limite temporaire du fournisseur." : (d.http === 404 ? " 💡 Vérifie la base (finir par /v1) et le chemin." : "");
    $("#ai-status").innerHTML = "❌ Échec " + esc(d.status || "") + (d.url ? (" · testé : <code>" + esc(d.base || "") + "</code> + <code>" + esc(d.path || "") + "</code>") : "") + (d.attempts ? (" · essais : " + d.attempts) : "") + " : " + esc(d.error || "échec") + esc(hint);
  }
  toast(d.ok ? "Connexion IA OK" : "Échec de connexion IA", d.ok ? "ok" : "bad");
}

/* ---------- profil ---------- */
async function loadProfile() {
  const me = await api("/api/auth/me");
  if (!me.ok || !me.user) { toast(me.error || "Non connecté", "bad"); return; }
  const u = me.user;
  $("#pf-info").innerHTML = `<div class="kv"><span>Email</span><b>${esc(u.email || "—")}</b></div>
    <div class="kv"><span>Rôle</span><b>${esc(u.role || "—")}</b></div>
    <div class="kv"><span>Nom</span><b>${esc(u.name || "—")}</b></div>
    <div class="kv"><span>Créé le</span><b>${fmt(u.created_at)}</b></div>`;
  $("#pf-name").value = u.name || "";
  if ($("#pf-phone")) $("#pf-phone").value = u.phone || "";
  if ($("#pf-location")) $("#pf-location").value = u.location || "";
  if ($("#pf-whatsapp")) $("#pf-whatsapp").value = u.whatsapp || "";
  $("#pf-session").innerHTML =
    `<div class="kv"><span>Session</span><b>${ACCESS ? "active" : "—"}</b></div>
     <div class="kv"><span>API</span><b>${esc(API)}</b></div>
     <div class="kv"><span>Jeton</span><b>${ACCESS ? "présent (local)" : "—"}</b></div>`;
}
async function saveProfileName() {
  const body = { name: $("#pf-name").value.trim() };
  if ($("#pf-phone")) body.phone = $("#pf-phone").value.trim();
  if ($("#pf-location")) body.location = $("#pf-location").value.trim();
  if ($("#pf-whatsapp")) body.whatsapp = $("#pf-whatsapp").value.trim();
  const d = await api("/api/profile", { method: "POST", body: JSON.stringify(body) });
  if (d.ok && ME) { ME.name = d.name; ME.phone = d.phone; ME.location = d.location; ME.whatsapp = d.whatsapp; }
  toast(d.ok ? "Nom enregistré" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  if (d.ok && ME) { ME.name = d.name; }
  loadProfile();
}
async function saveProfilePassword() {
  const cur = $("#pf-cur").value, nw = $("#pf-new").value, cf = $("#pf-conf").value;
  const msg = $("#pf-msg");
  if (!cur || !nw) { msg.style.color = "var(--bad)"; msg.textContent = "Renseigne les deux champs."; return; }
  if (nw !== cf) { msg.style.color = "var(--bad)"; msg.textContent = "Les deux nouveaux mots de passe ne correspondent pas."; return; }
  const d = await api("/api/profile/password", { method: "POST", body: JSON.stringify({ current: cur, password: nw }) });
  msg.style.color = d.ok ? "var(--ok,#27D47B)" : "var(--bad)";
  msg.textContent = d.ok ? "Mot de passe changé ✅" : (d.error || "Échec");
  if (d.ok) { $("#pf-cur").value = ""; $("#pf-new").value = ""; $("#pf-conf").value = ""; }
}

/* ---------- agents ---------- */
async function loadAgents() {
  const el = $("#agents"); el.innerHTML = skel();
  const d = await api("/api/agents");
  if (!d.ok) { el.innerHTML = empty(d.error || "erreur"); return; }
  const runs = {}; (d.runs || []).forEach(r => runs[r.agent] = r);
  el.innerHTML = `<table><thead><tr><th>Agent</th><th>Mode</th><th>Dernier run</th><th>Résultats</th><th></th></tr></thead><tbody>` +
    (d.agents || []).map(a => { const r = runs[a.id] || {}; return `<tr><td><strong>${esc(a.name || a.id)}</strong></td><td><select onchange="agentCfg('${a.id}','mode',this.value)">${["monitor", "assisted", "autonomous"].map(m => `<option ${a.mode === m ? "selected" : ""}>${m}</option>`).join("")}</select></td><td class="small muted">${a.last_run ? fmt(a.last_run) : "—"}</td><td class="small">${r.ok || 0} ok / ${r.err || 0} err</td><td class="r nowrap"><button class="btn sm primary" onclick="runAgent('${a.id}')">▶</button> <button class="btn sm" onclick="agentCfg('${a.id}','enabled',${a.enabled ? 0 : 1})">${a.enabled ? "Désactiver" : "Activer"}</button></td></tr>`; }).join("") + `</tbody></table>`;
  $("#agentsum").textContent = "Approbations en attente : " + (d.pending || 0);
  loadApprovals(); loadAgentLogs();
}
async function runAgent(id) { $("#agentsum").textContent = "Exécution de " + id + "…"; const d = await api("/api/agents/run", { method: "POST", body: JSON.stringify({ agent: id }) }); toast(d.ok ? (id + " → " + d.status) : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadAgents(); }
async function agentCfg(id, field, val) { const b = { agent: id }; b[field] = val; await api("/api/agents/config", { method: "POST", body: JSON.stringify(b) }); loadAgents(); }
async function loadApprovals() {
  const d = await api("/api/agents/approvals"); if (!d.ok) return;
  const pend = (d.approvals || []).filter(a => a.status === "pending");
  $("#approvals").innerHTML = pend.length ? pend.map(a => `<div class="alert"><div><div class="t">${esc(a.agent)} · ${esc(a.kind)}</div><div class="small muted">${esc((a.payload || "").slice(0, 140))}</div><div class="row" style="margin-top:8px"><button class="btn sm primary" onclick="approve(${a.id},'approved')">Approuver</button><button class="btn sm danger" onclick="approve(${a.id},'rejected')">Rejeter</button></div></div></div>`).join("") : empty("Aucune approbation");
}
async function approve(id, status) { await api("/api/agents/approve", { method: "POST", body: JSON.stringify({ id, status }) }); toast("Approbation " + status, "ok"); loadAgents(); }
async function loadAgentLogs() { const d = await api("/api/agents/logs"); if (!d.ok) return; $("#agentlogs").innerHTML = (d.logs || []).slice(0, 30).map(l => `<div style="padding:4px 0;border-bottom:1px solid var(--line)"><span class="muted small">${new Date(l.ts * 1000).toLocaleTimeString()}</span> <strong>${esc(l.agent)}</strong> — ${esc(l.message)}</div>`).join("") || empty("Aucun log"); }

/* ---------- activation ---------- */
function applyRole() {
  const role = (ME && ME.role) || "user";
  const admin = role === "admin" || role === "owner";
  const reseller = role === "reseller";
  const show = (t, on) => { const a = document.querySelector('.navlink[data-tab="' + t + '"]'); if (a) a.classList.toggle("hidden", !on); };
  const nw = document.querySelector(".notif-wrap"); if (nw) nw.classList.toggle("hidden", !admin);
  const lw = document.querySelector(".lang-wrap"); if (lw) lw.classList.remove("hidden");
  const gname = g => { if (!g.dataset.lblFr) g.dataset.lblFr = g.textContent.trim(); return g.dataset.lblFr; };
  show("finance", admin); show("resellers", admin); show("reseller", admin || reseller); show("store", reseller && !admin);
  const groups = document.querySelectorAll(".side-group");
  groups.forEach(g => { const n = gname(g); if (n === "Business") g.classList.toggle("hidden", !admin && !reseller); });
  if (reseller) {
    document.querySelectorAll(".navlink").forEach(a => { const t = a.dataset.tab; if (t !== "reseller" && t !== "store" && t !== "profile") a.classList.add("hidden"); });
    groups.forEach(g => { const n = gname(g); if (n !== "" && n !== "Business" && n !== "Système") g.classList.add("hidden"); });
  }
}

/* ---------- finance ---------- */
const FIN_FIELDS = [["fin_currency","Devise"],["fin_vps_month","VPS / mois"],["fin_vps_count","Nombre de VPS"],["fin_domain_year","Domaine / an"],["fin_provider_month","Fournisseur IPTV / mois"],["fin_other_month","Autres coûts / mois"],["fin_slots","Capacité clients"],["fin_margin_pct","Marge visée %"],["fin_wholesale_pct","Remise reseller %"],["fin_pro_pct","Supplément Pro %"],["fin_domain","Domaine"]];
async function loadFinance() {
  const f = $("#fin-form"), t = $("#fin-table"), a = $("#fin-agent");
  if (f) f.innerHTML = skel(4); if (a) a.innerHTML = skel(2);
  const [c, p] = await Promise.all([api("/api/finance/config"), api("/api/finance/pricing")]);
  if (!c.ok) { if (f) f.innerHTML = empty(c.error); return; }
  const cfg = c.config || {};
  if (f) f.innerHTML = FIN_FIELDS.map(([k, label]) => `<label class="f">${label}</label><input id="fin-${k}" value="${esc(cfg[k] ?? "")}">`).join("");
  renderFinPricing(p || {});
}
function renderFinPricing(d) {
  const t = $("#fin-table"), a = $("#fin-agent");
  if (!d.rows) { if (t) t.innerHTML = empty(d.error || "Indisponible"); return; }
  const cur = d.currency || "";
  if (t) t.innerHTML = `<table><thead><tr><th>Durée</th><th>Prix public Standard</th><th>Prix public Pro</th><th>Prix de gros</th><th>Gros Pro</th><th>Marge reseller</th><th>Coût</th></tr></thead><tbody>` +
    d.rows.map(r => `<tr><td><b>${esc(r.label)}</b></td><td>${r.standard} ${cur}</td><td>${r.pro} ${cur}</td><td>${r.wholesale} ${cur}</td><td>${r.wholesale_pro} ${cur}</td><td><b>${r.margin} / ${r.margin_pro} ${cur}</b></td><td class="muted">${r.cost} ${cur}</td></tr>`).join("") + `</tbody></table>`;
  if (a) a.innerHTML = kpi("Coût infra / mois", (d.monthly_cost || 0) + " " + cur) + kpi("Coût / client / mois", (d.cost_per_slot_month || 0) + " " + cur) + kpi("Jour", (d.per_day || 0) + " " + cur, null, true) +
    `<div class="list-row"><span>VPS conseillé</span><strong>${esc(d.vps ? d.vps.config : "—")}</strong></div>` +
    `<div class="list-row"><span>Bande passante</span><strong>${esc(d.vps ? d.vps.bandwidth : "—")}</strong></div>` +
    `<div class="list-row"><span>Codes/mois pour rentabiliser</span><strong>${d.break_even_codes_month || 0}</strong></div>` +
    `<p class="hint" style="margin-top:8px">${esc(d.agent || "")}</p>`;
}
async function saveFinance() {
  const body = {}; FIN_FIELDS.forEach(([k]) => { const el = $("#fin-" + k); if (el) body[k] = el.value; });
  const d = await api("/api/finance/config", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Tarifs enregistrés" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadFinance();
}

/* ---------- resellers (admin) ---------- */
let RESELLERS = [];
async function loadResellers() {
  const el = $("#rs-list"); if (!el) return; el.innerHTML = skel(3);
  const [d, dash] = await Promise.all([api("/api/resellers"), api("/api/reseller/dashboard")]);
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  RESELLERS = d.resellers || [];
  const t = dash.ok && dash.totals ? dash.totals : {};
  const sum = $("#rs-dash");
  if (sum) sum.innerHTML = kpi("Resellers", RESELLERS.length) + kpi("Crédit en circulation", (t.credit || 0) + " DZD") +
    kpi("Total vendu (public)", (t.public || 0) + " DZD", null, true) + kpi("Total encaissé (gros)", (t.wholesale || 0) + " DZD") + kpi("Ventes", t.sales || 0);
  el.innerHTML = RESELLERS.length ? `<table><thead><tr><th>ID</th><th>Email</th><th>Nom / Société</th><th>Contact</th><th>Localisation</th><th>Statut annuaire</th><th>Crédit</th><th>Ventes</th><th>Vendu (public)</th><th>Encaissé (gros)</th><th></th></tr></thead><tbody>` +
    RESELLERS.map(r => `<tr><td>${r.id}</td><td class="small">${esc(r.email)}</td><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.business_name || "")}</div></td><td class="small">${esc(r.phone || "—")}<br>${esc(r.whatsapp || "")}</td><td class="small">${esc([r.city, r.country].filter(Boolean).join(", ") || r.location || "—")}</td>
      <td class="small">${r.active ? badge("Actif", "ok") : badge("Inactif", "bad")} ${r.authorized ? badge("Agréé", "ok") : badge("Non agréé", "warn")} ${r.available ? badge("Dispo", "ok") : badge("Indispo", "warn")}</td>
      <td><b>${r.credit} DZD</b></td><td>${r.sales}</td><td>${r.public_total} DZD</td><td>${r.wholesale_total} DZD</td>
      <td class="r nowrap"><button class="btn sm" onclick="editReseller(${r.id})">Modifier</button> <button class="btn sm primary" onclick="creditReseller(${r.id})">＋ Crédit</button> <button class="btn sm danger" onclick="deleteReseller(${r.id})">Suppr.</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucun reseller");
  loadContacts();
  loadStoreAdmin();
}
function editReseller(id) {
  const r = RESELLERS.find(x => x.id === id);
  if (!r) return toast("Revendeur introuvable", "bad");
  const soc = r.social && typeof r.social === "object" ? r.social : {};
  const v = (x) => esc(x == null ? "" : x);
  const chk = (x) => x ? "checked" : "";
  const slug = r.shop_slug || "";
  const html = `<div class="grid cols-2">
    <div><label class="f">Lien boutique (slug)</label><input id="er-slug" value="${v(slug)}" placeholder="nom-de-la-boutique" oninput="document.getElementById('er-slug-prev').textContent=this.value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')"><div class="small muted" style="margin-top:4px">https://dilantv.github.io/<b id="er-slug-prev">${v(slug)}</b></div></div>
    <div><label class="f">Nom affiché</label><input id="er-name" value="${v(r.name)}"></div>
    <div><label class="f">Nom commercial / société</label><input id="er-biz" value="${v(r.business_name)}"></div>
    <div><label class="f">Téléphone</label><input id="er-phone" value="${v(r.phone)}"></div>
    <div><label class="f">WhatsApp (numéro ou lien)</label><input id="er-wa" value="${v(r.whatsapp)}"></div>
    <div><label class="f">Pays</label><input id="er-country" value="${v(r.country)}" placeholder="Algérie"></div>
    <div><label class="f">Ville</label><input id="er-city" value="${v(r.city)}" placeholder="Alger"></div>
    <div><label class="f">Adresse</label><input id="er-address" value="${v(r.address)}"></div>
    <div><label class="f">URL du logo</label><input id="er-logo" value="${v(r.logo)}" placeholder="https://…/logo.png"></div>
    <div><label class="f">Lien Google Maps</label><input id="er-maps" value="${v(r.maps_url)}" placeholder="https://maps.google.com/…"></div>
    <div><label class="f">Horaires d'ouverture</label><input id="er-hours" value="${v(r.opening_hours)}" placeholder="Sam–Jeu 09:00–18:00"></div>
    <div><label class="f">Latitude</label><input id="er-lat" type="number" step="0.000001" value="${v(r.latitude)}"></div>
    <div><label class="f">Longitude</label><input id="er-lng" type="number" step="0.000001" value="${v(r.longitude)}"></div>
    <div><label class="f">Site web</label><input id="er-web" value="${v(r.website)}" placeholder="https://…"></div>
    <div><label class="f">Facebook</label><input id="er-fb" value="${v(soc.facebook)}"></div>
    <div><label class="f">Instagram</label><input id="er-ig" value="${v(soc.instagram)}"></div>
    <div><label class="f">Telegram</label><input id="er-tg" value="${v(soc.telegram)}"></div>
    <div><label class="f">YouTube</label><input id="er-yt" value="${v(soc.youtube)}"></div>
    <div><label class="f">Nouveau mot de passe (optionnel)</label><input id="er-pass" type="password" placeholder="Laisser vide pour conserver"></div>
  </div>
  <label class="f">Description</label><textarea id="er-desc" rows="2">${esc(r.description || "")}</textarea>
  <div class="row" style="margin-top:10px;gap:16px;flex-wrap:wrap">
    <label class="check"><input type="checkbox" id="er-avail" ${chk(r.available)}> Disponible</label>
    <label class="check"><input type="checkbox" id="er-auth" ${chk(r.authorized)}> Revendeur agréé</label>
    <label class="check"><input type="checkbox" id="er-active" ${chk(r.active)}> Visible dans l'annuaire</label>
  </div>`;
  openModal("Modifier le revendeur #" + id, html, async () => { await saveReseller(id); }, "Enregistrer");
}
async function saveReseller(id) {
  const social = {};
  [["facebook", "#er-fb"], ["instagram", "#er-ig"], ["telegram", "#er-tg"], ["youtube", "#er-yt"]].forEach(([k, sel]) => { const val = $(sel).value.trim(); if (val) social[k] = val; });
  const body = {
    name: $("#er-name").value.trim(), businessName: $("#er-biz").value.trim(),
    phone: $("#er-phone").value.trim(), whatsapp: $("#er-wa").value.trim(),
    country: $("#er-country").value.trim(), city: $("#er-city").value.trim(), address: $("#er-address").value.trim(),
    logo: $("#er-logo").value.trim(), mapsUrl: $("#er-maps").value.trim(), openingHours: $("#er-hours").value.trim(),
    latitude: parseFloat($("#er-lat").value || "0") || 0, longitude: parseFloat($("#er-lng").value || "0") || 0,
    website: $("#er-web").value.trim(), social, description: $("#er-desc").value.trim(),
    shopSlug: $("#er-slug").value.trim(),
    available: $("#er-avail").checked ? 1 : 0, authorized: $("#er-auth").checked ? 1 : 0, active: $("#er-active").checked ? 1 : 0
  };
  const pw = $("#er-pass").value; if (pw) body.password = pw;
  const d = await api("/api/resellers/" + id, { method: "PUT", body: JSON.stringify(body) });
  toast(d.ok ? "Revendeur enregistré" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) { closeModal(); loadResellers(); }
}
function deleteReseller(id) {
  const r = RESELLERS.find(x => x.id === id);
  confirmBox("Supprimer définitivement le revendeur « " + (r ? r.name : ("#" + id)) + " » ? Son compte de connexion sera supprimé.", async () => {
    const d = await api("/api/resellers/" + id, { method: "DELETE" });
    toast(d.ok ? "Revendeur supprimé" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
    closeModal(); loadResellers();
  });
}
function creditReseller(id) {
  openModal("Recharger le crédit", `<label class="f">Montant à ajouter (DZD)</label><input id="cr-amount" type="number" value="1000"><label class="f">Note</label><input id="cr-note" value="recharge">`, async () => {
    const d = await api("/api/reseller/credit", { method: "POST", body: JSON.stringify({ user_id: id, amount: parseFloat($("#cr-amount").value || "0"), mode: "add", note: $("#cr-note").value }) });
    toast(d.ok ? ("Crédit : " + d.credit + " DZD") : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadResellers();
  }, "Ajouter");
}
async function loadContacts() {
  const d = await api("/api/contacts"); if (!d.ok) return; const c = d.contacts || {};
  if ($("#ct-email")) $("#ct-email").value = c.contact_email || "";
  if ($("#ct-phone")) $("#ct-phone").value = c.contact_phone || "";
  if ($("#ct-whatsapp")) $("#ct-whatsapp").value = c.contact_whatsapp || "";
  if ($("#ct-telegram")) $("#ct-telegram").value = c.contact_telegram || "";
}
async function saveContacts() {
  const body = { contact_email: $("#ct-email").value.trim(), contact_phone: $("#ct-phone").value.trim(), contact_whatsapp: $("#ct-whatsapp").value.trim(), contact_telegram: $("#ct-telegram").value.trim() };
  const d = await api("/api/contacts", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Contacts enregistrés" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
}
async function createReseller() {
  const body = { email: $("#rs-email").value.trim(), password: $("#rs-pass").value, name: $("#rs-name").value.trim() };
  if (!body.email || !body.password) return toast("Email et mot de passe requis", "bad");
  const d = await api("/api/resellers", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Reseller créé (#" + d.id + ") — complète sa fiche annuaire" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) { $("#rs-email").value = ""; $("#rs-pass").value = ""; $("#rs-name").value = ""; loadResellers(); }
}

/* ---------- espace revendeur ---------- */
let RSV_PRICE = null;
let RSV_SEC = "overview";
function rsvGo(sec, noTop) {
  if (!sec) sec = "overview";
  RSV_SEC = sec;
  $$("#rsv-subnav [data-rsec]").forEach(b => {
    const on = b.dataset.rsec === sec;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  $$("#tab-reseller .rsv-sec").forEach(secEl => secEl.classList.toggle("hidden", secEl.dataset.rsec !== sec));
  if (!noTop) {
    const tab = $("#tab-reseller");
    if (tab) { try { window.scrollTo({ top: Math.max(0, tab.offsetTop - 70), behavior: "smooth" }); } catch (e) { tab.scrollIntoView(); } }
  }
}
function rsvInitTabs() {
  $$("#rsv-subnav [data-rsec]").forEach(b => { if (!b.dataset.bound) { b.dataset.bound = "1"; b.onclick = () => rsvGo(b.dataset.rsec); } });
  rsvGo(RSV_SEC || "overview", true);
}
async function loadResellerSpace() {
  rsvInitTabs();
  const d = await api("/api/reseller/pricing");
  RSV_PRICE = d.ok ? d.pricing : null;
  restoreResellerCard();
  loadResellerDashboard(); loadResellerClients(); loadResellerApp(); loadResellerWallet();
  loadResellerCinema();
  if ($("#studio-reseller")) studioLoad("studio-reseller", "/api/reseller/studio");
}
/* Bandeau « À la une » + nouveautés du panneau revendeur (même style player TV). */
async function loadResellerCinema() {
  const hero = $("#rsv-hero"), row = $("#rsv-new"), meta = $("#rsv-new-meta");
  if (!hero && !row) return;
  let d;
  try { d = await api("/api/reseller/highlights"); } catch (e) { d = { ok: false }; }
  const movies = (d && d.ok && d.movies) ? d.movies : [];
  const yearOf = (m) => { const y = Number(m && m.year) || 0; if (y) return String(y); const t = /\((\d{4})\)/.exec((m && m.name) || ""); return t ? t[1] : ""; };
  const safeImg = (u) => String(u || "").replace(/['"\\\n\r<>]/g, "");
  const heroM = movies[0] || null;
  if (hero) {
    if (!heroM) { hero.innerHTML = empty("Aucun film à la une"); }
    else {
      const y = yearOf(heroM);
      hero.innerHTML = `
        <div class="tv-hero-bg" style="background-image:url('${safeImg(heroM.logo)}')"></div>
        <div class="tv-hero-scrim"></div>
        <div class="tv-hero-body">
          <span class="badge info">À LA UNE</span>
          <h2>${esc(heroM.name)}</h2>
          <div class="small muted">${esc(heroM.category || "")}${y ? " · " + y : ""}</div>
          <div class="row" style="margin-top:14px">
            <button class="btn primary" onclick="rsvScrollTo('#studio-reseller')">▶ Composer une playlist</button>
            <button class="btn" onclick="rsvScrollTo('#rsv-clients')">Mes clients</button>
          </div>
        </div>`;
    }
  }
  if (row) {
    const list = movies.slice(1, 13);
    row.innerHTML = list.length ? list.map(m => {
      const y = yearOf(m);
      return `<div class="tv-poster tv-poster-static" title="${esc(m.name)}">
        <span class="tv-poster-img" style="background-image:url('${safeImg(m.logo)}')"></span>
        <span class="tv-poster-name">${esc(m.name)}</span>
        <span class="tv-poster-meta">${y}</span></div>`;
    }).join("") : empty("Aucun film");
    if (meta) meta.textContent = (d && d.total) ? (d.total + " films · du plus récent au plus ancien") : "";
  }
}
function rsvScrollTo(sel) {
  const el = $(sel); if (!el) return;
  const sec = el.closest ? el.closest(".rsv-sec") : null;
  if (sec && sec.dataset.rsec) rsvGo(sec.dataset.rsec, true);
  setTimeout(() => { try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {} }, 60);
}
function restoreResellerCard() {
  const el = $("#rsv-card"); if (!el) return;
  try {
    const raw = localStorage.getItem("dt_rsv_card");
    if (raw) { const d = JSON.parse(raw); if (d && d.code) { rsvCard(d, false); return; } }
  } catch (e) {}
  el.innerHTML = `<p class="hint">${esc(t('res.noCard'))}</p>`;
}
async function loadResellerApp() {
  const el = $("#rsv-app"); if (!el) return; el.innerHTML = skel(2);
  const d = await api("/api/reseller/app");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const a = d.app || {};
  el.innerHTML = `<div class="list-row"><span>${esc(t('res.version'))}</span><b>${esc(a.version || "")} (code ${a.code || 0})</b></div>
    <div class="list-row"><span>${esc(t('res.apk'))}</span><a class="btn sm primary" href="${esc(a.apk || "")}" target="_blank" rel="noopener">${esc(t('res.downloadShare'))}</a></div>
    <div class="list-row"><span>SHA1</span><code class="small">${esc(a.sha1 || "")}</code><button class="btn sm" onclick="copyTxt('${esc(a.apk || "")}')">⧉ lien</button></div>
    <div class="small muted" style="margin-top:8px">${esc(t('res.standardFeatures'))} : ${esc((a.standard_features || []).join(" · "))}</div>
    <div class="small muted">${esc(t('res.proFeatures'))} : ${esc((a.pro_features || []).join(" · "))}</div>
    <p class="hint" style="margin-top:6px">${esc(t('res.appHint'))}</p>`;
}
let RSV_DASH = null;
async function loadResellerDashboard() {
  const el = $("#rsv-dash"); if (!el) return; el.innerHTML = skel(2);
  const d = await api("/api/reseller/dashboard");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  RSV_DASH = d;
  const s = d.stats || {};
  el.innerHTML = kpi(t("res.creditLeft"), (s.credit || 0) + " DZD", t("res.creditForAccess"), true) +
    kpi(t("res.sales"), s.sales_count || 0) + kpi(t("res.totalBought"), (s.wholesale_total || 0) + " DZD") +
    kpi(t("res.margin"), (s.margin_total || 0) + " DZD") +
    `<p class="hint" style="margin-top:8px">${(s.credit || 0) > 0 ? esc(t("res.creditOk")) : esc((d.contacts && d.contacts.message) || t("res.creditNone"))}</p>`;
  renderContacts(d.contacts);
  renderResellerIdentity(d);
}
function renderResellerIdentity(d) {
  const el = $("#rsv-idcard"); if (!el) return;
  const s = (d && d.stats) || {};
  const me = ME || {};
  el.innerHTML = `<div style="background:linear-gradient(135deg,rgba(15,64,107,.96),rgba(18,66,114,.9) 45%,rgba(34,211,238,.62));color:#eafff5;border-radius:16px;padding:18px;border:1px solid rgba(120,180,255,.35);box-shadow:0 18px 48px rgba(2,8,24,.5),inset 0 1px 0 rgba(255,255,255,.12);-webkit-backdrop-filter:blur(14px) saturate(140%);backdrop-filter:blur(14px) saturate(140%)">
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="letter-spacing:1px">DilanTV · RESELLER</b><span class="badge ok">${esc(me.role || "reseller")}</span></div>
      <div style="margin-top:10px;font-size:15px"><b>${esc(me.name || me.email || "")}</b></div>
      <div style="font-size:11px;opacity:.85">${esc(me.email || "")} · ID #${esc(me.id || "")}</div>
      <div style="font-size:11px;opacity:.9;margin-top:6px">${me.phone ? "📞 " + esc(me.phone) : ""} ${me.location ? " · 📍 " + esc(me.location) : ""} ${me.whatsapp ? " · 💬 " + esc(me.whatsapp) : ""}</div>
      <div style="display:flex;gap:18px;margin-top:12px;font-size:12px">
        <div><div style="opacity:.75">${esc(t('res.credit'))}</div><b>${s.credit || 0} DZD</b></div>
        <div><div style="opacity:.75">${esc(t('res.sales'))}</div><b>${s.sales_count || 0}</b></div>
        <div><div style="opacity:.75">${esc(t('res.marginLabel'))}</div><b>${s.margin_total || 0} DZD</b></div>
      </div>
    </div>
    <div class="row" style="margin-top:10px">
      <button class="btn sm" onclick="copyTxt('${esc(me.email || "")}')">⧉ ${esc(t('res.email'))}</button>
      <button class="btn sm" onclick="copyTxt('${esc(me.phone || "")}')">⧉ ${esc(t('res.phone'))}</button>
      <button class="btn sm" onclick="copyTxt('${esc(me.whatsapp || "")}')">⧉ ${esc(t('res.whatsapp'))}</button>
      ${me.whatsapp ? `<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${String(me.whatsapp).replace(/[^0-9]/g, "")}">💬 ${esc(t('res.openWhatsapp'))}</a>` : ""}
      ${me.location ? `<a class="btn sm" target="_blank" rel="noopener" href="https://maps.google.com/?q=${encodeURIComponent(me.location)}">📍 ${esc(t('res.location'))}</a>` : ""}
    </div>
    ${me.shop_slug ? `<div class="row" style="margin-top:8px"><span class="small muted">${esc(t('store.shopTitle'))} :</span><input value="https://dilantv.github.io/${esc(me.shop_slug)}" readonly style="flex:1" onclick="this.select()"><button class="btn sm" onclick="copyTxt('https://dilantv.github.io/${esc(me.shop_slug)}')">⧉ Copier</button><a class="btn sm primary" target="_blank" rel="noopener" href="https://dilantv.github.io/${esc(me.shop_slug)}">Ouvrir</a></div>` : ""}`;
}
function renderContacts(c) {
  const el = $("#rsv-contacts"); if (!el) return;
  c = c || {};
  const row = (label, val, href) => val ? `<div class="list-row"><span>${label}</span><b>${href ? `<a href="${esc(href)}" target="_blank">${esc(val)}</a>` : esc(val)}</b><button class="btn sm" onclick="copyTxt('${esc(val)}')">⧉</button></div>` : "";
  el.innerHTML = row(t("res.email"), c.contact_email, c.contact_email ? "mailto:" + c.contact_email : "") +
    row(t("res.phone"), c.contact_phone, c.contact_phone ? "tel:" + c.contact_phone : "") +
    row("WhatsApp", c.contact_whatsapp, c.contact_whatsapp ? "https://wa.me/" + String(c.contact_whatsapp).replace(/[^0-9]/g, "") : "") +
    row("Telegram", c.contact_telegram, c.contact_telegram ? "https://t.me/" + String(c.contact_telegram).replace(/^@/, "") : "") ||
    `<p class="hint">${esc(t("res.noContact"))}</p>`;
}
function rsvDur() { const v = $("#rsv-dur").value; if (v !== "custom") $("#rsv-days").value = v; }
let RSV_QUOTE_TOKEN = 0;
async function rsvQuote() {
  const el = $("#rsv-quote"); if (!el) return;
  const rawDays = $("#rsv-days").value !== "" ? $("#rsv-days").value : $("#rsv-dur").value;
  const days = rawDays === "0" ? 0 : (parseInt(rawDays, 10) || 30);
  const tier = $("#rsv-tier").value;
  const tok = ++RSV_QUOTE_TOKEN;
  el.innerHTML = `<div class="small muted">${esc(t("res.calcServer"))}</div>`;
  const d = await api(`/api/reseller/quote?days=${days}&tier=${tier}`);
  if (tok !== RSV_QUOTE_TOKEN) return;
  if (!d.ok) { el.innerHTML = empty(d.error || "Erreur"); return; }
  const q = d.quote || {};
  el.innerHTML = `<div class="list-row"><span>${esc(t("res.publicPrice"))}</span><b>${q.public} ${q.currency}</b></div>
    <div class="list-row"><span>${esc(t("res.wholesalePrice"))}</span><b>${q.wholesale} ${q.currency}</b></div>
    <div class="list-row"><span>${esc(t("res.yourMargin"))}</span><b>${q.margin} ${q.currency}</b></div>
    <p class="hint" style="margin-top:6px">${esc(t("res.quoteNote"))}</p>`;
}
/* playlist liée à un nouvel accès client (défaut ou personnalisée via le Studio) */
function rsvPlaylistMode() { const el = $("#rsv-playlist"); return el ? el.value : "default"; }
function rsvPlaylistInfo() {
  const el = $("#rsv-playlist-info"); if (!el) return;
  if (rsvPlaylistMode() !== "custom") { el.textContent = "Le client recevra tout le catalogue."; return; }
  const sel = studioSelection("studio-reseller");
  el.textContent = "Sélection actuelle : " + sel.categories.length + " catégorie(s), " + sel.channels.length + " chaîne(s).";
}
function rsvConfigurePlaylist() {
  const s = $("#rsv-playlist"); if (s) s.value = "custom";
  rsvPlaylistInfo();
  const el = $("#studio-reseller"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  toast("Coche les catégories/chaînes dans le Studio, puis génère l'accès.", "ok");
}
function rsvPlaylistPayload() {
  if (rsvPlaylistMode() !== "custom") return { playlist_mode: "default", playlist_categories: [], playlist_channels: [], playlist_name: "" };
  const sel = studioSelection("studio-reseller");
  return { playlist_mode: "custom", playlist_categories: sel.categories, playlist_channels: sel.channels, playlist_name: "Studio revendeur" };
}
async function rsvCreate() {
  const tier = $("#rsv-tier").value, kind = $("#rsv-kind").value;
  const rawDays = $("#rsv-days").value !== "" ? $("#rsv-days").value : $("#rsv-dur").value;
  const days = rawDays === "0" ? 0 : (parseInt(rawDays, 10) || 30);
  const pl = rsvPlaylistPayload();
  const body = Object.assign({ kind, tier, days, unlimited: days === 0 }, pl);
  const d = await api("/api/reseller/create", { method: "POST", body: JSON.stringify(body) });
  if (!d.ok) {
    if (d.code === "CREDIT_REQUIRED") {
      const c = d.contacts || {};
      $("#rsv-card").innerHTML = `<div style="background:linear-gradient(135deg,#3a1c1c,#5c2a2a);color:#ffe9e9;border-radius:16px;padding:18px">
        <b>${esc(t("res.creditExhausted"))}</b><p style="margin:8px 0;font-size:12px">${esc(t("res.needCredit", { need: d.needed, credit: d.credit }))}</p>
        <div>${esc(t("res.email"))} : <b>${esc(c.contact_email || "")}</b> <button class="btn sm" onclick="copyTxt('${esc(c.contact_email || "")}')">⧉</button></div>
        <div>${esc(t("res.phone"))} : <b>${esc(c.contact_phone || "—")}</b> <button class="btn sm" onclick="copyTxt('${esc(c.contact_phone || "")}')">⧉</button></div>
        <div>WhatsApp : <b>${esc(c.contact_whatsapp || "—")}</b> <button class="btn sm" onclick="copyTxt('${esc(c.contact_whatsapp || "")}')">⧉</button></div>
        <div>Telegram : <b>${esc(c.contact_telegram || "—")}</b> <button class="btn sm" onclick="copyTxt('${esc(c.contact_telegram || "")}')">⧉</button></div>
      </div>`;
      toast(t("res.creditInsufficient"), "bad"); return;
    }
    return toast(d.error || "Erreur", "bad");
  }
  toast(t("res.accessCreated", { code: d.code }), "ok");
  rsvCard(d); loadResellerDashboard(); loadResellerClients();
}
function rsvCard(d, save) {
  const el = $("#rsv-card"); if (!el) return;
  const a = d.access || {}, pr = d.price || {};
  const row = (label, val) => `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:6px"><span style="opacity:.75;font-size:11px">${label}</span><span style="font-family:monospace">${esc(val)}</span><button class="btn sm" onclick="copyTxt('${esc(val).replace(/'/g, "\\'")}')">⧉</button></div>`;
  const pl = d.playlist || null;
  const plLine = pl ? `<div style="margin-top:8px;font-size:11px;opacity:.85">Playlist : <b>${pl.mode === "custom" ? "Personnalisée" : "Par défaut"}</b>${pl.mode === "custom" ? " · " + (pl.categories || 0) + " catégorie(s)" + ((pl.channels || 0) > 0 ? " · " + pl.channels + " chaîne(s)" : "") : ""}</div>` : "";
  el.innerHTML = `<div style="background:linear-gradient(135deg,#0f2027,#203a43,#2c5364);color:#eaf6ff;border-radius:16px;padding:18px;box-shadow:0 10px 30px #0006">
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="letter-spacing:1px">DilanTV · ${d.tier === "pro" ? "PACK PRO" : "STANDARD"}</b><span class="badge ok">${d.kind === "android" ? "ANDROID" : "XTREAM"}</span></div>
      <div style="font-family:monospace;font-size:18px;margin-top:12px;letter-spacing:2px">${esc(d.code)}</div>
      <div style="margin-top:10px;font-size:12px;opacity:.85">${esc(t("res.duration", { d: (+d.days === 0 ? "Illimité" : d.days), p: pr.public || "", cur: pr.currency || "", w: pr.wholesale || "" }))}</div>
      <div style="margin-top:12px;font-size:11px;opacity:.8">URL ${esc(a.url || "")} · ${esc(t("res.username"))} ${esc(a.username || "")} · ${esc(t("res.password"))} ${esc(a.password || "")}</div>
    </div>
    ${plLine}
    ${row(esc(t("res.urlXtream")), a.url || "")}${row(esc(t("res.username")), a.username || "")}${row(esc(t("res.password")), a.password || "")}${row(esc(t("res.playlist")), a.m3u || "")}${row(esc(t("res.public")), (pr.public || "") + " " + (pr.currency || ""))}${row(esc(t("res.wholesale")), (pr.wholesale || "") + " " + (pr.currency || ""))}`;
  if (save !== false) { try { localStorage.setItem("dt_rsv_card", JSON.stringify({ code: d.code, kind: d.kind, tier: d.tier, days: d.days, expires_at: d.expires_at, access: a, price: pr, app: d.app || null, playlist: pl })); } catch (e) {} }
}
function showClientCard(code, tier, days, expires, scroll) {
  const host = "https://ai.smtn.dz";
  const d = { ok: true, code: code, kind: "xtream", tier: tier || "standard", days: days || 0, expires_at: expires || 0,
    access: { url: host, username: code, password: code,
      m3u: host + "/get.php?username=" + encodeURIComponent(code) + "&password=" + encodeURIComponent(code) + "&type=m3u_plus&output=ts" },
    price: null };
  rsvCard(d, false);
  if (scroll) { const el = $("#rsv-card"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); }
}
function copyTxt(v) { const done = () => toast((CC_LANG[CC_LANG_CUR] && CC_LANG[CC_LANG_CUR].ui && CC_LANG[CC_LANG_CUR].ui["res.copied"]) || "Copié", "ok"); if (navigator.clipboard) navigator.clipboard.writeText(v).then(done).catch(() => {}); else toast(v); }
async function loadResellerClients() {
  const el = $("#rsv-clients"); if (!el) return; el.innerHTML = skel(3);
  const d = await api("/api/reseller/clients");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const rows = d.clients || [];
  const plCell = (c) => {
    if ((c.playlist_mode || "default") !== "custom") return badge("Par défaut", "");
    let n = 0, k = 0;
    try { n = (JSON.parse(c.playlist_channels || "[]") || []).length; } catch (e) {}
    try { k = (JSON.parse(c.playlist_categories || "[]") || []).length; } catch (e) {}
    return badge((c.playlist_name ? c.playlist_name + " · " : "Perso · ") + (n > 0 ? n + " ch." : k + " cat."), "info");
  };
  el.innerHTML = rows.length ? `<table><thead><tr><th>${esc(t("res.code"))}</th><th>${esc(t("res.pack"))}</th><th>${esc(t("res.daysCol"))}</th><th>${esc(t("res.expire"))}</th><th>${esc(t("res.statusCol"))}</th><th>Playlist</th><th>${esc(t("res.note"))}</th></tr></thead><tbody>` +
    rows.map(c => `<tr style="cursor:pointer" title="Afficher la carte client" onclick="showClientCard('${esc(c.code)}','${esc(c.tier || "standard")}',${parseInt(c.days, 10) || 0},${parseInt(c.expires_at, 10) || 0},1)"><td><code>${esc(c.code)}</code></td><td>${c.tier === "pro" ? "PRO" : "standard"}</td><td>${+c.days === 0 ? "∞" : c.days}</td><td>${+c.days === 0 ? "illimité" : (c.expires_at ? fmt(c.expires_at) : "—")}</td><td>${statusBadge(c.active ? (c.expires_at && c.expires_at < Date.now()/1000 ? "EXPIRE" : "ACTIF") : "INACTIF")}</td><td>${plCell(c)}</td><td class="small">${esc(c.note)}</td></tr>`).join("") + `</tbody></table>` : empty(t("res.noneClients"));
  if (rows.length) {
    let has = false; try { has = !!localStorage.getItem("dt_rsv_card"); } catch (e) {}
    if (!has) showClientCard(rows[0].code, rows[0].tier || "standard", parseInt(rows[0].days, 10) || 0, parseInt(rows[0].expires_at, 10) || 0, 0);
  }
}

/* ---------- Store / POS (reseller) + Store admin (sync/settings) ---------- */
let STORE = { products: [], sales: [], settings: null, main: null };
let POS_CART = [];
let POS_SELECTED_SERIAL = "", POS_LAST_PRODUCT = "", POS_SEARCH_TIMER = null;
function shopPublicUrl(slug) { slug = String(slug || "").trim(); return slug ? "https://dilantv.github.io/" + encodeURIComponent(slug) : ""; }
async function loadStore() {
  const pos = $("#store-pos"); if (pos && !STORE.products.length) pos.innerHTML = skel(3);
  const [p, s, sum] = await Promise.all([api("/api/store/products"), api("/api/store/sales"), api("/api/store/summary")]);
  if (!p.ok) { toast(p.error || "Store indisponible", "bad"); return; }
  STORE.products = p.products || []; STORE.sales = (s.ok && s.sales) || [];
  STORE.settings = sum.settings || {}; STORE.main = sum.main || null;
  renderStoreKpis(sum.summary || {});
  renderStoreShop(); renderStorePos(); renderStoreProducts(); renderStoreSales(); loadStoreSerials();
}
function renderStoreKpis(x) {
  const el = $("#store-kpis"); if (!el) return;
  const c = (STORE.settings && STORE.settings.store_currency) || "DZD";
  el.innerHTML = kpi("CA aujourd'hui", (x.today_total || 0) + " " + c, (x.today_count || 0) + " vente(s)", true) +
    kpi("CA total", (x.sales_total || 0) + " " + c, (x.sales_count || 0) + " ventes") +
    kpi("Marge", (x.margin_total || 0) + " " + c) + kpi("Produits", x.products || 0, (x.low_stock || 0) + " stock faible");
}
function renderStoreShop() {
  const el = $("#store-shop"); if (!el) return;
  const slug = (ME && ME.shop_slug) || "";
  if (!slug) { el.innerHTML = empty("Lien boutique indisponible — recharge la page."); return; }
  const url = shopPublicUrl(slug);
  el.innerHTML = `<p class="hint">Partage ce lien à tes clients : ils voient tes produits, les prix et commandent sur WhatsApp.</p>
    <div class="row"><input value="${esc(url)}" readonly style="flex:1" onclick="this.select()">
      <button class="btn sm" onclick="copyTxt('${esc(url)}')">⧉ Copier</button>
      <a class="btn sm primary" href="${esc(url)}" target="_blank" rel="noopener">Ouvrir</a></div>
    <div class="small muted" style="margin-top:6px">DilanTV (produit principal) est toujours affiché en premier.</div>`;
}
function renderStorePos() {
  const el = $("#store-pos"); if (!el) return;
  if (!STORE.products.length) { el.innerHTML = empty("Aucun produit — ajoute un produit ci-contre."); return; }
  el.innerHTML = `
    <label class="f">Choisir un produit <span class="muted small">(ou scanner un S/N)</span></label>
    <div class="combo-wrap">
      <input id="pos-search" placeholder="🔍 Produit ou N° de série (scanner / 2-3 caractères)" autocomplete="off"
             oninput="posSearchInput()" onkeydown="posSearchKey(event)" onblur="setTimeout(()=>{const l=document.getElementById('pos-search-list'); if(l) l.hidden=true;},180)">
      <div id="pos-search-list" class="combo-list" hidden></div>
    </div>
    <label class="f">Produit sélectionné</label>
    <select id="pos-product" onchange="posToggle()">${STORE.products.filter(p => p.active !== 0).map(p => `<option value="${p.id}">${esc(p.name)}${p.is_main ? " (principal)" : ""}</option>`).join("")}</select>
    <div id="pos-serial-line" class="list-row" style="margin-top:8px;display:none"><span>S/N sélectionné</span><b><code id="pos-serial-val"></code></b><button class="btn sm" type="button" onclick="posClearSerial()">✕</button></div>
    <div id="pos-main" hidden><label class="f">Pack & durée (DilanTV)</label><div class="row"><select id="pos-tier" onchange="posToggle()"><option value="standard">Standard</option><option value="pro">Pack Pro</option></select>
      <select id="pos-days" onchange="posToggle()"><option value="30">1 mois</option><option value="90">3 mois</option><option value="180">6 mois</option><option value="365">12 mois</option><option value="0">Illimité</option></select></div></div>
    <div class="row" style="margin-top:8px"><input id="pos-qty" type="number" value="1" min="1" style="max-width:90px" oninput="posTotal()">
      <input id="pos-price" type="number" readonly style="max-width:130px" title="Prix automatique"></div>
    <div class="small muted" id="pos-total" style="margin-top:4px"></div>
    <label class="f">Client</label><input id="pos-name" placeholder="nom du client"><input id="pos-phone" placeholder="téléphone">
    <label class="f">Paiement</label><select id="pos-pay"><option value="cash">Espèces</option><option value="card">Carte</option><option value="transfer">Virement</option></select>
    <div class="row" style="margin-top:12px">
      <button class="btn primary" style="flex:1;justify-content:center" onclick="posAdd()">＋ Ajouter au panier</button>
    </div>
    <div id="pos-cart" style="margin-top:12px"></div>
    <div id="pos-result" class="small" style="margin-top:10px"></div>`;
  POS_LAST_PRODUCT = ""; posToggle(); renderPosCart();
}
function posToggle() {
  const sel = $("#pos-product"); if (!sel) return;
  const p = STORE.products.find(x => String(x.id) === String(sel.value));
  if (String(sel.value) !== POS_LAST_PRODUCT) { POS_LAST_PRODUCT = String(sel.value); POS_SELECTED_SERIAL = ""; posClearSerial(); }
  const box = $("#pos-main"); if (box) box.hidden = !(p && (p.is_main || p.kind === "dilantv"));
  const pr = $("#pos-price"); if (pr && p) pr.value = p.price;
  posTotal();
}
function posRefProducts(list) {
  const sel = $("#pos-product"); if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = list.map(p => `<option value="${p.id}">${esc(p.name)}${p.is_main ? " (principal)" : ""}</option>`).join("");
  if (list.some(p => String(p.id) === String(cur))) sel.value = cur;
  posToggle();
}
function posSearchInput() { clearTimeout(POS_SEARCH_TIMER); POS_SEARCH_TIMER = setTimeout(posSearch, 200); }
async function posSearch() {
  const input = $("#pos-search"), list = $("#pos-search-list");
  if (!input || !list) return;
  const q = String(input.value || "").trim();
  if (q.length < 2) { list.hidden = true; posRefProducts(STORE.products.filter(p => p.active !== 0)); return; }
  const ql = q.toLowerCase();
  const prods = STORE.products.filter(p => p.active !== 0 && (p.name || "").toLowerCase().indexOf(ql) >= 0);
  posRefProducts(prods.length ? prods : STORE.products.filter(p => p.active !== 0));
  const d = await api("/api/store/serials?status=in_stock&q=" + encodeURIComponent(q));
  const serials = (d.ok && d.serials) ? d.serials : [];
  let html = "";
  if (prods.length) html += prods.slice(0, 6).map(p => '<div class="combo-item" data-kind="product" data-pid="' + p.id + '" onmousedown="event.preventDefault()" onclick="posPickProduct(parseInt(this.dataset.pid,10))"><span>📦 ' + esc(p.name) + '</span><span class="small muted">' + esc(p.price) + '</span></div>').join("");
  if (serials.length) html += serials.slice(0, 12).map(r => '<div class="combo-item" data-kind="serial" data-pid="' + (parseInt(r.product_id, 10) || 0) + '" data-serial="' + esc(r.serial) + '" onmousedown="event.preventDefault()" onclick="posPickSerial(this.dataset.serial, parseInt(this.dataset.pid,10))"><code>🏷 ' + esc(r.serial) + '</code><span class="small muted">' + esc(r.product_name || "") + '</span></div>').join("");
  if (!html) html = '<div class="combo-empty">Aucun produit ni S/N pour « ' + esc(q) + ' »</div>';
  list.innerHTML = html; list.hidden = false;
}
function posPickProduct(id) {
  const sel = $("#pos-product"); if (sel) sel.value = String(id);
  const l = $("#pos-search-list"); if (l) l.hidden = true;
  posToggle();
}
function posPickSerial(serial, pid) {
  if (pid) posPickProduct(pid);
  POS_SELECTED_SERIAL = serial;
  const line = $("#pos-serial-line"), val = $("#pos-serial-val");
  if (val) val.textContent = serial; if (line) line.style.display = "";
  const l = $("#pos-search-list"); if (l) l.hidden = true;
}
function posClearSerial() { POS_SELECTED_SERIAL = ""; const line = $("#pos-serial-line"); if (line) line.style.display = "none"; }
function posSearchKey(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    const v = String((($("#pos-search") || {}).value) || "").trim();
    if (!v) return;
    posSearch().then(() => {
      const first = document.querySelector("#pos-search-list .combo-item");
      if (!first) return;
      if (first.dataset.kind === "serial") { posPickSerial(first.dataset.serial || "", parseInt(first.dataset.pid || "0", 10)); return; }
      if (first.dataset.kind === "product") posPickProduct(parseInt(first.dataset.pid || "0", 10));
    });
    return;
  }
  if (e.key === "Escape") { const l = $("#pos-search-list"); if (l) l.hidden = true; }
}
function posTotal() {
  const p = STORE.products.find(x => String(x.id) === String(($("#pos-product") || {}).value));
  const qty = parseInt(($("#pos-qty") || {}).value || "1", 10) || 1;
  const price = parseFloat(($("#pos-price") || {}).value || "0") || 0;
  const tot = $("#pos-total"); if (tot) tot.textContent = "Total : " + (price * qty) + " " + ((STORE.settings && STORE.settings.store_currency) || "DZD");
  if (p && p.is_main && $("#pos-price")) { const pr = $("#pos-price"); if (pr.dataset.auto !== "0") pr.value = p.price; }
}
function posCartKey() { return "c" + Date.now() + Math.random().toString(36).slice(2, 6); }
function posAdd() {
  const p = STORE.products.find(x => String(x.id) === String(($("#pos-product") || {}).value));
  if (!p) return toast("Choisis un produit", "bad");
  const qty = Math.max(1, parseInt(($("#pos-qty") || {}).value || "1", 10) || 1);
  const unit = parseFloat(($("#pos-price") || {}).value || p.price || 0) || 0;
  if (p.serial_tracked && !POS_SELECTED_SERIAL) return toast("Scanne/sélectionne le N° de série", "bad");
  const line = { key: posCartKey(), product_id: p.id, name: p.name, qty: qty, unit_price: unit, serial: POS_SELECTED_SERIAL, is_main: !!(p.is_main || p.kind === "dilantv") };
  if (line.is_main) { line.tier = ($("#pos-tier") || {}).value || "standard"; const rawPosDays = ($("#pos-days") || {}).value || "30"; line.days = rawPosDays === "0" ? 0 : (parseInt(rawPosDays, 10) || 30); }
  POS_CART.push(line);
  POS_SELECTED_SERIAL = ""; posClearSerial();
  const se = $("#pos-search"); if (se) se.value = "";
  const q = $("#pos-qty"); if (q) q.value = "1";
  renderPosCart(); toast("Ajouté au panier", "ok");
}
function posRemove(key) { POS_CART = POS_CART.filter(x => x.key !== key); renderPosCart(); }
function renderPosCart() {
  const el = $("#pos-cart"); if (!el) return;
  const cur = (STORE.settings && STORE.settings.store_currency) || "DZD";
  if (!POS_CART.length) { el.innerHTML = '<p class="hint" style="margin:0">Panier vide — ajoute un ou plusieurs produits.</p>'; return; }
  const total = POS_CART.reduce((s, x) => s + x.unit_price * x.qty, 0);
  el.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th>S/N</th><th>Total</th><th></th></tr></thead><tbody>` +
    POS_CART.map(x => `<tr><td class="small">${esc(x.name)}${x.is_main ? ' <span class="badge ok">' + esc((x.tier || "standard").toUpperCase()) + " " + (+x.days === 0 ? "∞" : x.days + "j") + "</span>" : ""}</td><td>${x.qty}</td><td>${x.unit_price}</td><td><code>${esc(x.serial || "—")}</code></td><td><b>${x.unit_price * x.qty} ${cur}</b></td><td class="r"><button class="btn sm danger" onclick="posRemove('${x.key}')">✕</button></td></tr>`).join("") +
    `</tbody></table></div>` +
    `<div class="row" style="margin-top:10px;justify-content:space-between"><b>Total panier : ${total} ${cur}</b><button class="btn primary" onclick="posCheckout()">💳 Encaisser le panier</button></div>`;
}
async function posCheckout() {
  if (!POS_CART.length) return toast("Panier vide", "bad");
  const body = { items: POS_CART.map(x => ({ product_id: x.product_id, qty: x.qty, unit_price: x.unit_price, serial: x.serial, tier: x.tier, days: x.days })),
    customer_name: ($("#pos-name") || {}).value || "", customer_phone: ($("#pos-phone") || {}).value || "", payment: ($("#pos-pay") || {}).value || "cash" };
  const d = await api("/api/store/sales", { method: "POST", body: JSON.stringify(body) });
  if (!d.ok) {
    if (d.code === "CREDIT_REQUIRED") {
      const c = d.contacts || {};
      $("#pos-result").innerHTML = '<span class="bad">Crédit insuffisant : ' + esc(d.needed) + ' requis (crédit ' + esc(d.credit != null ? d.credit : 0) + '). Contacte-nous' + (c.contact_whatsapp ? ' : ' + esc(c.contact_whatsapp) : '') + '.</span>';
    } else $("#pos-result").innerHTML = '<span class="bad">' + esc(d.error || "Erreur") + '</span>';
    toast(d.error || "Erreur", "bad"); return;
  }
  const cur = (STORE.settings && STORE.settings.store_currency) || "DZD";
  const codes = (d.sales || []).filter(s => s.code).map(s => s.code);
  $("#pos-result").innerHTML = '✅ Vente enregistrée — ' + (d.sales || []).length + ' produit(s), total <b>' + esc(d.total) + ' ' + cur + '</b>' +
    (codes.length ? '<br>Codes DilanTV : <b>' + codes.map(esc).join(", ") + '</b>' : '');
  POS_CART = []; POS_SELECTED_SERIAL = ""; loadStore();
}
function renderStoreProducts() {
  const el = $("#store-products"); if (!el) return;
  el.innerHTML = STORE.products.length ? `<table><thead><tr><th>Produit</th><th>Type</th><th>Prix</th><th>Stock</th><th>S/N</th><th></th></tr></thead><tbody>` +
    STORE.products.map(p => `<tr><td>${esc(p.name)}${p.is_main ? ' <span class="badge ok">PRINCIPAL</span>' : ""}</td><td>${esc(p.kind)}</td><td>${p.price}</td><td>${p.stock}</td><td>${p.serial_tracked ? "oui" : "—"}</td>
      <td class="r nowrap">${(p.locked || p.is_main) ? '<span class="small muted">inclus</span>' : `<button class="btn sm" onclick="storeProductModal(${p.id})">Éditer</button> <button class="btn sm danger" onclick="storeDelProduct(${p.id})">✕</button>`}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun produit");
}
function storeProductModal(id) {
  const p = id ? (STORE.products.find(x => x.id === id) || {}) : {};
  openModal(id ? "Éditer le produit" : "Nouveau produit",
    `<label class="f">Nom</label><input id="sp-name" value="${esc(p.name || "")}">
     <label class="f">Type</label><select id="sp-kind">${["receiver","accessory","iptv","subscription","other"].map(k => `<option value="${k}" ${p.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select>
     <div class="grid cols-2"><div><label class="f">Prix vente</label><input id="sp-price" type="number" value="${p.price || 0}"></div><div><label class="f">Coût</label><input id="sp-cost" type="number" value="${p.cost || 0}"></div></div>
     <div class="grid cols-2"><div><label class="f">Stock</label><input id="sp-stock" type="number" value="${p.stock || 0}"></div><div><label class="f">Suivi S/N</label><label class="check"><input id="sp-serial" type="checkbox" ${p.serial_tracked ? "checked" : ""}> activer</label></div></div>`,
    async () => {
      const body = { name: $("#sp-name").value.trim(), kind: $("#sp-kind").value, price: parseFloat($("#sp-price").value || "0") || 0, cost: parseFloat($("#sp-cost").value || "0") || 0, stock: parseInt($("#sp-stock").value || "0", 10) || 0, serial_tracked: $("#sp-serial").checked ? 1 : 0 };
      if (!body.name) { toast("Nom requis", "bad"); return; }
      const d = id ? await api("/api/store/products/" + id, { method: "PUT", body: JSON.stringify(body) }) : await api("/api/store/products", { method: "POST", body: JSON.stringify(body) });
      toast(d.ok ? "Enregistré" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); if (d.ok) { closeModal(); loadStore(); }
    }, "Enregistrer", true);
}
function storeDelProduct(id) { confirmBox("Supprimer ce produit ?", async () => { const d = await api("/api/store/products/" + id, { method: "DELETE" }); toast(d.ok ? "Supprimé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadStore(); }); }
let SER_Q = "", SER_TIMER = null;
function serSearch(v) { SER_Q = String(v || ""); clearTimeout(SER_TIMER); SER_TIMER = setTimeout(() => loadStoreSerials(), 220); }
async function loadStoreSerials() {
  const el = $("#store-serials"); if (!el) return;
  if (!el.dataset.ready || el.dataset.n !== String(STORE.products.length)) {
    el.dataset.ready = "1"; el.dataset.n = String(STORE.products.length);
    el.innerHTML = `<div class="row"><input id="ser-search" placeholder="🔍 Scanner / 2-3 caractères du S/N" autocomplete="off" oninput="serSearch(this.value)" style="flex:1" value="${esc(SER_Q)}">
        <select id="ser-status" onchange="loadStoreSerials()"><option value="">Tous les statuts</option><option value="in_stock">En stock</option><option value="sold">Vendus</option></select></div>
      <div class="row" style="margin-top:8px"><select id="ser-product">${STORE.products.filter(p => !p.is_main).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("") || `<option value="">—</option>`}</select>
        <input id="ser-text" placeholder="SN-001, SN-002… (ajout en lot)" style="flex:1"><button class="btn sm primary" onclick="storeAddSerials()">Ajouter</button></div>
      <div id="ser-rows" style="margin-top:10px"></div>`;
    const st = $("#ser-status"); if (st) st.value = "";
  }
  const d = await api("/api/store/serials?q=" + encodeURIComponent(SER_Q) + "&status=" + encodeURIComponent(($("#ser-status") || {}).value || ""));
  const rows = (d.ok && d.serials) || [];
  const box = $("#ser-rows");
  if (box) box.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Produit</th><th>S/N</th><th>Statut</th><th></th></tr></thead><tbody>` +
    rows.slice(0, 60).map(r => `<tr><td class="small">${esc(r.product_name || (STORE.products.find(p => p.id === r.product_id) || {}).name || "#" + r.product_id)}</td><td><code>${esc(r.serial)}</code></td><td>${r.status === "sold" ? badge("vendu") : badge("en stock", "ok")}</td><td class="r"><button class="btn sm danger" onclick="storeDelSerial(${r.id})">✕</button></td></tr>`).join("") + `</tbody></table></div>` : empty(SER_Q ? "Aucun S/N pour « " + SER_Q + " »" : "Aucun N° de série");
}
async function storeAddSerials() {
  const pid = parseInt(($("#ser-product") || {}).value || "0", 10);
  if (!pid) return toast("Ajoute d'abord un produit", "bad");
  const d = await api("/api/store/serials", { method: "POST", body: JSON.stringify({ product_id: pid, serials: ($("#ser-text") || {}).value || "" }) });
  toast(d.ok ? (d.added + " S/N ajoutés") : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) { const t = $("#ser-text"); if (t) t.value = ""; loadStoreSerials(); }
}
async function storeDelSerial(id) { const d = await api("/api/store/serials/" + id, { method: "DELETE" }); toast(d.ok ? "Supprimé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadStoreSerials(); }
function renderStoreSales() {
  const el = $("#store-sales"); if (!el) return;
  el.innerHTML = STORE.sales.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Produit</th><th>Qté</th><th>Total</th><th>Client</th><th>Code</th><th>Quand</th></tr></thead><tbody>` +
    STORE.sales.slice(0, 40).map(v => `<tr><td>${v.id}</td><td class="small">${esc(v.product_name)}</td><td>${v.qty}</td><td>${v.total}</td><td class="small">${esc(v.customer_name || "")}</td><td>${v.code ? "<code>" + esc(v.code) + "</code>" : "—"}</td><td class="small muted">${fmt(v.ts)}</td></tr>`).join("") + `</tbody></table></div>` : empty("Aucune vente");
}
async function loadStoreAdmin() {
  const el = $("#store-admin-body"); if (!el) return; el.innerHTML = skel(3);
  const d = await api("/api/store/overview");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  const s = d.settings || {}, main = d.main || {}, tot = d.totals || {};
  el.innerHTML = `<div class="row" style="flex-wrap:wrap">
      <label class="check"><input type="checkbox" id="st-enabled" ${s.store_enabled === "1" ? "checked" : ""}> Store activé</label>
      <label class="check"><input type="checkbox" id="st-custom" ${s.store_allow_custom === "1" ? "checked" : ""}> Autoriser produits personnalisés</label>
      <label class="check"><input type="checkbox" id="st-free" ${s.store_main_free === "1" ? "checked" : ""}> DilanTV inclus gratuitement</label>
      <input id="st-currency" value="${esc(s.store_currency || "DZD")}" style="max-width:90px" title="Devise">
      <input id="st-mainprice" type="number" value="${main.price || 0}" style="max-width:120px" title="Prix DilanTV">
      <button class="btn primary" onclick="saveStoreSettings()">Enregistrer</button></div>
    <div class="kpis" style="margin-top:14px">${kpi("Ventes totales", tot.sales || 0)}${kpi("Chiffre d'affaires", (tot.revenue || 0) + " " + (s.store_currency || ""))}${kpi("Produits", tot.products || 0)}${kpi("S/N", tot.serials || 0)}</div>
    <div class="table-wrap" style="margin-top:12px">${(d.resellers || []).length ? `<table><thead><tr><th>Reseller</th><th>Boutique</th><th>Ventes</th><th>CA</th><th>Marge</th><th>Produits</th></tr></thead><tbody>` +
      d.resellers.map(r => `<tr><td>${esc(r.name || r.email)}</td><td>${r.shop_slug ? `<a href="${esc(shopPublicUrl(r.shop_slug))}" target="_blank" rel="noopener"><code>/${esc(r.shop_slug)}</code></a>` : "—"}</td><td>${r.sales_count || 0}</td><td>${r.sales_total || 0}</td><td>${r.margin_total || 0}</td><td>${r.products || 0}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun reseller")}</div>
    <p class="hint" style="margin-top:8px">DilanTV est le produit principal : il apparaît chez tous les revendeurs, inclus (free) et non supprimable.</p>`;
}
async function saveStoreSettings() {
  const body = { store_enabled: $("#st-enabled").checked ? "1" : "0", store_allow_custom: $("#st-custom").checked ? "1" : "0", store_main_free: $("#st-free").checked ? "1" : "0", store_currency: $("#st-currency").value.trim(), main_price: parseFloat($("#st-mainprice").value || "0") || 0 };
  const d = await api("/api/store/settings", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Réglages Store enregistrés" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) { loadStoreAdmin(); if (ME && ME.role === "reseller") loadStore(); }
}

async function loadActivation() {
  const s = await api("/api/app/settings");
  if (s.ok) { $("#req-act").checked = !!s.require_activation; $("#act-status").textContent = "Activation requise : " + (s.require_activation ? "OUI" : "NON") + " · codes actifs : " + (s.active_codes || 0); }
  else $("#act-status").textContent = s.error || "erreur";
  const el = $("#activations"); el.innerHTML = skel();
  const d = await api("/api/activations");
  if (!d.ok) { el.innerHTML = empty(d.error); return; }
  el.innerHTML = (d.codes || []).length ? `<table><thead><tr><th>Code</th><th>Plan</th><th>Pack</th><th>Expire</th><th>Statut</th><th>Note</th><th></th></tr></thead><tbody>` +
    d.codes.map(c => `<tr><td><code>${esc(c.code)}</code></td><td>${esc(c.plan)}</td>
      <td>${c.tier === "pro" ? '<span class="badge ok">PRO</span>' : '<span class="badge">standard</span>'}</td>
      <td>${c.expires_at ? fmt(c.expires_at) : "illimité"}</td><td>${statusBadge(c.status)}</td><td class="small">${esc(c.note)}</td>
      <td class="r nowrap">
        <button class="btn sm" onclick="xtCodeFill('${esc(c.code)}')" title="Générer l'accès Xtream">Xtream</button>
        <button class="btn sm" onclick="setActivationTier('${esc(c.code)}','${c.tier === "pro" ? "standard" : "pro"}')">${c.tier === "pro" ? "Retirer Pro" : "Passer Pro"}</button>
        <button class="btn sm" onclick="renewActivation('${esc(c.code)}',30)">+30j</button>
        <button class="btn sm" onclick="renewActivation('${esc(c.code)}',365)">+1an</button>
        <button class="btn sm danger" onclick="delActivation('${esc(c.code)}')">✕</button></td></tr>`).join("") + `</tbody></table>` : empty("Aucun code");
  loadGateway();
}
function xtCodeFill(code) { const i = $("#xt-code"); if (i) { i.value = code; genXtream(); } }
async function loadGateway() {
  const el = $("#gw-state"); if (!el) return;
  el.innerHTML = skel(3);
  const d = await api("/api/gateway");
  if (!d.ok) { el.innerHTML = empty(d.error || "Erreur"); return; }
  const sv = d.servers || [];
  el.innerHTML = `<div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:10px">
      <span class="badge ok">Capacité : ${d.total_capacity} flux</span>
      <span class="badge">En cours : ${d.total_active}</span>
      <span class="badge">Serveurs : ${sv.length}</span></div>` +
    `<table><thead><tr><th>ID</th><th>Serveur</th><th>Statut</th><th>Actifs</th><th>Capacité</th><th>Libre</th></tr></thead><tbody>` +
    sv.map(s => `<tr><td>${s.id}</td><td><strong>${esc(s.name)}</strong></td><td>${statusBadge(s.last_status)}</td>
      <td>${s.active_streams}</td><td>${s.max_conn}</td><td>${s.capacity_left}</td></tr>`).join("") + `</tbody></table>`;
}

let xtAccess = null;
async function genXtream() {
  const code = ($("#xt-code").value || "").trim();
  if (!code) return toast("Entre un code d'activation", "bad");
  const d = await api("/api/xtream/access?code=" + encodeURIComponent(code));
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  xtAccess = d;
  const exp = d.expires_at ? fmt(d.expires_at) : "illimité";
  $("#xt-out").innerHTML = `<div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:8px">
      <span class="badge ok">${d.active ? "Actif" : "Inactif"}</span>
      <span class="badge">${d.tier === "pro" ? "Pack Pro" : "Standard"}</span>
      <span class="badge">Expire : ${exp}</span></div>
    <div class="list-row"><span>URL Xtream</span><code>${esc(d.url)}</code></div>
    <div class="list-row"><span>Utilisateur</span><code>${esc(d.username)}</code></div>
    <div class="list-row"><span>Mot de passe</span><code>${esc(d.password)}</code></div>
    <div class="list-row"><span>Playlist M3U</span><code style="word-break:break-all">${esc(d.m3u)}</code></div>`;
  loadGateway();
}
function copyXtream() {
  if (!xtAccess) return toast("Génère d'abord un accès", "bad");
  const txt = `Type: Xtream Codes\nURL: ${xtAccess.url}\nUtilisateur: ${xtAccess.username}\nMot de passe: ${xtAccess.password}\nM3U: ${xtAccess.m3u}`;
  const done = () => toast("Accès Xtream copié", "ok");
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt));
  else fallbackCopy(txt);
}
function fallbackCopy(txt) {
  const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); toast("Accès Xtream copié", "ok"); } catch (e) { toast("Copie impossible", "bad"); }
  ta.remove();
}

async function toggleRequireActivation(on) { const d = await api("/api/app/settings", { method: "PUT", body: JSON.stringify({ require_activation: on }) }); toast(d.ok ? ("Activation requise : " + (d.require_activation ? "OUI" : "NON")) : (d.error || "Erreur"), d.ok ? "ok" : "bad"); }
function actPlan() { const v = $("#act-plan").value; if (v !== "custom") $("#act-days").value = v; }
function quickUnlimited() {
  const p = $("#act-plan"); if (p) p.value = "0";
  const d = $("#act-days"); if (d) d.value = "0";
  const t = $("#act-tier"); if (t) t.value = "pro";
  const n = $("#act-note"); if (n && !n.value.trim()) n.value = "code illimité";
  addActivation();
}
async function addActivation() {
  const days = parseInt($("#act-days").value || "0", 10) || 0;
  const body = { days, code: $("#act-code").value.trim(), note: $("#act-note").value.trim(), tier: ($("#act-tier") ? $("#act-tier").value : "standard") };
  const d = await api("/api/activations", { method: "POST", body: JSON.stringify(body) });
  if (!d.ok) return toast(d.error || "Erreur", "bad");
  toast("Code créé : " + d.code, "ok"); $("#act-code").value = ""; $("#act-note").value = ""; loadActivation();
}
async function renewActivation(code, days) { const d = await api("/api/activations/renew", { method: "POST", body: JSON.stringify({ code, days }) }); toast(d.ok ? "Prolongé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadActivation(); }
async function setActivationTier(code, tier) { const d = await api("/api/activations/tier", { method: "POST", body: JSON.stringify({ code, tier }) }); toast(d.ok ? ("Pack : " + d.tier) : (d.error || "Erreur"), d.ok ? "ok" : "bad"); loadActivation(); }
function delActivation(code) { confirmBox("Supprimer " + code + " ?", async () => { const d = await api("/api/activations?code=" + encodeURIComponent(code), { method: "DELETE" }); toast(d.ok ? "Supprimé" : (d.error || "Erreur"), d.ok ? "ok" : "bad"); closeModal(); loadActivation(); }); }

/* ---------- security ---------- */
async function loadSecurity() {
  $("#sec-overview").innerHTML = ME ? `<div class="list-row"><span>Email</span><strong>${esc(ME.email)}</strong></div><div class="list-row"><span>Rôle</span>${badge(ME.role, "info")}</div><div class="list-row"><span>ID</span><code>${esc(ME.id)}</code></div>` : empty("—");
  const a = await api("/api/admin/logs"); const el = $("#sec-audit");
  el.innerHTML = (a.ok && (a.logs || []).length) ? `<table><thead><tr><th>Quand</th><th>Action</th><th>Détail</th></tr></thead><tbody>` +
    a.logs.slice(0, 60).map(l => `<tr><td class="small muted">${fmt(l.ts)}</td><td>${badge(l.action)}</td><td class="small">${esc(l.detail)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune action");
}
async function exportBackup() {
  const [s, sv, src, act, ver] = await Promise.all([api("/api/stats"), api("/api/servers"), api("/api/iptv/sources"), api("/api/activations"), api("/api/app/version")]);
  const data = { exported_at: new Date().toISOString(), stats: s.stats || {}, servers: (sv.servers || []).map(x => ({ name: x.name, url: x.url, role: x.role, enabled: x.enabled })), sources: (src.sources || []).map(x => ({ name: x.name, kind: x.kind, url: x.url, enabled: x.enabled })), activations: (act.codes || []).map(x => ({ code: x.code, plan: x.plan, expires_at: x.expires_at, note: x.note })), version: ver.version || null };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "dilantv-backup-" + Date.now() + ".json"; a.click(); URL.revokeObjectURL(a.href);
  toast("Sauvegarde exportée", "ok");
}

/* ---------- Phase 4 — Support & Communication ---------- */
async function loadSupport() {
  const el = $("#tk-list"); if (!el) return;
  el.innerHTML = skel(6);
  const p = new URLSearchParams();
  const st = $("#tk-status") ? $("#tk-status").value : "";
  const pr = $("#tk-priority") ? $("#tk-priority").value : "";
  const q = $("#tk-q") ? $("#tk-q").value.trim() : "";
  if (st) p.set("status", st); if (pr) p.set("priority", pr); if (q) p.set("q", q);
  const d = await api("/api/support/tickets" + (p.toString() ? "?" + p : ""));
  if (!d.ok) { el.innerHTML = empty(d.error || "Tickets indisponibles"); return; }
  const rows = d.tickets || [];
  const lvl = x => x === "urgent" ? "bad" : x === "high" ? "warn" : x === "new" ? "info" : "";
  const sum = $("#tk-summary");
  if (sum) {
    const by = s => rows.filter(t => t.status === s).length;
    sum.innerHTML = `<div class="quick-grid">
      <div class="quick"><b>${rows.length}</b><span>Tickets affichés</span></div>
      <div class="quick"><b>${by("new")}</b><span>Nouveaux</span></div>
      <div class="quick"><b>${by("open") + by("in_progress")}</b><span>En traitement</span></div>
      <div class="quick"><b>${rows.filter(t => t.priority === "urgent").length}</b><span>Urgents</span></div>
    </div>`;
  }
  el.innerHTML = rows.length ? `<table><thead><tr><th>Réf.</th><th>Sujet</th><th>Catégorie</th><th>Priorité</th><th>Statut</th><th>Demandeur</th><th>Mis à jour</th></tr></thead><tbody>` +
    rows.map(t => `<tr style="cursor:pointer" onclick="viewTicket(${t.id})"><td><code>TKT-${String(t.id).padStart(6, "0")}</code></td><td><strong>${esc(t.subject)}</strong></td><td>${esc(t.category || "general")}</td><td>${badge(t.priority || "normal", lvl(t.priority))}</td><td>${badge(t.status || "new")}</td><td class="small muted">${esc(t.requester_email || t.requester_code || ("#" + (t.requester_user_id || "—")))}</td><td class="small muted">${ago(t.updated)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun ticket");
}
function openTicketModal() {
  openModal("Nouveau ticket", `
    <label class="f">Sujet</label><input id="nt-subject" placeholder="Résumé du problème">
    <div class="row"><select id="nt-cat"><option value="general">Général</option><option value="technical">Technique</option><option value="billing">Facturation</option><option value="account">Compte</option></select>
      <select id="nt-prio"><option value="normal">Normale</option><option value="high">Haute</option><option value="urgent">Urgente</option><option value="low">Basse</option></select></div>
    <label class="f">Description</label><textarea id="nt-desc" rows="4"></textarea>`, async () => {
    const subject = $("#nt-subject").value.trim();
    if (!subject) { toast("Sujet requis", "bad"); return; }
    const r = await api("/api/support/tickets", { method: "POST", body: JSON.stringify({ subject, description: $("#nt-desc").value, category: $("#nt-cat").value, priority: $("#nt-prio").value }) });
    if (!r.ok) { toast(r.error || "Erreur", "bad"); return; }
    toast("Ticket créé (" + r.ref + ")", "ok"); closeModal(); loadSupport();
  }, "Créer le ticket");
}
async function viewTicket(id) {
  const d = await api("/api/support/ticket?id=" + id);
  if (!d.ok) { toast(d.error || "Ticket introuvable", "bad"); return; }
  const t = d.ticket, msgs = d.messages || [];
  const thread = msgs.length ? msgs.map(m => `<div class="tk-msg ${m.internal ? "internal" : ""}"><div class="tk-meta"><b>${esc(m.author_email || m.author_role || "système")}</b><span>${ago(m.ts)}</span>${m.internal ? badge("Note interne", "warn") : ""}</div><div class="tk-body">${esc(m.body)}</div></div>`).join("") : empty("Aucun message");
  openModal("TKT-" + String(id).padStart(6, "0") + " · " + t.subject, `
    <div class="row" style="margin-bottom:10px">
      <select id="tkv-status">${["new","open","in_progress","waiting_user","resolved","closed"].map(x => `<option value="${x}" ${x === t.status ? "selected" : ""}>${x}</option>`).join("")}</select>
      <select id="tkv-prio">${["low","normal","high","urgent"].map(x => `<option value="${x}" ${x === t.priority ? "selected" : ""}>${x}</option>`).join("")}</select>
      <button class="btn" type="button" onclick="updateTicket(${id})">Mettre à jour</button>
    </div>
    <div class="small muted" style="margin-bottom:8px">${esc(t.requester_email || t.requester_code || "demandeur externe")} · créé ${fmt(t.ts)}</div>
    <div class="tk-thread">${thread}</div>
    <label class="f">Réponse</label><textarea id="tkv-reply" rows="3" placeholder="Écrire une réponse…"></textarea>
    <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="tkv-internal" style="width:auto"> Note interne (non visible du client)</label>`,
    async () => {
      const body = $("#tkv-reply").value.trim();
      if (!body) { toast("Message vide", "bad"); return; }
      const r = await api("/api/support/reply", { method: "POST", body: JSON.stringify({ ticket_id: id, body, internal: $("#tkv-internal").checked ? 1 : 0 }) });
      if (!r.ok) { toast(r.error || "Erreur", "bad"); return; }
      closeModal(); toast("Réponse envoyée", "ok"); loadSupport();
    }, "Envoyer la réponse");
}
async function updateTicket(id) {
  const r = await api("/api/support/ticket", { method: "POST", body: JSON.stringify({ id, status: $("#tkv-status").value, priority: $("#tkv-prio").value }) });
  if (!r.ok) { toast(r.error || "Erreur", "bad"); return; }
  toast("Ticket mis à jour", "ok"); closeModal(); loadSupport();
}

let COMM_ANN = [], COMM_TPL = [];
async function loadComm() {
  const [a, t] = await Promise.all([api("/api/announcements"), api("/api/templates")]);
  const an = $("#an-list"), tp = $("#tp-list");
  if (an) {
    if (!a.ok) an.innerHTML = empty(a.error || "Indisponible");
    else {
      COMM_ANN = a.announcements || [];
      an.innerHTML = COMM_ANN.length ? `<div class="dash-list">` + COMM_ANN.map(x => `<div class="dash-row"><div><div class="t">${esc(x.title)}</div><div class="d">${esc(x.audience || "all")} · ${esc(x.status || "draft")} · ${ago(x.updated || x.ts)}</div></div><span class="meta"><button class="btn sm" onclick="editAnnouncement(${x.id})">Modifier</button></span></div>`).join("") + `</div>` : empty("Aucune annonce");
    }
  }
  if (tp) {
    if (!t.ok) tp.innerHTML = empty(t.error || "Indisponible");
    else {
      COMM_TPL = t.templates || [];
      tp.innerHTML = COMM_TPL.length ? `<div class="dash-list">` + COMM_TPL.map(x => `<div class="dash-row"><div><div class="t">${esc(x.name)}</div><div class="d">${esc(x.lang || "fr")} · ${esc(x.category || "general")} · ${esc(x.subject || "")}</div></div><span class="meta"><button class="btn sm danger" onclick="delTemplate(${x.id})">Suppr.</button></span></div>`).join("") + `</div>` : empty("Aucun modèle");
    }
  }
}
function editAnnouncement(id) {
  const x = COMM_ANN.find(v => Number(v.id) === Number(id)); if (!x) return;
  $("#an-id").value = x.id; $("#an-title").value = x.title || "";
  $("#an-audience").value = x.audience || "all"; $("#an-status").value = x.status || "draft";
  $("#an-fr").value = x.body_fr || ""; $("#an-ar").value = x.body_ar || ""; $("#an-en").value = x.body_en || "";
  const t = $("#an-form-title"); if (t) t.textContent = "Modifier l'annonce #" + x.id;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function resetAnnouncement() {
  ["an-id", "an-title", "an-fr", "an-ar", "an-en"].forEach(id => { const e = document.getElementById(id); if (e) e.value = ""; });
  const t = $("#an-form-title"); if (t) t.textContent = "Nouvelle annonce";
}
async function saveAnnouncement() {
  const title = $("#an-title").value.trim();
  if (!title) { toast("Titre requis", "bad"); return; }
  const body = { id: Number($("#an-id").value || 0), title, audience: $("#an-audience").value, status: $("#an-status").value, body_fr: $("#an-fr").value, body_ar: $("#an-ar").value, body_en: $("#an-en").value };
  const r = await api("/api/announcements", { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) { toast(r.error || "Erreur", "bad"); return; }
  toast("Annonce enregistrée", "ok"); resetAnnouncement(); loadComm();
}
async function saveTemplate() {
  const name = $("#tp-name").value.trim();
  if (!name) { toast("Nom requis", "bad"); return; }
  const r = await api("/api/templates", { method: "POST", body: JSON.stringify({ name, lang: $("#tp-lang").value, category: $("#tp-cat").value, subject: $("#tp-subject").value, body: $("#tp-body").value }) });
  if (!r.ok) { toast(r.error || "Erreur", "bad"); return; }
  toast("Modèle enregistré", "ok"); ["tp-name", "tp-subject", "tp-body"].forEach(id => { const e = document.getElementById(id); if (e) e.value = ""; }); loadComm();
}
function delTemplate(id) {
  confirmBox("Supprimer ce modèle ?", async () => {
    const r = await api("/api/templates/delete", { method: "POST", body: JSON.stringify({ id }) });
    closeModal(); toast(r.ok ? "Modèle supprimé" : (r.error || "Erreur"), r.ok ? "ok" : "bad"); loadComm();
  });
}

/* ---------- Phase 5 — Security center ---------- */
let SEC_ROLES = [];
async function loadSecurity() {
  const ov = $("#sec-overview");
  if (ov) {
    const me = await api("/api/security/me");
    const perms = (me && me.permissions) || [];
    ov.innerHTML = (ME ? `<div class="list-row"><span>Email</span><strong>${esc(ME.email)}</strong></div><div class="list-row"><span>Rôle technique</span>${badge(me.role || ME.role, "info")}</div><div class="list-row"><span>ID</span><code>${esc(ME.id)}</code></div>` : empty("—")) +
      `<div class="sec-perms">${perms.length ? perms.map(p => `<span class="perm-chip">${esc(p)}</span>`).join("") : `<span class="muted small">Permissions indisponibles</span>`}</div>`;
  }
  loadSecSessions(); loadSecRoles(); loadSecEvents(); loadSecAudit();
}
async function loadSecAudit() {
  const el = $("#sec-audit"); if (!el) return;
  el.innerHTML = skel(4);
  const a = await api("/api/admin/logs");
  el.innerHTML = (a.ok && (a.logs || []).length) ? `<table><thead><tr><th>Quand</th><th>Action</th><th>Acteur</th><th>Détail</th></tr></thead><tbody>` +
    a.logs.slice(0, 60).map(l => `<tr><td class="small muted">${fmt(l.ts)}</td><td>${badge(l.action)}</td><td class="small muted">${esc(l.email || "#" + (l.user_id || "—"))}</td><td class="small">${esc(l.detail)}</td></tr>`).join("") + `</tbody></table>` : empty("Aucune action");
}
async function loadSecSessions() {
  const el = $("#sec-sessions"); if (!el) return;
  el.innerHTML = skel(3);
  const d = await api("/api/security/sessions");
  if (!d.ok) { el.innerHTML = empty(d.error || "Sessions indisponibles"); return; }
  const rows = d.sessions || [];
  el.innerHTML = rows.length ? `<div class="dash-list">` + rows.slice(0, 40).map(x => `<div class="dash-row"><div><div class="t">${esc(x.email || "#" + x.user_id)} <span class="muted small">${esc((x.ip || "").slice(0, 24))}</span></div><div class="d">${esc(x.id.slice(0, 12))}… · dernière activité ${ago(x.last_seen)}</div></div><span class="meta">${x.revoked ? badge("RÉVOQUÉE", "bad") : `<button class="btn sm danger" onclick="revokeSession('${esc(x.id)}')">Révoquer</button>`}</span></div>`).join("") + `</div>` : empty("Aucune session enregistrée");
}
async function revokeSession(id) {
  const r = await api("/api/security/sessions/revoke", { method: "POST", body: JSON.stringify({ id }) });
  toast(r.ok ? "Session révoquée" : (r.error || "Erreur"), r.ok ? "ok" : "bad"); loadSecSessions();
}
async function loadSecRoles() {
  const el = $("#sec-roles"); if (!el) return;
  el.innerHTML = skel(4);
  const d = await api("/api/security/roles");
  if (!d.ok) { el.innerHTML = empty(d.error || "Rôles indisponibles"); return; }
  SEC_ROLES = d.roles || [];
  const perms = d.permissions || []; const map = {};
  (d.map || []).forEach(x => { (map[x.role_key] = map[x.role_key] || []).push(x.perm_key); });
  el.innerHTML = SEC_ROLES.map(r => {
    const isSuper = r.role_key === "super_admin";
    const has = new Set(map[r.role_key] || []);
    return `<div class="role-card"><div class="role-head"><strong>${esc(r.label || r.role_key)}</strong><code>${esc(r.role_key)}</code>${isSuper ? badge("Toutes permissions", "ok") : `<button class="btn sm primary" onclick="saveRole('${esc(r.role_key)}')">Enregistrer</button>`}</div>
      <div class="sec-perms">${perms.map(p => `<label class="perm-check ${isSuper || has.has(p.perm_key) ? "on" : ""}"><input type="checkbox" data-role="${esc(r.role_key)}" value="${esc(p.perm_key)}" ${isSuper || has.has(p.perm_key) ? "checked" : ""} ${isSuper ? "disabled" : ""}>${esc(p.perm_key)}</label>`).join("")}</div></div>`;
  }).join("");
}
async function saveRole(roleKey) {
  const perms = Array.from(document.querySelectorAll(`input[type=checkbox][data-role="${roleKey}"]:checked`)).map(x => x.value);
  const r = await api("/api/security/roles", { method: "POST", body: JSON.stringify({ role_key: roleKey, permissions: perms }) });
  toast(r.ok ? "Permissions enregistrées" : (r.error || "Erreur"), r.ok ? "ok" : "bad"); loadSecRoles();
}
async function loadSecEvents() {
  const el = $("#sec-events"); if (!el) return;
  el.innerHTML = skel(3);
  const lv = $("#sec-level") ? $("#sec-level").value : "";
  const d = await api("/api/security/events" + (lv ? "?level=" + encodeURIComponent(lv) : ""));
  if (!d.ok) { el.innerHTML = empty(d.error || "Événements indisponibles"); return; }
  const ev = d.events || [];
  el.innerHTML = ev.length ? `<table><thead><tr><th>Quand</th><th>Niveau</th><th>Type</th><th>Détail</th><th>IP</th></tr></thead><tbody>` +
    ev.map(x => `<tr><td class="small muted">${fmt(x.ts)}</td><td>${badge((x.level || "info").toUpperCase(), x.level === "high" ? "bad" : x.level === "warning" ? "warn" : "info")}</td><td>${esc(x.kind)}</td><td class="small">${esc(x.detail || "")}</td><td class="small muted">${esc(x.ip || "")}</td></tr>`).join("") + `</tbody></table>` : empty("Aucun événement");
}

/* ---------- version + téléchargements ---------- */
async function loadVersion() {
  const el = $("#version"); if (el) el.innerHTML = skel(2);
  const [d, dl] = await Promise.all([api("/api/app/version"), api("/api/downloads")]);
  const v = d.version || {};
  if (el) el.innerHTML = `<table><thead><tr><th>Code</th><th>Nom</th><th>URL APK</th><th>Notes</th><th>Publié</th></tr></thead><tbody><tr><td>${v.code || 0}</td><td><strong>${esc(v.name || "—")}</strong></td><td class="tr" title="${esc(v.url || "")}">${esc(v.url || "—")}</td><td class="small">${esc(v.notes || "")}</td><td class="small muted">${fmt(v.created_at)}</td></tr></tbody></table>`;
  if (dl.ok && dl.downloads && $("#dl-code")) {
    const x = dl.downloads;
    const set = (id, val) => { const f = $(id); if (f) f.value = val == null ? "" : val; };
    set("#dl-code", x.code || ""); set("#dl-version", x.version || ""); set("#dl-apk", x.androidApkUrl || "");
    set("#dl-tv", x.androidTvApkUrl || ""); set("#dl-web", x.webAppUrl || ""); set("#dl-ios", x.iosUrl || "");
    set("#dl-reseller", x.resellerAppUrl || ""); set("#dl-filename", x.filename || ""); set("#dl-size", x.fileSize || "");
    set("#dl-date", x.releaseDate || ""); set("#dl-min", x.minimumAndroidVersion || ""); set("#dl-status", x.status || "available");
    set("#dl-sha", x.sha256 || ""); set("#dl-notes", x.releaseNotes || "");
  }
}
async function saveDownloads() {
  const val = (id) => { const f = $(id); return f ? f.value.trim() : ""; };
  const body = {
    code: parseInt(val("#dl-code") || "0", 10) || 0, version: val("#dl-version"),
    androidApkUrl: val("#dl-apk"), androidTvApkUrl: val("#dl-tv"), webAppUrl: val("#dl-web"), iosUrl: val("#dl-ios"),
    resellerAppUrl: val("#dl-reseller"), filename: val("#dl-filename"), fileSize: parseInt(val("#dl-size") || "0", 10) || 0,
    releaseDate: val("#dl-date"), minimumAndroidVersion: val("#dl-min"), status: val("#dl-status"),
    sha256: val("#dl-sha"), releaseNotes: val("#dl-notes")
  };
  if (!body.version || !body.androidApkUrl) return toast("Version et URL APK requises", "bad");
  const d = await api("/api/downloads", { method: "PUT", body: JSON.stringify(body) });
  toast(d.ok ? "Téléchargements enregistrés" : (d.error || "Erreur"), d.ok ? "ok" : "bad");
  if (d.ok) loadVersion();
}

/* ---------- Sports ---------- */
function toggleSm() { const i = $("#sp-sm"); i.type = i.type === "password" ? "text" : "password"; }
async function testSportsApis() {
  const el = $("#sp-apitest"); el.innerHTML = '<span class="spinner"></span> Test des API…';
  const d = await api("/api/sports/api-test");
  if (!d.ok) { el.innerHTML = `<span class="badge bad">${esc(d.error || "Échec")}</span>`; return; }
  const r = d.results || {};
  const row = (label, x) => `<tr><td>${esc(label)}</td><td>${x && x.ok ? badge("OK", "ok") : badge(x && x.configured === false ? "NON CONFIG" : "ÉCHEC", x && x.configured === false ? "warn" : "bad")}</td><td class="small">${esc((x && x.detail) || "")}</td><td class="small muted">${esc((x && (x.host || x.url || x.key)) || "")}</td></tr>`;
  el.innerHTML = `<table><thead><tr><th>Source</th><th>État</th><th>Détail</th><th>Hôte / clé</th></tr></thead><tbody>
    ${row("ESPN", r.espn)}
    ${row("Wikipédia", r.wikipedia)}
    ${row("TheSportsDB", r.thesportsdb)}
    ${row("Sportmonks", r.sportmonks)}
    ${row("Connexion app → panneau", r.app_path)}
  </tbody></table>
  <p class="small muted" style="margin-top:8px">${r.ok ? badge("global OK", "ok") : badge("à vérifier", "warn")} · la ligne « Connexion app → panneau » correspond exactement à l'appel de l'app Android (<code>${esc((r.app_path && r.app_path.url) || "")}</code>).</p>`;
  toast(r.ok ? "API OK" : "Certaines API échouent", r.ok ? "ok" : "bad");
}

async function loadSports() {
  const d = await api("/api/sports/config");
  if (!d.ok) { toast(d.error || "Erreur", "bad"); return; }
  $("#sp-enabled").checked = !!d.enabled;
  $("#sp-mvp-ttl").value = d.mvp_ttl || 600;
  $("#sp-live").value = d.live_refresh || 45;
  $("#sp-espn").value = d.espn_base || "https://site.api.espn.com";
  $("#sp-wiki").value = d.wiki_base || "https://fr.wikipedia.org";
  $("#sp-tsdb").value = d.tsdb_key || "123";
  const sm = $("#sp-smstate");
  if (sm) sm.textContent = d.has_sportmonks ? "✓ jeton Sportmonks configuré" : "aucun jeton Sportmonks";
  if ($("#sp-backend")) $("#sp-backend").textContent = (d.backend || "https://ai.smtn.dz/sports");
  const chosen = String(d.leagues || "").split(",").map(x => x.trim()).filter(Boolean);
  $("#sp-leagues").innerHTML = (d.catalog || []).map(c =>
    `<label class="check" style="border:1px solid var(--border,#ddd);border-radius:8px;padding:6px 10px"><input type="checkbox" value="${esc(c.id)}" ${chosen.includes(c.id) ? "checked" : ""}> ${esc(c.name)} <span class="small muted">${esc(c.zone || "")}</span></label>`).join("");
  const st = $("#sp-status");
  if (st) st.textContent = d.last_test ? ("Dernier test : " + fmt(d.last_test) + " · " + (d.last_status || "?")) : "";
  loadSportsCrashes();
}
async function saveSports() {
  const leagues = $$("#sp-leagues input:checked").map(i => i.value);
  const body = { enabled: $("#sp-enabled").checked, leagues, mvp_ttl: +$("#sp-mvp-ttl").value, live_refresh: +$("#sp-live").value,
    espn_base: $("#sp-espn").value.trim(), wiki_base: $("#sp-wiki").value.trim(), tsdb_key: $("#sp-tsdb").value.trim() };
  const smk = $("#sp-sm").value.trim(); if (smk) body.sportmonks_key = smk;
  const d = await api("/api/sports/config", { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Configuration sport enregistrée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
}
async function testSports() {
  const el = $("#sp-test"); el.innerHTML = '<span class="spinner"></span> Test en cours…';
  const d = await api("/api/sports/test");
  if (!d.ok) { el.innerHTML = `<span class="badge bad">${esc(d.error || "Échec")}</span>`; return; }
  const r = d.results || {};
  const row = (label, x, extra) => `<tr><td>${esc(label)}</td><td>${x && x.ok ? badge("OK", "ok") : badge("ÉCHEC", "bad")}</td><td class="small">${esc(extra || "")}</td></tr>`;
  el.innerHTML = `<table><thead><tr><th>Endpoint</th><th>État</th><th>Détail</th></tr></thead><tbody>
    ${row("Calendrier (fixtures)", r.fixtures, (r.fixtures && r.fixtures.count || 0) + " matchs aujourd'hui")}
    ${row("Classement (Premier League)", r.standings, (r.standings && r.standings.rows || 0) + " lignes")}
    ${row("Classement (Coupe du Monde)", r.standings_world, (r.standings_world && r.standings_world.groups || 0) + " groupes")}
    ${row("MVP du jour", r.mvp, (r.mvp && r.mvp.name || "") + (r.mvp && r.mvp.featured ? (" · photo " + r.mvp.featured) : ""))}
    ${row("Actualités", r.news, (r.news && r.news.count || 0) + " titres")}
    ${row("Ligue 1 Algérie", r.algeria, (r.algeria && r.algeria.rows || 0) + " équipes")}
  </tbody></table>
  <p class="small muted" style="margin-top:8px">Durée : ${r.ms || 0} ms · ${r.ok ? badge("global OK", "ok") : badge("partiel", "warn")}</p>`;
  toast(r.ok ? "API sportive OK" : "API sportive partielle", r.ok ? "ok" : "bad");
  loadSports();
}
async function clearSportsCache() {
  const d = await api("/api/sports/clear-cache", { method: "POST" });
  toast(d.ok ? ("Cache MVP vidé (" + (d.cleared || 0) + " fichiers)") : (d.error || "Échec"), d.ok ? "ok" : "bad");
}
async function loadSportsCrashes() {
  const el = $("#sp-crashes"); if (!el) return;
  el.innerHTML = skel(2);
  const d = await api("/api/sports/crashes");
  const rows = d.crashes || [];
  el.innerHTML = rows.length
    ? `<table><thead><tr><th>#</th><th>Date</th><th>Version</th><th>Source</th><th>Où</th><th></th></tr></thead><tbody>` +
      rows.map(c => `<tr><td>${c.id}</td><td class="small">${fmt(c.ts)}</td><td>${esc(c.app_version || "—")}</td><td class="small">${esc(c.source || "—")}</td><td class="small">${esc(c.where_txt || "—")}</td><td><button class="btn" onclick="showCrash(${c.id})">Trace</button></td></tr>`).join("") + `</tbody></table>`
    : empty("Aucun rapport de crash.");
  window.__sportsCrashes = rows;
}
function showCrash(id) {
  const c = (window.__sportsCrashes || []).find(x => x.id === id);
  if (!c) return;
  openModal(`Crash #${id} · ${c.where_txt || ""}`, `<pre class="small" style="white-space:pre-wrap;max-height:60vh;overflow:auto">${esc(c.trace || "")}</pre>`, null, "Fermer");
}
async function clearSportsCrashes() {
  const d = await api("/api/sports/clear-crashes", { method: "POST" });
  toast(d.ok ? "Rapports vidés" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  loadSportsCrashes();
}

/* ---------- init ---------- */
document.addEventListener("DOMContentLoaded", () => {
  setTheme(localStorage.getItem("dt_theme") || "dark");
  ccInitLang();
  var savedLang = "fr"; try { savedLang = localStorage.getItem("dilan_lang") || "fr"; } catch (e) {}
  applyLang(savedLang);
  $("#apibase").textContent = API;
  $$(".navlink").forEach(a => a.onclick = () => nav(a.dataset.tab));
  $("#theme").onclick = toggleTheme;
  $("#logout").onclick = logout;
  $("#burger").onclick = openSidebar;
  $("#scrim").onclick = closeSidebar;
  $("#modal-ok").onclick = async () => { if (modalOk) await modalOk(); };
  $("#modal").addEventListener("click", e => { if (e.target.id === "modal") closeModal(); });
  if (ACCESS) boot(); else showLogin();
});
window.addEventListener("popstate", () => { if (ME) nav(tabFromLocation(), false); });
window.addEventListener("hashchange", () => { if (ME) nav((location.hash || "").replace("#", "") || "dash", false); });
/* ==================== LIVE CREATOR ==================== */
const LC = { sources: [], session: null, stream: null, ctx: null, analyser: null, raf: 0, devices: [] };
let LC_POLICY = null;

async function loadLive() {
  const [pol, src, sess] = await Promise.all([
    api("/api/broadcast/policy"), api("/api/broadcast/sources"), api("/api/broadcast/sessions")
  ]);
  LC.sources = (src && src.sources) || [];
  const list = (sess && sess.sessions) || [];
  LC.session = list[0] || null;

  // politique TikTok
  const p = LC_POLICY = (pol && pol.ok) ? pol : null;
  const box = $("#lc-policy");
  if (box) {
    if (p) {
      box.innerHTML =
        `<div><span class="badge ok">rtmp fourni par tiktok</span> ${esc(p.tiktok.rtmp_provided_by_tiktok)}</div>` +
        `<div><span class="badge warn">éligibilité</span> ${esc(p.tiktok.not_granted_to_everyone)}</div>` +
        `<div><span class="badge bad">aucune fausse clé</span> ${esc(p.tiktok.no_fake_keys)}</div>` +
        `<div><span class="badge">moteur</span> ${esc(p.engine)}</div>`;
    } else box.innerHTML = empty("Politique indisponible.");
  }

  // sources -> select + table
  const sel = $("#lc-source");
  if (sel) {
    const choose = LC.session && LC.session.source_id ? String(LC.session.source_id) : "";
    sel.innerHTML = `<option value="">— aucune (caméra directe) —</option>` + LC.sources.map(s =>
      `<option value="${s.id}" ${String(s.id) === choose ? "selected" : ""}>${esc(s.label || s.kind)} · ${esc(s.permission)}</option>`).join("");
  }
  const tb = $("#lc-sources");
  if (tb) {
    tb.innerHTML = LC.sources.length ? `<table><thead><tr><th>Source</th><th>Type</th><th>Droits</th><th></th></tr></thead><tbody>` +
      LC.sources.map(s => `<tr>
        <td>${esc(s.label || "—")}</td>
        <td class="small mono">${esc(s.kind)}</td>
        <td>${s.permission === "granted" ? badge("granted", "ok") : s.permission === "denied" ? badge("denied", "bad") : badge("en attente", "warn")}</td>
        <td class="small">${s.permission === "granted" ? "" :
          `<button class="btn sm" onclick="lcGrant(${s.id},true)">Valider les droits</button>
           <button class="btn sm" onclick="lcGrant(${s.id},false)">Refuser</button>`}</td>
      </tr>`).join("") + `</tbody></table>` : empty("Aucune source déclarée.");
  }

  // session -> form + state
  if (LC.session) {
    const s = LC.session;
    setVal("#lc-rtmp", s.rtmp_url || "");
    setVal("#lc-layout", s.layout || "9:16");
    setVal("#lc-res", s.resolution || "1080x1920");
    setVal("#lc-br", s.bitrate_kbps || 3500);
    setVal("#lc-fps", s.fps || 30);
    setVal("#lc-key", "");
    lcLayoutChanged();
  }
  lcRenderState();
  lcSourceChanged();
  loadLivePreviewDevices();
}

function setVal(sel, v) { const el = $(sel); if (el) el.value = v; }
function lcRenderState() {
  const k = $("#lc-state"); if (!k) return;
  const s = LC.session;
  if (!s) { k.innerHTML = kpi("Session", "—", "enregistrez une session pour commencer") ; $("#lc-prod").innerHTML = ""; return; }
  const kind = s.status === "live" ? "ok" : s.status === "ended" ? "" : s.status === "error" ? "bad" : "warn";
  k.innerHTML =
    kpi("Statut", s.status, s.health || "—", kind === "ok") +
    kpi("Format", s.layout, (s.resolution || "") + " · " + (s.fps || 0) + " fps") +
    kpi("Débit", (s.bitrate_kbps || 0) + " kbps", "audio " + (s.audio_kbps || 0) + " kbps") +
    kpi("Clé de flux", s.key_set ? "enregistrée" : "absente", s.key_tag ? "empreinte " + s.key_tag : "chiffrée AES-256-GCM", !!s.key_set);
  const prod = $("#lc-prod");
  if (prod && s.id) lcProd(s.id);
}

function lcSourceChanged() {
  const sel = $("#lc-source"), box = $("#lc-perm");
  if (!sel || !box) return;
  const s = LC.sources.find(x => String(x.id) === sel.value);
  if (!s) { box.innerHTML = `<span class="badge">source locale</span> caméra / micro : autorisé par défaut`; return; }
  box.innerHTML = s.permission === "granted"
    ? `<span class="badge ok">droits validés</span> rediffusion autorisée`
    : s.permission === "denied"
      ? `<span class="badge bad">refusé</span> cette source ne peut pas être rediffusée`
      : `<span class="badge warn">en attente</span> validation administrateur requise avant de démarrer`;
}

async function lcGrant(id, granted) {
  const d = await api(`/api/broadcast/sources/${id}/permission`, { method: "POST", body: JSON.stringify({ granted: !!granted }) });
  toast(d.ok ? (granted ? "Droits validés" : "Source refusée") : (d.error || "Échec"), d.ok ? "ok" : "bad");
  loadLive();
}

async function lcAddSource() {
  const body = JSON.stringify({ kind: $("#lc-kind").value, label: $("#lc-label").value || "", ref: $("#lc-label").value || "" });
  const d = await api("/api/broadcast/sources", { method: "POST", body });
  toast(d.ok ? "Source ajoutée (" + d.permission + ")" : (d.error || "Échec"), d.ok ? (d.permission === "granted" ? "ok" : "warn") : "bad");
  loadLive();
}

function lcLayoutChanged() {
  const l = $("#lc-layout"), r = $("#lc-res");
  if (!l || !r) return;
  const portrait = l.value === "9:16";
  if (portrait && !["1080x1920", "720x1280"].includes(r.value)) r.value = "1080x1920";
  if (!portrait && !["1920x1080", "1280x720"].includes(r.value)) r.value = "1920x1080";
}

async function lcEnsureSession() {
  if (LC.session && LC.session.id) return LC.session.id;
  const src = $("#lc-source").value;
  const body = {
    title: "Live " + new Date().toLocaleString(),
    layout: $("#lc-layout").value, resolution: $("#lc-res").value,
    fps: +$("#lc-fps").value || 30, bitrate_kbps: +$("#lc-br").value || 3500,
    rtmp_url: $("#lc-rtmp").value || ""
  };
  if (src) body.source_id = +src;
  const d = await api("/api/broadcast/sessions", { method: "POST", body: JSON.stringify(body) });
  if (!d.ok) { toast(d.error || "Création impossible", "bad"); return 0; }
  LC.session = d.session;
  return d.session.id;
}

async function lcSaveSession() {
  const id = await lcEnsureSession();
  if (!id) return;
  const body = {
    layout: $("#lc-layout").value, resolution: $("#lc-res").value,
    fps: +$("#lc-fps").value || 30, bitrate_kbps: +$("#lc-br").value || 3500,
    rtmp_url: $("#lc-rtmp").value || ""
  };
  const src = $("#lc-source").value;
  if (src) body.source_id = +src;
  if ($("#lc-key").value) body.stream_key = $("#lc-key").value;
  const d = await api(`/api/broadcast/sessions/${id}`, { method: "POST", body: JSON.stringify(body) });
  toast(d.ok ? "Session enregistrée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  $("#lc-key").value = "";
  loadLive();
}

async function lcTest() {
  const id = await lcEnsureSession();
  if (!id) return;
  await lcSaveSession();
  const d = await api(`/api/broadcast/sessions/${id}/test`, { method: "POST", body: "{}" });
  const r = d.result || {};
  toast(d.ok ? `Ingest joignable (${r.scheme || "rtmp"} ${r.host || ""}:${r.port || ""} · ${r.ms || 0} ms)` : (r.error || d.error || "Ingest injoignable"),
    d.ok ? "ok" : "bad");
  loadLive();
}

async function lcStart() {
  const id = await lcEnsureSession();
  if (!id) return;
  await lcSaveSession();
  const d = await api(`/api/broadcast/sessions/${id}/start`, { method: "POST", body: "{}" });
  if (!d.ok) { toast(d.code === "PERMISSION_REQUIRED" ? "Droits de rediffusion non validés" : (d.error || "Démarrage refusé"), "bad"); return; }
  toast("Session LIVE côté DilanTV — la sortie est produite par OBS/FFmpeg", "warn");
  loadLive();
}

async function lcStop() {
  if (!LC.session || !LC.session.id) { toast("Aucune session active", "warn"); return; }
  const d = await api(`/api/broadcast/sessions/${LC.session.id}/stop`, { method: "POST", body: "{}" });
  toast(d.ok ? "Diffusion arrêtée" : (d.error || "Échec"), d.ok ? "ok" : "bad");
  loadLive();
}

async function lcProd(id) {
  const d = await api(`/api/broadcast/sessions/${id}/production`);
  const box = $("#lc-prod"); if (!box) return;
  if (!d.ok) { box.innerHTML = ""; return; }
  const p = d.production || {};
  const obs = p.obs || {};
  box.innerHTML = `<table><thead><tr><th>Réglage OBS</th><th>Valeur</th></tr></thead><tbody>
      <tr><td>Service</td><td class="mono">Custom</td></tr>
      <tr><td>Serveur</td><td class="mono">${esc(obs.settings?.server || "—")}</td></tr>
      <tr><td>Clé</td><td class="mono">${esc(obs.settings?.key || "********")}</td></tr>
      <tr><td>Vidéo</td><td class="mono">${esc(obs.video?.output || "")} · ${esc(obs.video?.fps || "")} fps</td></tr>
      <tr><td>Débit</td><td class="mono">${esc(obs.output?.bitrate_kbps || "")} kbps</td></tr>
    </tbody></table>
    <div class="row" style="margin-top:8px"><button class="btn sm" onclick="lcCopyFfmpeg()">Copier la commande FFmpeg</button></div>
    <p class="small mono" id="lc-ffmpeg" style="margin-top:8px;word-break:break-all;color:var(--muted)">${esc(p.ffmpeg || "")}</p>`;
  LC.ffmpeg = p.ffmpeg || "";
}
function lcCopyFfmpeg() {
  if (!LC.ffmpeg) return;
  navigator.clipboard?.writeText(LC.ffmpeg).then(() => toast("Commande copiée", "ok"), () => toast("Copie impossible", "bad"));
}

/* aperçu local (caméra/micro) */
async function loadLivePreviewDevices() {
  const cam = $("#lc-cam"), mic = $("#lc-mic");
  if (!cam || !mic || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    LC.devices = devs;
    const cams = devs.filter(d => d.kind === "videoinput");
    const mics = devs.filter(d => d.kind === "audioinput");
    cam.innerHTML = (cams.length ? cams : [{ deviceId: "", label: "Caméra par défaut" }])
      .map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || "Caméra " + (i + 1))}</option>`).join("");
    mic.innerHTML = (mics.length ? mics : [{ deviceId: "", label: "Micro par défaut" }])
      .map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || "Micro " + (i + 1))}</option>`).join("");
  } catch (e) { /* permission refusée : la liste reste vide */ }
}

async function lcPreviewStart() {
  const video = $("#lc-video"); if (!video || !navigator.mediaDevices?.getUserMedia) { toast("Aperçu non disponible dans ce navigateur", "warn"); return; }
  lcPreviewStop();
  const camId = $("#lc-cam")?.value, micId = $("#lc-mic")?.value;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: camId ? { deviceId: { exact: camId } } : true,
      audio: micId ? { deviceId: { exact: micId } } : true
    });
    LC.stream = stream;
    video.srcObject = stream;
    $("#lc-preview-off").style.display = "none";
    const tr = stream.getVideoTracks()[0];
    if (tr) { const st = tr.getSettings(); $("#lc-dev").textContent = (st.width || "?") + "×" + (st.height || "?") + " @" + (st.frameRate ? Math.round(st.frameRate) : "?"); }
    LC.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = LC.ctx.createMediaStreamSource(stream);
    LC.analyser = LC.ctx.createAnalyser(); LC.analyser.fftSize = 512;
    src.connect(LC.analyser);
    const buf = new Uint8Array(LC.analyser.frequencyBinCount);
    const tick = () => {
      if (!LC.analyser) return;
      LC.analyser.getByteFrequencyData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i];
      const lvl = Math.min(100, Math.round((sum / buf.length) * 2.2));
      const el = $("#lc-level"); if (el) el.style.width = lvl + "%";
      LC.raf = requestAnimationFrame(tick);
    };
    tick();
    await loadLivePreviewDevices();
  } catch (e) {
    toast("Caméra/micro refusés : " + (e.name || e.message), "bad");
  }
}
function lcPreviewRestart() { if (LC.stream) lcPreviewStart(); }
function lcPreviewStop() {
  if (LC.raf) { cancelAnimationFrame(LC.raf); LC.raf = 0; }
  if (LC.stream) { LC.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} }); LC.stream = null; }
  if (LC.ctx) { try { LC.ctx.close(); } catch (e) {} LC.ctx = null; LC.analyser = null; }
  const v = $("#lc-video"); if (v) v.srcObject = null;
  const off = $("#lc-preview-off"); if (off) off.style.display = "grid";
  const lv = $("#lc-level"); if (lv) lv.style.width = "0";
}

// Dilan TV — Cloud Admin (frontend réel connecté à l'API Worker)
const API = (window.DILANTV_API || "").replace(/\/+$/, "");
let ACCESS = localStorage.getItem("dt_access") || "";
let REFRESH = localStorage.getItem("dt_refresh") || "";

const $ = (s) => document.querySelector(s);
document.addEventListener("DOMContentLoaded", () => {
  $("#apibase").textContent = API;
  document.querySelectorAll("nav button").forEach((b) => b.onclick = () => tab(b.dataset.tab));
  if (ACCESS) boot(); else showLogin();
});

function showLogin() { $("#login").classList.remove("hidden"); $("#app").classList.add("hidden"); }
function showApp() { $("#login").classList.add("hidden"); $("#app").classList.remove("hidden"); $("#logout").classList.remove("hidden"); }

async function boot() {
  try {
    const me = await api("/api/auth/me");
    if (!me.ok) return logout();
    $("#who").textContent = (me.user.email || "") + " (" + (me.user.role || "") + ")";
    showApp(); tab("dash");
  } catch { logout(); }
}

async function raw(path, opts = {}) {
  opts.headers = Object.assign({ "content-type": "application/json" }, opts.headers || {});
  if (ACCESS) opts.headers.authorization = "Bearer " + ACCESS;
  const r = await fetch(API + path, opts);
  let j = {}; try { j = await r.json(); } catch {}
  return { status: r.status, body: j };
}
async function refresh() {
  if (!REFRESH) return false;
  const r = await fetch(API + "/api/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: REFRESH }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) return false;
  ACCESS = j.access_token; REFRESH = j.refresh_token;
  localStorage.setItem("dt_access", ACCESS); localStorage.setItem("dt_refresh", REFRESH);
  return true;
}
async function api(path, opts = {}) {
  let r = await raw(path, opts);
  if (r.status === 401 && await refresh()) r = await raw(path, opts);
  return r.body;
}

async function login() {
  const email = $("#email").value.trim(), password = $("#password").value;
  const r = await raw("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  if (!r.body.ok) { $("#logmsg").textContent = r.body.error || ("HTTP " + r.status); return; }
  ACCESS = r.body.access_token; REFRESH = r.body.refresh_token;
  localStorage.setItem("dt_access", ACCESS); localStorage.setItem("dt_refresh", REFRESH);
  boot();
}
async function registerFirst() {
  const email = $("#email").value.trim(), password = $("#password").value;
  const r = await raw("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) });
  if (!r.body.ok) { $("#logmsg").textContent = r.body.error || ("HTTP " + r.status); return; }
  login();
}
async function logout() {
  try { await raw("/api/auth/logout", { method: "POST" }); } catch {}
  ACCESS = ""; REFRESH = ""; localStorage.removeItem("dt_access"); localStorage.removeItem("dt_refresh");
  showLogin();
}
function toggleTheme() { document.body.classList.toggle("light"); }

function tab(name) {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  ["dash","users","devices","channels","playlists","sources","maint","logs","ai","agents","activation","version"].forEach((t) =>
    $("#tab-" + t).classList.toggle("hidden", t !== name));
  if (name === "dash") loadDash();
  if (name === "users") loadUsers();
  if (name === "devices") loadDevices();
  if (name === "channels") loadChannels();
  if (name === "playlists") loadPlaylists();
  if (name === "sources") loadSources();
  if (name === "maint") loadMaint();
  if (name === "logs") loadLogs();
  if (name === "ai") loadAI();
  if (name === "agents") { loadAgents(); }
  if (name === "activation") loadActivation();
  if (name === "version") loadVersion();
}

function stat(k, v) { return "<div><b>" + k + "</b><span>" + (v == null ? "—" : v) + "</span></div>"; }
async function loadDash() {
  const d = await api("/api/admin");
  if (!d.ok) { $("#dashstats").textContent = d.error || "erreur"; return; }
  const s = d.stats;
  $("#dashstats").innerHTML = stat("Utilisateurs", s.users) + stat("Appareils", s.devices) +
    stat("Chaînes", s.channels) + stat("Sources IPTV", s.sources) + stat("Tests flux", s.tests);
}
async function loadUsers() {
  const d = await api("/api/users");
  if (!d.ok) { $("#users").textContent = d.error; return; }
  $("#users").innerHTML = "<table><tr><th>ID</th><th>Email</th><th>Rôle</th><th></th></tr>" +
    d.users.map((u) => "<tr><td>" + u.id + "</td><td>" + esc(u.email) + "</td><td>" + esc(u.role) +
      "</td><td><button class='ghost' onclick=\"delUser(" + u.id + ")\">✕</button></td></tr>").join("") + "</table>";
}
async function addUser() {
  const email = $("#u-email").value.trim(), password = $("#u-pass").value, role = $("#u-role").value;
  const d = await api("/api/users", { method: "POST", body: JSON.stringify({ email, password, role }) });
  if (!d.ok) return alert(d.error); loadUsers();
}
async function delUser(id) { if (confirm("Supprimer ?")) { await api("/api/users/" + id, { method: "DELETE" }); loadUsers(); } }

async function loadDevices() {
  const d = await api("/api/devices");
  if (!d.ok) { $("#devices").textContent = d.error; return; }
  $("#devices").innerHTML = "<table><tr><th>ID</th><th>User</th><th>Nom</th><th>Plateforme</th><th>Version</th><th>Vu</th></tr>" +
    d.devices.map((x) => "<tr><td>" + x.id + "</td><td>" + x.user_id + "</td><td>" + esc(x.name) + "</td><td>" +
      esc(x.platform) + "</td><td>" + esc(x.app_version) + "</td><td>" + ts(x.last_seen) + "</td></tr>").join("") + "</table>";
}
async function loadChannels() {
  const d = await api("/api/channels");
  if (!d.ok) { $("#channels").textContent = d.error; return; }
  $("#channels").innerHTML = "<table><tr><th>ID</th><th>Nom</th><th>Catégorie</th><th>URL</th></tr>" +
    d.channels.slice(0, 300).map((c) => "<tr><td>" + c.id + "</td><td>" + esc(c.name) + "</td><td>" + esc(c.category) +
      "</td><td class='small'>" + esc((c.url || "").slice(0, 60)) + "</td></tr>").join("") + "</table>";
}
async function addChannel() {
  const name = $("#c-name").value.trim(), url = $("#c-url").value.trim(), category = $("#c-cat").value.trim();
  const body = JSON.stringify({ name, url, category });
  // pas d'endpoint POST channels public -> admin via iptv source import ; on prévient
  alert("Les chaînes s'importent via une source M3U (onglet IPTV Sources).");
}
async function loadPlaylists() {
  const d = await api("/api/playlists");
  if (!d.ok) { $("#playlists").textContent = d.error; return; }
  $("#playlists").innerHTML = "<table><tr><th>ID</th><th>Nom</th><th>URL</th><th>Créé</th></tr>" +
    d.playlists.map((p) => "<tr><td>" + p.id + "</td><td>" + esc(p.name) + "</td><td class='small'>" + esc(p.url) +
      "</td><td>" + ts(p.created_at) + "</td></tr>").join("") + "</table>";
}
async function loadSources() {
  const d = await api("/api/iptv/sources");
  if (!d.ok) { $("#sources").textContent = d.error; return; }
  $("#sources").innerHTML = "<table><tr><th>Nom</th><th>Type</th><th>URL</th><th>État</th><th></th></tr>" +
    d.sources.map((s) => "<tr><td>" + esc(s.name) + "</td><td>" + esc(s.kind) + "</td><td class='small'>" +
      esc((s.url || "").slice(0, 50)) + "</td><td><span class='tag'>" + esc(s.status) + "</span></td><td>" +
      "<button class='ghost' onclick=\"delSource(" + s.id + ")\">✕</button></td></tr>").join("") + "</table>";
}
async function addSource() {
  const name = $("#s-name").value.trim(), url = $("#s-url").value.trim();
  const d = await api("/api/iptv/sources", { method: "POST", body: JSON.stringify({ name, url, kind: "m3u" }) });
  if (!d.ok) return alert(d.error); loadSources();
}
async function delSource(id) { if (confirm("Supprimer la source ?")) { await api("/api/iptv/sources?id=" + id, { method: "DELETE" }); loadSources(); } }
async function loadMaint() {
  const d = await api("/api/iptv/maintenance");
  if (!d.ok) { $("#maint").textContent = d.error; return; }
  $("#maint").innerHTML = "<table><tr><th>ID</th><th>Type</th><th>Statut</th><th>Traité</th><th>Fin</th></tr>" +
    d.logs.map((l) => "<tr><td>" + l.id + "</td><td>" + esc(l.kind) + "</td><td><span class='tag'>" + esc(l.status) +
      "</span></td><td>" + (l.processed || 0) + "</td><td>" + ts(l.finished) + "</td></tr>").join("") + "</table>";
}
async function runMaintenance() {
  const d = await api("/api/iptv/maintenance", { method: "POST", body: "{}" });
  alert(d.ok ? "Maintenance programmée (cron)." : d.error); loadMaint();
}
async function loadLogs() {
  const d = await api("/api/iptv/maintenance");
  if (!d.ok) { $("#logs").textContent = d.error; return; }
  $("#logs").innerHTML = "<table><tr><th>ID</th><th>Type</th><th>Statut</th><th>Début</th><th>Fin</th><th>Note</th></tr>" +
    d.logs.map((l) => "<tr><td>" + l.id + "</td><td>" + esc(l.kind) + "</td><td>" + esc(l.status) + "</td><td>" +
      ts(l.started) + "</td><td>" + ts(l.finished) + "</td><td class='small'>" + esc(l.note || "") + "</td></tr>").join("") + "</table>";
}


async function loadAgents() {
  const d = await api("/api/agents");
  if (!d.ok) { $("#agents").textContent = d.error || "erreur"; return; }
  const runs = {}; (d.runs||[]).forEach(r => runs[r.agent] = r);
  $("#agents").innerHTML = "<table><tr><th>Agent</th><th>Mode</th><th>Dernier</th><th>Runs</th><th>Actions</th></tr>" +
    (d.agents||[]).map(a => {
      const r = runs[a.id] || {};
      return "<tr><td>" + a.id + "</td><td>" +
        "<select onchange=\"agentCfg('"+a.id+"','mode',this.value)\">" +
        ["monitor","assisted","autonomous"].map(m=>"<option value='"+m+"'"+(a.mode===m?" selected":"")+">"+m+"</option>").join("") +
        "</select></td><td>" + (a.last_run? new Date(a.last_run*1000).toLocaleString():"—") + "</td>" +
        "<td>" + (r.ok||0) + " ok / " + (r.err||0) + " err</td><td>" +
        "<button class='act' onclick=\"runAgent('"+a.id+"')\">▶ Exécuter</button> " +
        "<button class='ghost' onclick=\"agentCfg('"+a.id+"','enabled',"+(a.enabled?0:1)+")\">"+(a.enabled?"Désactiver":"Activer")+"</button></td></tr>";
    }).join("") + "</table>";
  $("#agentsum").textContent = "Approbations en attente : " + (d.pending||0);
  loadApprovals(); loadAgentLogs();
}
async function runAgent(id) {
  $("#agentsum").textContent = "Exécution de " + id + "…";
  const d = await api("/api/agents/run", { method:"POST", body: JSON.stringify({agent:id}) });
  $("#agentsum").textContent = d.ok ? (id + " → " + d.status + " : " + (d.summary||"")) : ("Erreur: " + (d.error||""));
  loadAgents();
}
async function agentCfg(id, field, val) {
  const body = { agent:id }; body[field] = val;
  await api("/api/agents/config", { method:"POST", body: JSON.stringify(body) });
  loadAgents();
}
async function loadApprovals() {
  const d = await api("/api/agents/approvals");
  if (!d.ok) return;
  $("#approvals").innerHTML = (d.approvals||[]).filter(a=>a.status==="pending").map(a =>
    "<div class='small'><b>"+a.agent+"</b> "+(a.kind||"")+"<br>"+ (a.payload||"").slice(0,120) +
    "<br><button class='act' onclick=\"approve("+a.id+",'approved')\">Approuver</button> " +
    "<button class='ghost' onclick=\"approve("+a.id+",'rejected')\">Rejeter</button></div><hr>").join("") || "Aucune";
}
async function approve(id, status) {
  await api("/api/agents/approve", { method:"POST", body: JSON.stringify({id,status}) });
  loadAgents();
}
async function loadAgentLogs() {
  const d = await api("/api/agents/logs");
  if (!d.ok) return;
  $("#agentlogs").innerHTML = (d.logs||[]).slice(0,25).map(l =>
    new Date(l.ts*1000).toLocaleTimeString() + " ["+l.agent+"] " + l.message).join("<br>");
}

async function loadAI() {
  const d = await api("/api/ai/config");
  if (!d.ok) { $("#ai-status").textContent = d.error || "erreur"; return; }
  $("#ai-enabled").checked = !!d.enabled;
  $("#ai-base").value = d.base || "";
  $("#ai-status").textContent = "Clé configurée: " + (d.has_key ? "oui" : "non") +
    " • dernier test: " + (d.last_test ? new Date(d.last_test*1000).toLocaleString():"—") +
    " • statut: " + (d.last_status || "—");
  if (d.model) {
    const opt = document.createElement("option"); opt.value = d.model; opt.textContent = d.model; opt.selected = true;
    $("#ai-model").appendChild(opt);
  }
  loadModels(true);
}
async function loadModels(keep) {
  const d = await api("/api/ai/models");
  if (!d.ok) { $("#ai-status").textContent = "Modèles: " + (d.error || "échec"); return; }
  const sel = $("#ai-model"); const cur = sel.value;
  sel.innerHTML = "";
  (d.models || []).forEach((m) => { const o = document.createElement("option"); o.value = m.id; o.textContent = m.id; sel.appendChild(o); });
  if (keep && cur) sel.value = cur;
  $("#ai-status").textContent = (d.models||[]).length + " modèles disponibles.";
}
async function saveAI() {
  const body = { enabled: $("#ai-enabled").checked, base: $("#ai-base").value.trim(), model: $("#ai-model").value };
  const k = $("#ai-key").value.trim(); if (k) body.key = k;
  const d = await api("/api/ai/config", { method: "POST", body: JSON.stringify(body) });
  $("#ai-key").value = "";
  $("#ai-status").textContent = d.ok ? ("Enregistré • clé: " + (d.has_key ? "oui" : "non")) : (d.error || "erreur");
}
async function testAI() {
  $("#ai-status").textContent = "Test en cours…";
  const d = await api("/api/ai/test", { method: "POST", body: JSON.stringify({ model: $("#ai-model").value }) });
  $("#ai-status").textContent = d.ok
    ? ("✅ Connexion OK (" + d.latencyMs + " ms) : " + (d.reply || ""))
    : ("❌ Échec HTTP " + d.status + " (" + d.latencyMs + " ms) : " + (d.error || ""));
}

async function loadActivation() {
  const s = await api("/api/app/settings");
  if (s.ok) {
    $("#req-act").checked = !!s.require_activation;
    $("#act-status").textContent = "Activation requise : " + (s.require_activation ? "OUI" : "NON") +
      " • codes actifs : " + (s.active_codes || 0);
  } else {
    $("#act-status").textContent = s.error || "erreur";
  }
  const d = await api("/api/activations");
  if (!d.ok) { $("#activations").textContent = d.error || "erreur"; return; }
  $("#activations").innerHTML = "<table><tr><th>Code</th><th>Plan</th><th>Expire</th><th>Statut</th><th>Note</th><th>Actions</th></tr>" +
    (d.codes || []).map((c) => "<tr><td><b>" + esc(c.code) + "</b></td><td>" + esc(c.plan) + "</td><td>" +
      (c.expires_at ? ts(c.expires_at) : "illimité") + "</td><td><span class='tag'>" + esc(c.status) +
      "</span></td><td class='small'>" + esc(c.note) + "</td><td>" +
      "<button class='ghost' onclick=\"renewActivation('" + c.code + "',30)\">+30j</button> " +
      "<button class='ghost' onclick=\"renewActivation('" + c.code + "',365)\">+1an</button> " +
      "<button class='ghost' onclick=\"delActivation('" + c.code + "')\">✕</button></td></tr>").join("") + "</table>";
}
async function toggleRequireActivation(on) {
  const d = await api("/api/app/settings", { method: "PUT", body: JSON.stringify({ require_activation: on }) });
  $("#act-status").textContent = d.ok ? ("Activation requise : " + (d.require_activation ? "OUI" : "NON")) : (d.error || "erreur");
}
function actPlan() { const v = $("#act-plan").value; if (v !== "custom") $("#act-days").value = v; }
async function addActivation() {
  const days = parseInt($("#act-days").value || "0", 10) || 0;
  const body = { days, code: $("#act-code").value.trim(), note: $("#act-note").value.trim() };
  const d = await api("/api/activations", { method: "POST", body: JSON.stringify(body) });
  if (!d.ok) return alert(d.error || "erreur");
  alert("Code créé : " + d.code + (d.expires_at ? (" • expire " + ts(d.expires_at)) : " • illimité"));
  $("#act-code").value = ""; $("#act-note").value = ""; loadActivation();
}
async function renewActivation(code, days) {
  const d = await api("/api/activations/renew", { method: "POST", body: JSON.stringify({ code, days }) });
  if (!d.ok) return alert(d.error || "erreur");
  loadActivation();
}
async function delActivation(code) {
  if (confirm("Supprimer " + code + " ?")) { await api("/api/activations?code=" + encodeURIComponent(code), { method: "DELETE" }); loadActivation(); }
}

async function loadVersion() {  const d = await api("/api/app/version");
  const v = d.version || {};
  $("#version").innerHTML = "<table><tr><th>Code</th><th>Nom</th><th>URL APK</th><th>Publié</th></tr>" +
    "<tr><td>" + (v.code || 0) + "</td><td>" + esc(v.name || "—") + "</td><td class='small'>" + esc(v.url || "—") +
    "</td><td>" + ts(v.created_at) + "</td></tr></table>";
}

function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function ts(t) { if (!t) return "—"; try { return new Date(t * 1000).toLocaleString(); } catch { return t; } }
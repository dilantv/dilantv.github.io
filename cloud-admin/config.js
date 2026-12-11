// Configuration centralisée de l'API.
// Priorité : ?api=... dans l'URL > localStorage.dt_api > valeur par défaut.
// Après déploiement du Worker, ouvrir l'admin avec :
//   https://dilantv-admin.pages.dev/?api=https://dilantv-api.<SUB>.workers.dev
(function () {
  try {
    var q = new URLSearchParams(location.search).get("api");
    var stored = localStorage.getItem("dt_api");
    if (q) { localStorage.setItem("dt_api", q); }
    window.DILANTV_API = q || stored || "https://dilantv-api.dilantv.workers.dev";
  } catch (e) {
    window.DILANTV_API = "https://dilantv-api.dilantv.workers.dev";
  }
})();
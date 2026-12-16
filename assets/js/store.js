/* Dilan TV — boutique revendeur publique
 * ---------------------------------------------------------------------------
 * Résout la boutique depuis l'URL :
 *   https://dilantv.github.io/<slug>          (nouveau lien propre)
 *   https://dilantv.github.io/<slug>/         (dossier statique généré)
 *   https://dilantv.github.io/store.html?r=4  (ancien lien, compatibilité)
 * Puis charge GET https://ai.smtn.dz/api/public/store?slug=<slug> (ou ?r=<id>).
 */
(function () {
  "use strict";
  var API = "https://ai.smtn.dz";
  var RESERVED = { admin: 1, assets: 1, data: 1, docs: 1, tools: 1, activate: 1, cloud: 1, "cloud-admin": 1, store: 1, reseller: 1, backups: 1, index: 1, terms: 1, privacy: 1, sports: 1, watch: 1, ios: 1 };
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function digits(s) { return String(s || "").replace(/[^\d]/g, ""); }

  $("year").textContent = new Date().getFullYear();
  var tb = $("themeBtn");
  if (tb) tb.addEventListener("click", function () {
    var n = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", n);
    try { localStorage.setItem("dilan_theme", n); } catch (e) {}
  });

  function fail(msg) {
    $("badge").textContent = "Boutique indisponible";
    $("shopTitle").innerHTML = "Boutique <span class='grad'>introuvable</span>";
    $("shopSub").textContent = msg || "Ce lien de revendeur n'est pas valide.";
    $("shopMeta").innerHTML = "";
    $("shopActions").innerHTML = '<a class="btn ghost" href="/#resellers">Trouver un revendeur</a>';
    $("grid").innerHTML = '<div class="empty">Aucun produit à afficher. Retournez à l\'annuaire des revendeurs.</div>';
  }

  var params = new URLSearchParams(location.search);
  var rid = params.get("r") || params.get("reseller") || "";
  var slug = params.get("slug") || params.get("shop") || "";
  if (!rid && !slug) {
    var seg = location.pathname.replace(/^\/+|\/+$/g, "").split("/")[0] || "";
    try { seg = decodeURIComponent(seg); } catch (e) {}
    seg = seg.toLowerCase();
    if (seg && !/\.[a-z0-9]+$/i.test(seg) && !RESERVED[seg] && !/^backups-/.test(seg)) slug = seg;
  }
  var query = rid ? ("r=" + encodeURIComponent(rid)) : (slug ? ("slug=" + encodeURIComponent(slug)) : "");
  if (!query) { fail("Lien incomplet : il manque le nom de la boutique."); return; }

  fetch(API + "/api/public/store?" + query, { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d || !d.ok) return fail(d && d.error ? "Boutique introuvable." : "");
      var r = d.reseller || {}, products = d.products || [], cur = d.currency || "DZD";
      document.title = (r.name || "Revendeur") + " — Boutique Dilan TV";
      $("shopTitle").innerHTML = "Boutique <span class='grad'>" + esc(r.name || "Dilan TV") + "</span>";
      $("shopSub").textContent = "Produits et abonnements Dilan TV disponibles chez ce revendeur agréé. Commande et paiement directement avec lui.";
      var meta = [];
      if (r.city) meta.push("<span>📍 " + esc(r.city) + "</span>");
      if (r.phone) meta.push("<span>📞 " + esc(r.phone) + "</span>");
      if (r.whatsapp) meta.push("<span>💬 WhatsApp disponible</span>");
      $("shopMeta").innerHTML = meta.join("");
      var act = [];
      if (r.whatsapp) act.push('<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/' + digits(r.whatsapp) + '?text=' + encodeURIComponent("Bonjour " + (r.name || "") + ", je viens de votre boutique Dilan TV.") + '">💬 Contacter sur WhatsApp</a>');
      if (r.phone) act.push('<a class="btn ghost" href="tel:+' + digits(r.phone) + '">📞 Appeler</a>');
      if (r.city) act.push('<a class="btn ghost" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(r.city) + '">📍 Localisation</a>');
      $("shopActions").innerHTML = act.join("");

      if (!products.length) { $("grid").innerHTML = '<div class="empty">Aucun produit publié pour le moment. Contactez le revendeur.</div>'; return; }
      $("grid").innerHTML = products.map(function (p) {
        var isMain = p.is_main === 1 || p.kind === "dilantv";
        var wa = r.whatsapp ? ("https://wa.me/" + digits(r.whatsapp) + "?text=" + encodeURIComponent("Bonjour " + (r.name || "") + ", je souhaite commander : " + p.name + " (" + p.price + " " + cur + ").")) : "";
        var tel = r.phone ? ("tel:+" + digits(r.phone)) : "";
        var stock = p.serial_tracked ? (p.stock > 0 ? "En stock · S/N suivi" : "Sur commande") : (p.stock > 0 ? (p.stock + " en stock") : "Disponible sur commande");
        return '<article class="card' + (isMain ? " main" : "") + '">' +
          '<div class="kind">' + esc(isMain ? "Abonnement principal" : (p.kind || "produit")) + '</div>' +
          '<h3>' + esc(p.name) + '</h3>' +
          '<p class="note">' + esc(p.note || (isMain ? "Chaînes, films, séries et sport — inclus avec l'abonnement DilanTV." : "")) + '</p>' +
          '<div class="price">' + esc(p.price) + ' <small>' + esc(cur) + '</small></div>' +
          '<div class="stock ' + (p.stock > 0 ? "ok" : "") + '">' + esc(stock) + '</div>' +
          '<div class="row">' +
            (wa ? '<a class="btn wa" target="_blank" rel="noopener" href="' + wa + '">💬 Commander</a>' : '') +
            (tel ? '<a class="btn ghost" href="' + tel + '">📞</a>' : '') +
          '</div></article>';
      }).join("");
    })
    .catch(function () { fail("Boutique momentanément indisponible. Réessayez plus tard."); });
})();

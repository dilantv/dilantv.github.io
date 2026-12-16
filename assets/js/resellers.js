/* Dilan TV — authorized resellers directory
 * ---------------------------------------------------------------------------
 * Data resolution: GET {API_BASE}/api/public/resellers  ->  data/resellers.json
 * Search by name / city / address, filter by country and availability, empty
 * states, WhatsApp + tel + Google Maps deep links. Optional Leaflet map, lazy
 * loaded only when DILANTV.MAP_ENABLED and coordinates exist.
 *
 * Reseller shape (all fields optional except name):
 *   { id, name, businessName, country, city, address, phone, whatsapp, logo,
 *     mapsUrl, latitude, longitude, openingHours, available, authorized,
 *     description, website, social:{facebook,instagram,telegram,youtube} }
 * ------------------------------------------------------------------------- */
(function () {
  "use strict";

  var T = function (k, p) { return DILANTV.i18n.t(k, p); };
  var state = { all: [], query: "", country: "", availableOnly: false, el: null, loaded: false, source: "" };

  function digits(s) { return String(s || "").replace(/[^\d]/g, ""); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function initials(name) {
    var p = String(name || "?").trim().split(/\s+/);
    return ((p[0] || "?")[0] + (p[1] ? p[1][0] : "")).toUpperCase();
  }
  function hasCoords(r) { return r && r.latitude != null && r.longitude != null && !isNaN(r.latitude) && !isNaN(r.longitude); }
  function mapUrl(r) {
    if (r.mapsUrl) return r.mapsUrl;
    if (hasCoords(r)) return "https://www.google.com/maps/search/?api=1&query=" + r.latitude + "," + r.longitude;
    var q = [r.businessName || r.name, r.address, r.city, r.country].filter(Boolean).join(", ");
    return q ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) : "";
  }
  function dirUrl(r) {
    if (hasCoords(r)) return "https://www.google.com/maps/dir/?api=1&destination=" + r.latitude + "," + r.longitude;
    var q = [r.address, r.city, r.country].filter(Boolean).join(", ");
    return q ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(q) : "";
  }
  function waUrl(r) {
    var num = digits(r.whatsapp || r.phone);
    if (!num) return "";
    return "https://wa.me/" + num + "?text=" + encodeURIComponent(T("res.whatsappMsg"));
  }

  async function fetchJSON(url) {
    var res = await fetch(url, { cache: "no-store", headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  async function load() {
    var chain = (window.DILANTV.SOURCES && DILANTV.SOURCES.resellers) || ["api", "data/resellers.json"];
    for (var i = 0; i < chain.length; i++) {
      try {
        var data;
        if (chain[i] === "api") data = await fetchJSON((window.DILANTV.API_BASE || "") + "/api/public/resellers");
        else if (/\.json$/i.test(chain[i])) data = await fetchJSON(chain[i]);
        else continue;
        state.source = chain[i] === "api" ? "api" : "local";
        return (data && data.resellers) ? data.resellers.filter(valid) : [];
      } catch (e) { /* next source */ }
    }
    state.source = "none";
    throw new Error("no source");
  }
  function valid(r) { return r && r.name && (r.authorized !== false); }

  /* ---- controls ---------------------------------------------------------- */
  function countries(list) {
    var set = {};
    for (var i = 0; i < list.length; i++) if (list[i].country) set[list[i].country] = 1;
    return Object.keys(set).sort();
  }

  function buildControls() {
    var el = state.el;
    var sel = el.querySelector("[data-res-country]");
    if (sel) {
      var cs = countries(state.all);
      var opts = '<option value="">' + T("res.allCountries") + "</option>";
      for (var i = 0; i < cs.length; i++) opts += '<option value="' + esc(cs[i]) + '">' + esc(cs[i]) + "</option>";
      sel.innerHTML = opts;
      sel.value = state.country;
    }
    el.querySelector("[data-res-search]").value = state.query;
    el.querySelector("[data-res-available]").checked = state.availableOnly;
  }

  /* ---- card -------------------------------------------------------------- */
  function cardHTML(r) {
    var logo = r.logo
      ? '<img class="res-logo" src="' + esc(r.logo) + '" alt="' + esc(r.name) + '" loading="lazy" width="64" height="64" onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'res-logo res-logo-fb\',textContent:\'' + esc(initials(r.name)) + '\'}))">'
      : '<span class="res-logo res-logo-fb" aria-hidden="true">' + esc(initials(r.name)) + "</span>";
    var place = [r.city, r.country].filter(Boolean).join(", ");
    var wa = waUrl(r), tel = digits(r.phone) ? "tel:+" + digits(r.phone) : "";
    var mp = mapUrl(r), dr = dirUrl(r);
    var socials = "";
    if (r.social) for (var k in r.social) if (r.social[k]) socials += '<a class="res-soc" href="' + esc(r.social[k]) + '" target="_blank" rel="noopener">' + esc(k) + "</a>";
    if (r.website) socials += '<a class="res-soc" href="' + esc(r.website) + '" target="_blank" rel="noopener">site</a>';

    return '' +
      '<article class="res-card glass" data-id="' + esc(r.id || r.name) + '">' +
        '<div class="res-head">' +
          logo +
          '<div class="res-id">' +
            '<h3>' + esc(r.name) + "</h3>" +
            (r.businessName ? '<p class="res-biz">' + esc(r.businessName) + "</p>" : "") +
            (place ? '<p class="res-place">📍 ' + esc(place) + "</p>" : "") +
          "</div>" +
          '<span class="res-badge' + (r.authorized ? "" : " is-off") + '">' + (r.authorized ? "✓ " + T("res.authorized") : "") + "</span>" +
        "</div>" +
        '<p class="res-avail ' + (r.available ? "is-ok" : "is-off") + '"><i></i>' + (r.available ? T("res.available") : T("res.unavailable")) + "</p>" +
        (r.address ? '<p class="res-addr">' + esc(r.address) + "</p>" : "") +
        (r.openingHours ? '<p class="res-hours">🕒 ' + esc(r.openingHours) + "</p>" : "") +
        (r.description ? '<p class="res-desc">' + esc(r.description) + "</p>" : "") +
        (socials ? '<div class="res-socials">' + socials + "</div>" : "") +
        '<div class="res-cta">' +
          (tel ? '<a class="btn ghost sm" href="' + tel + '">📞 ' + T("res.call") + "</a>" : "") +
          (wa ? '<a class="btn sm wa" href="' + wa + '" target="_blank" rel="noopener">💬 ' + T("res.whatsapp") + "</a>" : "") +
          (mp ? '<a class="btn ghost sm" href="' + mp + '" target="_blank" rel="noopener">🗺 ' + T("res.viewMap") + "</a>" : "") +
          (dr ? '<a class="btn ghost sm" href="' + dr + '" target="_blank" rel="noopener">➤ ' + T("res.directions") + "</a>" : "") +
        "</div>" +
      "</article>";
  }

  function filtered() {
    var q = state.query.trim().toLowerCase();
    return state.all.filter(function (r) {
      if (state.availableOnly && !r.available) return false;
      if (state.country && String(r.country || "").trim() !== state.country) return false;
      if (!q) return true;
      var hay = [r.name, r.businessName, r.city, r.country, r.address].filter(Boolean).join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function renderGrid() {
    var el = state.el;
    var grid = el.querySelector("[data-res-grid]");
    var status = el.querySelector("[data-res-status]");
    var list = filtered();
    if (!state.all.length) {
      grid.innerHTML = '<p class="res-empty">' + T("res.emptyDir") + "</p>";
      status.textContent = "";
      return;
    }
    status.textContent = T("res.results", { n: list.length }) + (state.source === "local" ? " · " + T("common.sourceLocal") : "");
    grid.innerHTML = list.length ? list.map(cardHTML).join("") : '<p class="res-empty">' + T("res.empty") + "</p>";
    if (window.DILANTV && DILANTV.resellersMap) DILANTV.resellersMap.refresh(list);
  }

  /* ---- public mount ------------------------------------------------------ */
  async function mount(el) {
    state.el = el;
    el.querySelector("[data-res-grid]").innerHTML = '<p class="res-empty">' + T("res.loading") + "</p>";
    try {
      state.all = await load();
    } catch (e) {
      state.all = [];
      state.source = "none";
      el.querySelector("[data-res-grid]").innerHTML = '<p class="res-empty is-error">' + T("res.error") + "</p>";
      buildControls();
      wire(el);
      return;
    }
    buildControls();
    wire(el);
    renderGrid();
    if (state.all.some(hasCoords)) mountMap(el);
  }

  function mountMap(el) {
    var host = el.querySelector("[data-res-map]");
    var btn = el.querySelector("[data-res-mapall]");
    if (!host) return;
    if (btn) {
      btn.hidden = false;
      btn.addEventListener("click", function () {
        var cs = state.all.filter(hasCoords);
        var url = cs.length > 1
          ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(cs.map(function (r) { return r.latitude + "," + r.longitude; }).join("/"))
          : mapUrl(cs[0] || {});
        if (url) window.open(url, "_blank", "noopener");
      });
    }
    if (!window.DILANTV.MAP_ENABLED) { host.hidden = true; return; }
    host.hidden = false;
    loadLeaflet().then(function (L) {
      host.innerHTML = "";
      var map = L.map(host, { scrollWheelZoom: false }).setView([0, 0], 2);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      var layer = L.layerGroup().addTo(map);
      var api = {
        refresh: function (list) {
          layer.clearLayers();
          var pts = list.filter(hasCoords);
          pts.forEach(function (r) {
            L.marker([r.latitude, r.longitude]).addTo(layer)
              .bindPopup("<b>" + esc(r.name) + "</b><br>" + esc([r.city, r.country].filter(Boolean).join(", ")) +
                (mapUrl(r) ? '<br><a href="' + mapUrl(r) + '" target="_blank" rel="noopener">' + T("res.viewMap") + "</a>" : ""));
          });
          if (pts.length) map.fitBounds(L.latLngBounds(pts.map(function (r) { return [r.latitude, r.longitude]; })).pad(0.3));
          host.hidden = pts.length === 0;
        }
      };
      window.DILANTV.resellersMap = api;
      api.refresh(filtered());
    }).catch(function () { host.hidden = true; });
  }

  var leafletLoaded = null;
  function loadLeaflet() {
    if (leafletLoaded) return leafletLoaded;
    leafletLoaded = new Promise(function (resolve, reject) {
      if (window.L) return resolve(window.L);
      var css = document.createElement("link");
      css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(css);
      var s = document.createElement("script");
      s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      s.onload = function () { window.L ? resolve(window.L) : reject(); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return leafletLoaded;
  }

  function wire(el) {
    var s = el.querySelector("[data-res-search]");
    var c = el.querySelector("[data-res-country]");
    var a = el.querySelector("[data-res-available]");
    if (s) s.addEventListener("input", function () { state.query = s.value; renderGrid(); });
    if (c) c.addEventListener("change", function () { state.country = c.value; renderGrid(); });
    if (a) a.addEventListener("change", function () { state.availableOnly = a.checked; renderGrid(); });
  }

  window.DILANTV = window.DILANTV || {};
  DILANTV.resellers = {
    mount: mount,
    relabel: function () { if (state.el) { buildControls(); renderGrid(); } },
    _wire: wire
  };
})();

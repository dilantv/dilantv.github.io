/* Dilan TV — landing configuration
 * ---------------------------------------------------------------------------
 * Every download URL, contact detail and social link lives here. Nothing is
 * invented: an empty value disables the corresponding control and the UI shows
 * "Coming soon" instead of a dead link.
 *
 * Override order (highest wins):
 *   1. GET {API_BASE}/api/public/downloads   (admin backend)
 *   2. data/downloads.json                   (static fallback, editable by hand)
 *   3. DILANTV.DOWNLOADS defaults below      (built-in, always present)
 * ------------------------------------------------------------------------- */
window.DILANTV = window.DILANTV || {};

/* Where the admin backend lives. Leave "" when the page is served by the panel
 * itself (same-origin). On GitHub Pages set it to the panel URL, e.g.
 * "https://ai.smtn.dz". CORS is already open on /api/public/*. */
DILANTV.API_BASE = "https://ai.smtn.dz";

/* Canonical public address of this site (used for SEO <link rel=canonical>
 * and og:image absolute URLs). Change if the official domain changes. */
DILANTV.CANONICAL_BASE = "https://dilantv.github.io/";

/* Enable the optional Leaflet map for resellers that have coordinates.
 * Leaflet is lazy-loaded from a CDN only when this is true AND coordinates
 * exist, so a normal page load pulls no external dependency. */
DILANTV.MAP_ENABLED = true;

/* Built-in download defaults. Merged over by data/downloads.json and the API. */
DILANTV.DOWNLOADS = {
  version: "1.214",
  releaseDate: "2026-12-18",
  fileSize: 6669584,                         /* bytes */
  minimumAndroidVersion: "5.0",
  status: "available",                       /* available | coming_soon | maintenance */
  sha256: "43fc6852ba50bcd959b32edb712869a223aa5c373d3bc39550b7f995ebafca48",
  releaseNotes: "Navigation TV fiable, lecteur plein écran paysage, installation iOS simplifiée",

  androidApkUrl: "DilanTV.apk",              /* direct APK (relative or absolute) */
  androidTvApkUrl: "DilanTV.apk",            /* same build, TV install path */
  webAppUrl: "ios",                     /* web-app / PWA entry */
  iosUrl: "ios",                        /* iOS PWA entry (Safari) */
  resellerAppUrl: "https://ai.smtn.dz/admin/reseller", /* espace revendeur reel (panneau ai.smtn.dz) */

  /* Per-target overrides — optional. Any key here wins over the shared value
   * above for that single card (url / size / minAndroid / releaseDate / status). */
  targets: {
    android: {},
    tv: {},
    web: {},
    ios: {}
  }
};

/* Public site details. Empty strings are simply hidden (never faked). */
DILANTV.SITE = {
  brand: "Dilan TV",
  contactEmail: "dilantv@gmail.com",
  contactPhone: "+213550493983",
  contactWhatsApp: "https://wa.me/+213550493983",
  /* Keep the short codes to whatever the panel actually publishes (codes.json). */
  sources: {
    codes: "codes.json",
    panel: "panel.json"
  },
  social: {
    /* e.g. facebook: "https://facebook.com/…", youtube: "", telegram: "" */
  },
  /* Port shown with the server address on the landing page (Xtream / M3U).
   * "" = keep exactly what panel.json provides. 80 forces http, 443 https.
   * This only changes the DISPLAY on the page; the app keeps using panel.json. */
  panelPort: "80"
};

/* Resolution chains, tried in order until one returns valid data. */
DILANTV.SOURCES = {
  downloads: ["api", "data/downloads.json"],
  resellers: ["api", "data/resellers.json"]
};

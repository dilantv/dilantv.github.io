# Dilan TV — landing page upgrade

Download center + authorized resellers directory, added on top of the existing
Dilan TV identity (logo, baby mascot, blue/cyan/purple/neon, glassmorphism),
in three languages: **Français, العربية (RTL), English**.

Nothing was redesigned from scratch — the branding, mascot, palette and the
existing install guides are preserved. The copy is generated from dictionaries,
so a language switch rebuilds every string at once.

---

## 1. File map

| File | Role |
|---|---|
| `landing.html` | The landing page (header, hero, features, download, resellers, guides, contact, footer, iOS sheet) |
| `index.html` | Root entry: instantly redirects to `ios.html` (the web app), forwarding `?query` + `#hash` |
| `assets/css/landing.css` | All styles: themes, glass, neon cards, responsive grid, RTL |
| `assets/js/config.js` | `DILANTV.DOWNLOADS`, `DILANTV.SITE`, API base, source chain |
| `assets/js/i18n.js` | FR/AR/EN dictionaries + `t()` / `apply()` / `setLang()` (RTL aware) |
| `assets/js/downloads.js` | Download manager: cards, streaming progress, SHA-256 verify, retry |
| `assets/js/resellers.js` | Directory: search, country/availability filters, WhatsApp/Maps, optional map |
| `assets/js/landing.js` | Orchestration: theme, nav, tabs, reveal, panel data, iOS sheet |
| `data/downloads.json` | Static download fallback (edited by hand or by the admin) |
| `data/resellers.json` | Static reseller fallback — **empty by design**, see §4 |
| `dilantv-panel/panel.py` | Backend: `resellers` table, `/api/public/*`, admin API, static serving |

Script order at the end of `<body>` matters: config → i18n → downloads → resellers → landing.

---

## 2. Download configuration (3 layers)

Highest priority wins:

1. **`GET {API_BASE}/api/public/downloads`** — the admin backend (live truth)
2. **`data/downloads.json`** — static fallback
3. **`DILANTV.DOWNLOADS`** in `assets/js/config.js` — built-in defaults

Merging is per-key, and per-target overrides live under `targets`.

```js
DILANTV.DOWNLOADS = {
  version: "1.174",
  releaseDate: "2026-12-14",
  fileSize: 6611953,                          // bytes
  minimumAndroidVersion: "5.0",
  status: "available",                        // available | coming_soon | maintenance
  sha256: "6182c64c1057c0ffdef01ff608e7c2e366f0d677e35e6095cf24a9c70aebd26d",
  releaseNotes: "",
  androidApkUrl: "DilanTV.apk",
  androidTvApkUrl: "DilanTV.apk",
  webAppUrl: "ios.html",
  iosUrl: "ios.html",
  targets: { android:{}, tv:{}, web:{}, ios:{} }
};
```

**Rule — no fake links.** If a URL is empty *or* its `status` is `coming_soon`,
the button is disabled and shows “Coming soon / قريباً / Bientôt disponible”.
Nothing is ever pointed at a placeholder address.

The four cards (Android APK, Android TV, Web app, iOS) each show: icon, version,
size, update date, minimum Android (where relevant), availability badge and a
short install instruction. Web/iPhone cards open in the browser; Android/TV
cards run the download manager.

### Download manager behaviour
- Streams the file with `fetch` + `ReadableStream`, so real progress is shown
  whenever the server sends `Content-Length`.
- Streams the bytes into a Blob, computes **SHA-256** with `crypto.subtle` and
  compares it with the configured `sha256`. Outcomes: verified ✓ / mismatch
  (blocks the save) / not available (skipped, still downloadable).
- Saves via `<a download>` with MIME `application/vnd.android.package-archive`.
  It **never executes** the file — Android always asks the user to confirm.
- States: *preparing → downloading → verifying → done / error*. Double clicks are
  blocked while a transfer is running. On CORS/network failure it falls back to a
  direct link and offers **Retry**.

---

## 3. Publish a new APK version

```bash
# 1. put the fresh build where the panel serves it from
cp DilanTV.apk  ~/dilantv-web/DilanTV.apk
#    (and/or the path in the setting "apk_path")

# 2. checksum + size (the panel also computes sha256 by itself)
sha256sum DilanTV.apk          # -> paste into data/downloads.json "sha256"
stat -c%s  DilanTV.apk         # -> "fileSize"

# 3. update the panel's version.json (code, name, size, sha1, built)

# 4. update data/downloads.json: version, releaseDate, fileSize, sha256
#    (or skip 4 if the site reads /api/public/downloads — it reads the real APK)
```

With the backend in the chain you do **not** touch the front-end at all: the
panel derives version/date/size/sha256 from `version.json` and the APK on disk,
and re-hashes the file automatically when it changes.

---

## 4. Resellers — data + adding one

The directory is **empty by design** (no invented businesses). Until you add
real ones, the section shows “L’annuaire des revendeurs agréés arrive bientôt.”

Data source order: `GET {API_BASE}/api/public/resellers` → `data/resellers.json`.

```json
{
  "resellers": [
    {
      "id": "reseller-001",
      "name": "RESELLER NAME",
      "businessName": "BUSINESS NAME",
      "country": "Algeria",
      "city": "CITY",
      "address": "FULL ADDRESS",
      "phone": "213XXXXXXXXX",
      "whatsapp": "213XXXXXXXXX",
      "logo": "",
      "mapsUrl": "",
      "latitude": null,
      "longitude": null,
      "openingHours": "",
      "available": true,
      "authorized": true,
      "description": "",
      "website": "",
      "social": { "facebook": "", "instagram": "", "telegram": "" }
    }
  ]
}
```

**How to add a reseller**

- *No backend:* append an object to the `resellers` array in
  `data/resellers.json` and deploy. Only `name` is required; `authorized:false`
  hides the entry from the public list.
- *With the backend:* one admin call (see §5) — it is stored in SQLite and
  appears immediately, no redeploy.

Field notes:
- `phone` / `whatsapp` must be **international format, digits only** (no `+`,
  spaces or dashes). The card builds `tel:` and `https://wa.me/<digits>`.
- `whatsapp` opens with the prefilled message *“Hello, I found your contact on
  the official DilanTV website. I would like to get DilanTV.”* (translated per
  language).
- `latitude` / `longitude` enable the “View all on the map” button and, when
  `DILANTV.MAP_ENABLED = true` in `config.js`, an embedded Leaflet map (lazy
  loaded). `mapsUrl` alone still works for the single “View on map” button.

Search matches name, business name, city, country and address. Filters: country
dropdown (built from the data) and an availability checkbox. Layout: 3 cards
desktop / 2 tablet / 1 mobile. Empty result and error states are handled.

---

## 5. Backend integration (`dilantv-panel/panel.py`)

Added to the existing Python `http.server` + SQLite architecture (reuses
`settings`, `rows`, `run`, the `admin_ok()` Basic-auth guard):

**Public (no auth, CORS `*`)**
| Route | Returns |
|---|---|
| `GET /api/public/downloads` | version, releaseDate, fileSize, minimumAndroidVersion, status, sha256, URLs, updatedAt |
| `GET /api/public/resellers` | `{resellers:[…public fields…], count, updatedAt}` |

Only visitor-facing fields are exposed — no admin notes, no credentials.

**Admin (Basic auth)**
| Route | Body |
|---|---|
| `GET /api/resellers` | all rows (incl. inactive) |
| `POST /api/resellers/save` | one reseller object → upsert |
| `POST /api/resellers/delete` | `{"id":"…"}` |
| `GET /api/downloads` | same payload as the public one |
| `POST /api/downloads/save` | `dl_version, dl_release_date, dl_min_android, dl_status, dl_sha256, dl_release_notes, dl_android_url, dl_tv_url, dl_web_url, dl_ios_url` |

```bash
# add a reseller (replace admin:pass)
curl -u admin:PASS -X POST http://127.0.0.1:8088/api/resellers/save \
  -H 'Content-Type: application/json' \
  -d '{"id":"res-001","name":"Exemple","city":"Blida","country":"Algeria",
       "phone":"213555000000","whatsapp":"213555000000",
       "latitude":36.47,"longitude":2.83,"available":true,"authorized":true}'

# point the Android button somewhere else
curl -u admin:PASS -X POST http://127.0.0.1:8088/api/downloads/save \
  -H 'Content-Type: application/json' \
  -d '{"dl_status":"available","dl_min_android":"5.0"}'
```

Point the static site at the panel with `DILANTV.API_BASE` in
`assets/js/config.js` (leave `""` when the panel serves the page itself — then
the API is same-origin). The page degrades gracefully: if the API is down it
falls back to `data/*.json`, and if that is missing too it shows the built-in
defaults / an honest error — never stale data dressed as live.

### Static serving
`panel.py` now also serves the upgraded site from `dilantv-web/` (`WEB_ROOT`):
`/` → `index.html`, plus `/assets/*`, `/data/*`, images, APK, etc. It is
path-traversal safe and only kicks in after every existing route, so
`/admin`, `/DilanTV.apk`, `/version.json`, `/codes.json` … behave exactly as
before. If `index.html` is absent it falls back to the old `landing.html`.

---

## 6. Test checklist

Verified locally (throwaway instance on :8099, then live on :8088):

- [x] `GET /` serves the new page; all local refs resolve (15/15), HTML balanced
- [x] `/assets/css/landing.css`, all JS → `200` with correct MIME
- [x] `/api/public/downloads` → real version/size/sha256; `/api/public/settings` absent
- [x] `/api/public/resellers` → empty by default; full row round-trips (floats, social JSON)
- [x] admin CRUD: save → appears in public → delete → gone; unauthenticated `/api/resellers` → `401`
- [x] path traversal (`/../dilantv-panel/panel.py`) → `404`
- [x] APK served as `application/vnd.android.package-archive` with Content-Disposition
- [x] JS loads under Node: config merge (api wins > json > inline), `fmtBytes`, i18n in 3 languages, RTL flag — 22/22 assertions pass
- [x] i18n parity: 149 keys × 3 languages, no missing key referenced by the page
- [ ] Manual pass in a real browser (theme toggle, language switch, a live download with progress + SHA, filters, WhatsApp/Maps links) — do this after deploy

---

## 7. Security — read this

Two live secrets are exposed in this project and should be rotated:

1. A `thk_live_…` API key was pasted into the working session — treat it as
   burned and rotate it.
2. The `dilantv-web` git remote URL embeds a GitHub token
   (`gho_…` in `git remote -v`). Anyone who sees the repo config has push
   access. Rotate it and use a credential helper or SSH instead.

Also: keep `data/resellers.json` and the DB free of anything you would not show
a visitor — the public endpoints serve exactly the fields listed in §5.

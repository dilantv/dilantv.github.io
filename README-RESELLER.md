# Dilan TV — reseller portal

A login-protected space for resellers, added to the download center. Each
reseller sees **their own market's real tariffs** — never a converted price.

## What it is

| Piece | File |
|---|---|
| Portal page (SPA) | `reseller.html` |
| Portal logic | `assets/js/reseller-portal.js` |
| Portal styles | `assets/css/reseller.css` |
| PWA manifest / SW | `reseller.webmanifest`, `reseller-sw.js` |
| Pricing model | `dilantv-panel/pricing.json` (private) + `dilantv-panel/PRICING.md` |
| Download card | target `reseller` in `assets/js/downloads.js` |

The download section gains an **“Application revendeur”** card (full width on
desktop). With no URL/status it disables to “Coming soon”, like every other card.

## Login & credentials

Resellers sign in with a **username + password** the administrator issues.
Passwords are stored as **PBKDF2-SHA256** (120 000 iterations, per-user salt) —
never in clear text. A successful login returns a **Bearer token** (30-day
session); the portal keeps it in `localStorage`.

Create / update an account (Basic-auth admin):

```bash
curl -u admin:PASS -X POST http://127.0.0.1:8088/api/reseller-accounts/save \
  -H 'Content-Type: application/json' -d '{
    "username":"karim", "password":"change-me",
    "name":"Karim", "business":"Karim Shop",
    "market":"CA", "tier":"pro",
    "subscribers":12, "credits":5, "active":true
  }'
# -> {"ok":true,"id":"ra-xxxxxxxx"}
```

`market` is one of `DZ | CA | FR | US` and decides the currency
(`DZD | CAD | EUR | USD`). Leave `password` out on an update to keep the existing
one. List: `GET /api/reseller-accounts` (never returns the hash).
Delete: `POST /api/reseller-accounts/delete` `{"id":"ra-…"}`.

## Reseller profile (self-service)

The **Profil** tab lets a reseller fill in their own details; the portal posts
them to `POST /api/reseller/profile` (Bearer token). Editable: name, business,
phone, WhatsApp, email, country, city, address, opening hours, description,
website.

- Phone / WhatsApp are normalised to **international digits only** (spaces, `+`,
  dashes stripped) so `tel:` and `wa.me` links are always correct.
- “WhatsApp **si dispo**”: leave it empty and it falls back to the phone number.
- Market, tier, credits and subscriber count stay **admin-only** — a reseller
  cannot change their own currency or pricing.
- When the account is `authorized` (default), the details are mirrored into the
  public reseller directory, so the reseller's card (name, business, phone,
  WhatsApp, city, country, address, hours) appears on the landing page on its
  own. Deleting the account removes the card too.

## Offline-tolerant sidebar

The sidebar (Dashboard / Pricing / Subscribers / Credits / Guide) is **always
rendered and usable**, connected or not — client-side view switching needs no
network. The service worker caches the shell; the last profile is stored in
`localStorage`. If the API is unreachable the portal shows the cached data with
an amber **“Hors ligne — dernières données enregistrées”** badge, and it returns
to live data automatically when the connection comes back (`online` event).
API responses are **never** cached, so nothing stale is ever presented as live.

Mobile: the sidebar stays visible as a horizontal scrollable nav bar, never
hidden.

## Pricing — real tariffs per market, not FX

`data/pricing.json` (produced by the finance agent) is the single source:

```json
{
  "updatedAt": "…",
  "baseCurrency": "DZD",
  "markets": { "DZ":{"currency":"DZD","label":"Algeria"}, "CA":{"currency":"CAD","label":"Canada"},
               "FR":{"currency":"EUR","label":"France / UE"}, "US":{"currency":"USD","label":"USA"} },
  "tiers": [ {"id":"m1","name":"1 mois","period":"month","marketPrices":{"DZ":0,"CA":0,"FR":0,"US":0}} ],
  "resellerTiers": [ {"id":"pro","wholesale":{"DZ":0,"CA":0,"FR":0,"US":0},
                      "suggestedRetail":{"DZ":0,…},"marginPct":0,"minVolume":0} ],
  "growth": { "conservative":[…12],"base":[…12],"optimistic":[…12] },
  "upgradeRules": [ {"when":"subscribers >= 50","action":"unlock Pro tier"} ]
}
```

The portal resolves the reseller's `market` to the matching price in **their own
currency** and formats it with the right locale (`fr-DZ`, `en-CA`, `fr-FR`,
`en-US`). Your brother in Canada (market `CA`) sees CAD tariffs computed for the
Canadian market — **not** DZD run through an exchange rate. Same logic for
DZ/EUR/USD.

Update the model any time without touching code:

```bash
curl -u admin:PASS -X POST http://127.0.0.1:8088/api/pricing/save \
  -H 'Content-Type: application/json' -d @data/pricing.json
```

Public retail tiers (no wholesale) are exposed at `GET /api/public/pricing`.

## Growth forecast & upgradeable config

`growth` holds 12-month subscriber projections in three scenarios, drawn as bars
on the Dashboard. `upgradeRules` are threshold → action pairs; the Dashboard
shows the reseller's **“Prochaine étape”** (the first rule above their current
subscriber count). Because both live in `pricing.json`, you can raise tiers,
volume thresholds and wholesale floors **over time** by editing/posting the
file — the config is not frozen into the code.

## Backend routes (dilantv-panel/panel.py)

| Route | Auth | Purpose |
|---|---|---|
| `POST /api/reseller/login` | public | `{username,password}` → `{token, profile}` |
| `GET /api/reseller/me` | Bearer | profile + market pricing |
| `GET /api/public/pricing` | public | retail tiers, all markets |
| `GET /api/reseller-accounts` | admin | list accounts (no hashes) |
| `POST /api/reseller-accounts/save` | admin | create / update |
| `POST /api/reseller-accounts/delete` | admin | remove account + sessions |
| `GET /api/pricing` / `POST /api/pricing/save` | admin | read / write the model |

New tables: `reseller_accounts`, `reseller_sessions`. A reseller token is **not**
an admin credential — reseller routes never reach the admin surface, and admin
routes never accept a reseller token.

## Verified

- [x] bad login → `401`; good login → token; `/api/reseller/me` without token → `401`
- [x] market `CA` resolves to currency `CAD` in the profile
- [x] admin list never returns `pass_hash`
- [x] `reseller.html` + manifest + JS served with correct MIME
- [x] landing headless tests still pass with the 5th download card
- [ ] manual browser pass (login, view switch, offline badge, PWA install) after deploy

# DilanTV Control Center — Architecture Audit (Phase 1)

Date: 2026-12-16 · Author: senior architecture pass (automated)
Scope audited: `dilantv-cpanel`, `dilantv-web`, live `https://ai.smtn.dz`, SQLite prod.

Legend: **VERIFIED** = observed in code/live · **NOT TESTED** = plausible, not executed ·
**BLOCKED** = needs credentials/approval/visual tooling.

---

## 0. Uncommitted user work — PROTECTED

| Repo | State | Action |
|---|---|---|
| `dilantv-cloud` | `M worker/src/index.js` (uncommitted) | **left untouched** |
| `dilantv-cpanel` | untracked `admin-write.php.bak-231451` | left untouched |
| `dilantv-web` | untracked `README-RESELLER.md`, `admin/manifest.webmanifest` | left untouched |
| `ironlite` | not a git repo here | n/a |

No destructive operation was run. No migration applied in this phase.

---

## 1. Real architecture (VERIFIED)

```
Client (Android app / Xtream receiver / PWA / landing)
        │  HTTPS
        ▼
ai.smtn.dz  →  router.php  (ai-router.php)          ← PHP 8, SQLite
   ├─ static: /index.html, /app.js, /style.css, /admin/* (SPA)
   ├─ Xtream API : /player_api.php, /get.php, /live|movie|series/*
   ├─ public API : /api/public/resellers, /api/public/store
   ├─ admin API  : admin-api.php (GET), admin-write.php (POST/PUT/DELETE)  ← JWT
   ├─ gateway    : server distribution, proxy, codec/audit
   └─ cron routes: /cron/audit, /cron/opik
smtn.dz/dilantv/  →  sql.php, agg.php, put.php, cron.php (engine + cron CLI)
GitHub Pages dilantv.github.io → landing + storefront (calls ai.smtn.dz APIs)
```

- Backend language: **PHP 8** (no Opik PHP SDK → Opik integrated over REST; already done).
- Database: **single SQLite** `dilantv.sqlite` — 68 tables. No second user DB allowed.
- Admin frontend: **vanilla SPA** (`dilantv-web/admin/index.html` + `app.js` + `style.css`), hash/path router, `BASE=/admin/`.
- Auth: JWT HS256 (15 min access + 30 d refresh), secret in `data/appconfig.php`; passwords PBKDF2-SHA256 (100k, 16-byte salt).
- Deployment: `_put.php` (key-protected) for ai.smtn.dz; `put.php` (SQL secret) for smtn.dz engine; GitHub API for Pages. **No auto-deploy in this phase.**

## 2. Data inventory (VERIFIED, prod counts)

| Entity | Rows | Notes |
|---|---:|---|
| users | 4 | roles: admin×2, reseller×2 |
| channels | 62 409 | + channel_sources, stream_backups |
| movies / series / episodes | 9 383 / 2 874 / 87 977 | |
| devices | 167 | |
| admin_logs | 1 280 | audit trail (basic) |
| ai_agent_runs / opik_events | 45 / 9 | |
| watch_rooms | 14 | Watch Together |
| store_sales | 10 | reseller POS |
| login_attempts | 0 | rate-limit table exists |

## 3. Existing API surface (VERIFIED)

- Admin GET: ~65 routes (stats, users, channels, movies, series, servers, aggregator, sports, ai, agents, audit, store, finance, resellers, gateway, opik…).
- Admin write: ~45 routes (activations, users, servers, content, store, reseller, ai, opik…).
- Public: `/api/public/resellers`, `/api/public/store`, `/api/entitlements`, Xtream.
- **Auth model today:** binary — `needAdmin` (`role ∈ {admin, owner}`) or `needStaff` (`admin|reseller`). Reseller-scoped writes check `owner_id === sub`.

## 4. Security findings

### VERIFIED
1. **Password hashing**: PBKDF2-SHA256, 100 000 iterations, unique salt — all 4 users hashed (no plaintext).
2. **Login rate-limit**: 8 attempts / 15 min / IP (`login_attempts`).
3. **Admin APIs reject unauthenticated** (`admin-api.php` → 403, verified live).
4. **Deploy endpoint `_put.php`** → 403 without key (verified live).
5. **Secrets not in repo**: tokens live in `~/​.dilantv-secrets` / server `config.php`; no secret found committed in audited files.
6. **Parameterized queries** used across admin-api/admin-write (PDO prepared statements).
7. **Reseller isolation**: `/api/store/*`, `/api/reseller/*` filter by `sub`/`owner_id`; verified in code.

### NOT TESTED (no exploit executed)
8. **CORS = `*`** on admin APIs → combined with JWT in header this is not a CSRF vector by itself, but any XSS would be able to call APIs. Needs per-endpoint review.
9. **No MFA / no server-side session registry** → cannot revoke sessions or show active sessions today.
10. **Coarse RBAC** → any `admin` can do everything (no granular permissions matrix).
11. **`agg.php` returns HTTP 500 on bare GET** (verified live) — an exposed engine endpoint; should require POST + secret and never emit raw errors.
12. **Audit log minimal** (`admin_logs(id,user_id,action,detail,ts)`) — no before/after, no request id, no tamper-resistance.
13. **No CSRF token** on admin write routes (mitigated only because auth is `Authorization` header, but uploads/forms need review).
14. **Debug/backup scripts** (`test.php`, `diag.php`, `install.php`, `credinfo.php`, `uapi_probe*.php`, `rotate.php`) return 404 live — good, but must stay absent; add a deploy guard.
15. **No secure HTTP security headers** on admin responses (only HSTS observed on main host).
16. **Upload handling** — no dedicated upload validation found in audited admin paths.

### BLOCKED
17. **Opik ingestion unverified** — no `OPIK_API_KEY`/workspace set; local trace log only (see Opik report).
18. **Visual verification blocked** — no attached browser tools and no Playwright/Chromium in this Termux env. No screenshots possible; per design rules, no visual claim will be made.

## 5. Admin UI today (VERIFIED, code-level)

- Tabs (23): dash, channels, movies, series, playlists, sources, servers, sports, live, monitoring, maintenance, users, devices, activation, ai, agents, opik, logs, security, version, profile, finance, resellers, reseller, store.
- Design tokens exist via CSS vars (`--bg/--surface/--brand/--brand-2/...`), light/dark; sidebar drawer < 920 px; tables scroll.
- Login hides topbar/sidebar via `body.is-login` (implemented).
- Gaps vs. requested Control Center: no breadcrumbs, no notification center, no granular RBAC UI, no sessions/MFA UI, no support/tickets/announcements/templates modules, limited charts (KPIs only), no unified inbox.

## 6. Implementation plan (phased, reversible)

| Phase | Deliverable | Risk |
|---|---|---|
| 2 | Design system (tokens, components, collapsible sidebar, breadcrumbs, notification center) | low (CSS/HTML) |
| 3 | Executive dashboard (real data + honest empty states) | low |
| 4 | Communication center (tickets, inbox, announcements, templates, analytics) | medium |
| 5 | Auth hardening + RBAC + sessions + audit (deny-by-default) | **high** |
| 6 | Users + resellers management | medium |
| 7 | Content mgmt polish | low |
| 8 | AI ops + system health | medium |
| 9 | Responsive + i18n + RTL + a11y | medium |
| 10 | Tests (auth, authz, security, UI, content) | — |
| 11 | Docs + deployment/recovery | — |

Branching/migration rules: additive SQLite migrations only (`ALTER TABLE ... ADD COLUMN`, `CREATE TABLE IF NOT EXISTS`), guarded by a `settings` flag; automatic `VACUUM INTO` backup before destructive data changes (existing pattern in `agg.php`).

## 7. Honest status of this phase

- **VERIFIED**: architecture, live endpoints, DB counts, auth mechanics, risky endpoint probes.
- **NOT TESTED**: exploitability, browser behavior, Opik ingestion.
- **BLOCKED**: Opik credentials, browser/Playwright visual tooling.
- No production change, no deploy, no migration applied in Phase 1.

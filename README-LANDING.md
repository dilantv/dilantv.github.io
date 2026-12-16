# Dilan TV — landing page, download center & reseller directory

Cette page (`index.html`, servie sur `https://dilantv.github.io/`) regroupe :

- la présentation de Dilan TV (hero, fonctionnalités, guides, contact) ;
- le **centre de téléchargement** (Android, Android TV, web, iOS, espace revendeur) ;
- l'**annuaire des revendeurs agréés** (recherche, filtre pays, disponibilité, téléphone, WhatsApp, Google Maps, carte Leaflet optionnelle) ;
- le thème sombre/clair, les langues **FR / EN / AR + RTL** et les animations existantes.

Le fichier `admin/` contient le panneau d'administration correspondant (déployé sur
`https://ai.smtn.dz/admin/`). Le backend de production est en **PHP** : `ai-router.php`
(déployé en `router.php`), `admin-api.php` et `admin-write.php`, avec la base SQLite
`/home/smtndz/public_html/dilantv/data/dilantv.sqlite` (même base que l'application et
le panneau). `dilantv-panel/panel.py` n'est **pas** utilisé pour ces endpoints.

---

## 1. Fichiers principaux

| Fichier | Rôle |
| --- | --- |
| `index.html` | Page d'accueil (markup, sections, hero avec le mascotte `app-icon.png`, nav, footer). |
| `assets/css/landing.css` | Styles sombre/clair, glassmorphism, responsive, RTL, badges, formulaires d'annuaire. |
| `assets/js/config.js` | `API_BASE`, `CANONICAL_BASE`, `MAP_ENABLED`, valeurs par défaut `DOWNLOADS`, contacts et réseaux `SITE`, chaînes `SOURCES`. |
| `assets/js/i18n.js` | Traductions FR / EN / AR (dont `dl.*`, `res.*`, `foot.*`, `contact.*`). |
| `assets/js/downloads.js` | Résolution de la config de téléchargement, cartes plateformes, téléchargement en streaming, progression, vérification SHA-256, retry/fallback. |
| `assets/js/resellers.js` | Chargement de l'annuaire, cartes, recherche nom/ville/adresse, filtres pays + disponibilité, états vide/erreur, WhatsApp/tel/Maps, carte Leaflet paresseuse. |
| `assets/js/landing.js` | Thème, navigation mobile, onglets, révélation au scroll, copie, données `panel.json`/`codes.json`, feuille iOS, contacts/réseaux, démarrage des modules. |
| `data/downloads.json` | Repli statique des métadonnées de téléchargement (mêmes valeurs réelles que l'APK publié). |
| `data/resellers.json` | Repli statique volontairement vide (aucune donnée inventée) ; en production l'API fournit les vrais revendeurs. |
| `README-LANDING.md` | Ce document. |

### Ordre de résolution des données

- **Téléchargements** : `GET {API_BASE}/api/public/downloads` → `data/downloads.json` → `DILANTV.DOWNLOADS` (inline). Le premier qui répond correctement gagne ; une URL absente désactive le bouton (« Bientôt disponible »), elle n'est jamais inventée.
- **Revendeurs** : `GET {API_BASE}/api/public/resellers` → `data/resellers.json`. Si l'API échoue, le fichier local est utilisé (et signalé comme source locale) ; s'il est vide, l'état « annuaire bientôt disponible » s'affiche.
- **Liens et contacts** : `DILANTV.SITE` dans `assets/js/config.js` (email, téléphone, WhatsApp, réseaux sociaux optionnels).

---

## 2. Configuration (`assets/js/config.js`)

```js
DILANTV.API_BASE = "https://ai.smtn.dz";       // backend PHP (CORS public ouvert)
DILANTV.CANONICAL_BASE = "https://dilantv.github.io/";
DILANTV.MAP_ENABLED = true;                    // Leaflet chargé uniquement si des coordonnées existent

DILANTV.SITE = {
  brand: "Dilan TV",
  contactEmail: "dilantv@gmail.com",
  contactPhone: "+213550493983",
  contactWhatsApp: "https://wa.me/+213550493983",
  social: { /* facebook, instagram, telegram, youtube… (vide = masqué) */ },
  panelPort: "80"
};
```

Clés de `DILANTV.DOWNLOADS` (surchargées par l'API puis par `data/downloads.json`) :

`version`, `releaseDate`, `fileSize` (octets), `minimumAndroidVersion`, `status`
(`available` | `coming_soon` | `maintenance`), `sha256`, `releaseNotes`,
`androidApkUrl`, `androidTvApkUrl`, `webAppUrl`, `iosUrl`, `resellerAppUrl`,
`filename`, et le cas échéant `targets.android` / `targets.tv` / `targets.web` /
`targets.ios` (`url`, `status`, `fileSize`, `minimumAndroidVersion`,
`releaseDate`).

### Comportement des boutons de téléchargement

- APK Android / Android TV : `fetch` en streaming (`application/vnd.android.package-archive`),
  barre de progression réelle, calcul SHA-256 quand `crypto.subtle` est disponible,
  état « préparation / téléchargement / vérification / terminé / erreur », blocage
  des double-clics, bouton « Réessayer » et lien de téléchargement direct manuel en
  repli si le streaming est bloqué. Si le streaming échoue (CORS/réseau), un
  téléchargement direct est lancé automatiquement en plus du lien manuel. Le fichier
  n'est **jamais** exécuté par la page.
  - Côté serveur (`ai.smtn.dz`), `.htaccess` ajoute pour les `*.apk` :
    `Access-Control-Allow-Origin: *`, `Access-Control-Expose-Headers`,
    `Cross-Origin-Resource-Policy: cross-origin` et
    `Content-Disposition: attachment; filename=DilanTV.apk`, ce qui autorise le
    streaming depuis `https://dilantv.github.io/` et force le téléchargement.
- Web / iOS / espace revendeur : navigation simple (ou feuille d'installation iOS).
- Si `url` est vide ou `status` vaut `coming_soon` / `maintenance` : bouton désactivé et
  badge adapté, aucune URL factice.

---

## 3. API publique (PHP, `ai-router.php`)

Toutes les routes `/api/public/*` sont servies avant l'authentification, avec
`Access-Control-Allow-Origin: *` et `Cache-Control: no-store`. Elles n'exposent que
des champs publics (aucun email, mot de passe, crédit ou secret).

### `GET /api/public/downloads`

Construit à partir de la dernière ligne `app_versions` (`code`, `name`, `url`,
`created_at`) et des réglages `dl_*` de la table `settings` :

```json
{
  "ok": true,
  "version": "1.174",
  "code": 174,
  "releaseDate": "2026-12-14",
  "fileSize": 6611953,
  "minimumAndroidVersion": "5.0",
  "status": "available",
  "sha256": "6182c64c1057c0ffdef01ff608e7c2e366f0d677e35e6095cf24a9c70aebd26d",
  "releaseNotes": "",
  "androidApkUrl": "https://ai.smtn.dz/DilanTV.apk",
  "androidTvApkUrl": "https://ai.smtn.dz/DilanTV.apk",
  "webAppUrl": "ios.html",
  "iosUrl": "ios.html",
  "resellerAppUrl": "https://ai.smtn.dz/admin/reseller",
  "filename": "DilanTV.apk"
}
```

### `GET /api/public/resellers`

Retourne les utilisateurs `role='reseller'` actifs (`active=1`), y compris les champs
d'annuaire (fallback sur `location` / `credit` pour les anciens comptes) :

```json
{
  "ok": true,
  "count": 2,
  "resellers": [{
    "id": 3, "name": "Reseller 1", "businessName": "Reseller 1",
    "city": "Alger", "country": "Algérie", "address": "Alger, Algérie",
    "phone": "0550493983", "whatsapp": "+213550493983",
    "logo": "", "mapsUrl": "",
    "latitude": null, "longitude": null,
    "available": true, "authorized": true,
    "description": "", "openingHours": "", "website": "",
    "social": {}
  }]
}
```

Les champs `business_name`, `country`, `city`, `address`, `logo`, `maps_url`,
`opening_hours`, `description`, `website`, `social`, `available`, `authorized`,
`active` sont ajoutés à la table `users` par la migration automatique `landing_v1`
(exécutée par `ai-router.php` au premier chargement). `latitude`/`longitude` réutilisent
les colonnes existantes ; `available=NULL` conserve l'ancien calcul automatique
(`credit > 0`).

Sur la page publique, les revendeurs `authorized:false` sont masqués, la recherche
porte sur nom / société / ville / pays / adresse, et les filtres pays + disponibilité
sont combinables.

---

## 4. API administrateur

Auth JWT existante (`Authorization: Bearer <access_token>`, login
`POST /api/auth/login`). Les écritures sont journalisées dans `admin_logs`.

### Téléchargements

- `GET /api/downloads` (admin) — configuration complète pour le panneau.
- `PUT /api/downloads` (admin) — enregistre `releaseDate`, `fileSize`,
  `minimumAndroidVersion`, `status`, `sha256`, `releaseNotes`, `androidApkUrl`,
  `androidTvApkUrl`, `webAppUrl`, `iosUrl`, `resellerAppUrl`, `filename` et met à jour
  (ou crée si le `code` change) la dernière ligne `app_versions` (`name`, `url`).

### Revendeurs

- `GET /api/resellers` (admin) — liste enrichie (champs annuaire, crédit, ventes, totaux).
- `POST /api/resellers` (admin) — crée un compte `role='reseller'` avec email, mot de
  passe et champs d'annuaire optionnels.
- `PUT /api/resellers/<id>` (admin) — modifie nom, société, téléphone, WhatsApp, pays,
  ville, adresse, logo, lien Maps, coordonnées, horaires, description, site, réseaux
  sociaux (`social`), indicateurs `available` / `authorized` / `active`, crédit et mot
  de passe optionnel.
- `DELETE /api/resellers/<id>` (admin) — supprime le compte revendeur.
- `GET /api/contacts` / `POST /api/contacts` — contacts affichés dans le panneau.

---

## 5. Utilisation du panneau (`https://ai.smtn.dz/admin/`)

1. Se connecter avec un compte administrateur.
2. **App / Version & téléchargements** : vérifier la version publiée puis renseigner
   les champs du **Centre de téléchargement** (code, version, URL APK, taille en
   octets, date, Android min., statut, SHA-256, notes) et cliquer sur
   « Enregistrer les téléchargements ». Les valeurs sont immédiatement servies par
   `/api/public/downloads`.
3. **Resellers** : créer un revendeur (email + mot de passe + nom), puis cliquer sur
   **Modifier** pour compléter sa fiche annuaire (logo, pays/ville/adresse, Maps,
   coordonnées, horaires, description, réseaux, disponibilité, visibilité). Les
   boutons **＋ Crédit** et **Suppr.** restent disponibles. Décocher « Visible dans
   l'annuaire » retire le revendeur de `/api/public/resellers` sans supprimer son compte.

### Publier un nouvel APK

1. Déposer le nouveau fichier `DilanTV.apk` à la racine de `ai.smtn.dz` (le serveur
   le sert en `application/vnd.android.package-archive`).
2. Calculer taille et empreintes :
   ```bash
   stat -c%s DilanTV.apk
   sha256sum DilanTV.apk
   sha1sum DilanTV.apk
   ```
3. Dans le panneau, onglet **App / Version & téléchargements** : mettre à jour le code
   (entier croissant), la version affichée, l'URL APK, la taille, la date, le SHA-256,
   le statut et les notes, puis enregistrer.
4. Mettre à jour `version.json` / `data/downloads.json` si vous souhaitez que le repli
   statique GitHub Pages reflète aussi la nouvelle version. La page en ligne utilise
   l'API en priorité.

### Ajouter / modifier un revendeur réel

Passer par l'onglet **Resellers** du panneau (jamais inventer de coordonnées ou de
liens). Un revendeur sans logo affiche ses initiales ; sans coordonnées, la carte
Leaflet n'est pas chargée et les liens Maps utilisent l'adresse texte.

---

## 6. Déploiement

- **Landing (GitHub Pages)** : committer les fichiers statiques modifiés et pousser
  sur `dilantv/dilantv.github.io` (`main`). Ne pas utiliser `deploy_gh.sh` sur un
  dépôt existant : il supprime `.git`.
- **Backend + panneau (`ai.smtn.dz`)** : `deploy_sites.py` copie `dilantv-web/admin`
  (base href `/admin/` pour le panneau, `/` pour la copie racine), `ai-router.php` →
  `router.php`, `ai-htaccess.txt` → `.htaccess`, `admin-api.php` et `admin-write.php`,
  puis envoie via `https://ai.smtn.dz/_put.php` protégé par `X-Dilantv-Key`
  (secret `sql` de `.dilantv-secrets`). Le panneau `/admin/` est aussi mis à jour
  dans le sous-dossier `admin/`.

---

## 7. Vérifications rapides

```bash
curl -s https://ai.smtn.dz/api/public/downloads
curl -s https://ai.smtn.dz/api/public/resellers
curl -sI https://ai.smtn.dz/DilanTV.apk
# Landing locale :
cd dilantv-web && python3 -m http.server 8137 --bind 127.0.0.1
```

L'audit navigateur (Chromium/Playwright) vérifie les cartes de téléchargement, les
filtres pays/recherche/disponibilité, les états vides, le changement FR/AR/EN + RTL,
l'absence de débordement horizontal en mobile, et le fonctionnement du panneau
(onglet téléchargements, liste revendeurs, modale d'édition).

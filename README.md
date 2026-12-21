<div align="center">

# Smart Guide

Self-hosted platform for corporate trainings, visual step-by-step guides, and team onboarding.

[![License: MIT](https://img.shields.io/badge/License-MIT-F39C12.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Expo](https://img.shields.io/badge/Expo-SDK%2057-000020?logo=expo&logoColor=white)](https://expo.dev/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![i18n](https://img.shields.io/badge/i18n-pt--BR%20%7C%20en%20%7C%20es-2C3E50)](./sg-web/src/i18n/locales)

</div>

---

## How It Works

Smart Guide runs as a single-organization server under your own control. Everything runs inside three containers:

1. **Database (`postgres`)** — PostgreSQL 17 storing users, trainings, steps, permissions, and progress.
2. **Backend (`sg-api`)** — Node.js + Fastify service handling login, uploads, PDF data, permissions, and integrations.
3. **Frontend & Proxy (`sg-web`)** — Static web app served by Nginx, which also forwards `/api/*`, `/docs`, and `/health` to `sg-api` so users only need a single port.

You can also connect the mobile app (iOS/Android) to your server by scanning a QR Code in the Admin panel, and export any training as a formatted PDF manual.

---

## Deployment Guide

Only **Docker** and **Docker Compose** are required on the server.

### Step 1 — Clone and create `.env`

```bash
git clone <YOUR_REPO_URL> smart-guide
cd smart-guide
cp .env.example .env
```

Generate a random secret key for sessions:

```bash
openssl rand -hex 32
```

### Step 2 — Choose your scenario

#### Option A: Local test on your own machine (`http://localhost:8080`)

Edit `.env` and set at least:

```env
POSTGRES_PASSWORD=ChooseAStrongPassword123
DATABASE_URL=postgresql://smart_guide:ChooseAStrongPassword123@postgres:5432/smart_guide
BETTER_AUTH_SECRET=<paste_the_64_char_secret_here>
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=ChooseAnAdminPassword123
EXPO_PUBLIC_API_URL=
```

Start the containers:

```bash
docker compose up -d --build
```

Open `http://localhost:8080` and sign in with the `SEED_ADMIN_*` account you chose.

---

#### Option B: VPS accessed by public IP (e.g. `http://203.0.113.10:8080`)

When users access the server from another computer, `localhost` inside browser settings will not work because each user's browser would try to connect to their own computer instead of the VPS.

Adjust these lines in `.env` (replace `203.0.113.10` and ports if you changed `WEB_PORT` / `API_PORT`):

```env
API_PORT=3000
WEB_PORT=8080

API_PUBLIC_URL=http://203.0.113.10:8080
WEB_PUBLIC_URL=http://203.0.113.10:8080
BETTER_AUTH_URL=http://203.0.113.10:8080
CORS_ORIGINS=http://203.0.113.10:8080

# Leave empty in Docker so the browser automatically calls /api on the same host and port
EXPO_PUBLIC_API_URL=
```

> **Important:** Keep `POSTGRES_HOST=postgres` and `POSTGRES_PORT=5432` when using Docker Compose. The Postgres container always listens on port `5432` inside the internal Docker network, even if you customize `WEB_PORT` or `API_PORT` for external access.

---

#### Option C: Production VPS with a domain and HTTPS (Nginx / Caddy / Traefik in front)

Point your reverse proxy on the host to `http://127.0.0.1:8080` (or whatever `WEB_PORT` you chose), then set `.env`:

```env
API_PUBLIC_URL=https://guides.yourcompany.com
WEB_PUBLIC_URL=https://guides.yourcompany.com
BETTER_AUTH_URL=https://guides.yourcompany.com
CORS_ORIGINS=https://guides.yourcompany.com
EXPO_PUBLIC_API_URL=
```

Make sure your reverse proxy forwards standard headers (`Host`, `X-Forwarded-Proto`, `X-Forwarded-For`) so HTTPS session cookies work properly.

---

### Step 3 — First boot and verification

```bash
docker compose up -d --build
docker compose ps
```

Check health:

```bash
curl http://localhost:8080/health
# Expected: {"status":"ok","checks":{"postgres":"up","storage":"up"},...}
```

On first startup, `sg-api` automatically creates the database tables and creates the initial `admin` user from `SEED_ADMIN_*` (if no admin exists yet). Subsequent restarts skip seeding so your data and passwords are never overwritten.

Interactive API documentation is available at `/docs` (`http://localhost:8080/docs`) with all assets hosted locally.

---

## Configuration Explained (`.env`)

All settings are validated when `sg-api` starts. If something is missing or formatted incorrectly, the container prints the exact field name in the logs (`docker compose logs sg-api`).

### 1. General & Language

- `INSTANCE_NAME`: Name shown in the top bar and exported PDFs (e.g. `Acme Academy`).
- `APP_DEFAULT_LOCALE`: Initial interface language (`pt-BR`, `en`, or `es`). Users can also switch languages at any time from the header.

### 2. Ports & Browser Access

- `WEB_PORT`: Host port where users open the web app (mapped to Nginx inside `sg-web`).
- `API_PORT`: Optional direct host port for `sg-api` (Nginx already proxies `/api/*` and `/docs` through `WEB_PORT`, so you only need `API_PORT` open if external apps call it directly).
- `CORS_ORIGINS`: Comma-separated list of allowed browser URLs (must match the exact `http://` or `https://` scheme and port users type in the address bar). Wildcard `*` is blocked in production.

### 3. Database

- `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD`: Credentials used both to initialize the `postgres` container and to connect `sg-api` using structured pool parameters (passwords with special characters such as `@` or `#` are supported safely).
- `DATABASE_URL`: Optional full connection string when pointing `sg-api` to an external managed PostgreSQL (RDS, Neon, Cloud SQL). Leave `POSTGRES_PASSWORD` empty if you want `sg-api` to connect strictly via `DATABASE_URL`.

### 4. Login & Single Sign-On (SSO)

- `AUTH_ALLOW_EMAIL_PASSWORD=true`: Enables standard email and password sign-in.
- `AUTH_ALLOW_PUBLIC_SIGNUP=false`: Recommended `false` for internal company use (admins create accounts under **Management -> Users**). Set to `true` to allow open registration (new accounts start with the `user` role).
- **Google Sign-In:** Fill both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Callback URL: `<BETTER_AUTH_URL>/api/auth/callback/google`.
- **Microsoft Entra ID:** Fill `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, and `MICROSOFT_TENANT_ID` (`common` for multi-org or your specific Tenant UUID). Callback URL: `<BETTER_AUTH_URL>/api/auth/callback/microsoft`.
- `MOBILE_APP_SCHEME=smartguide`: Allowed deep-link prefix for mobile OAuth redirects.

### 5. Media Storage (`STORAGE_DRIVER`)

Images and videos attached to training steps can be stored in three ways without changing code:

| Driver | When to use | What to set in `.env` |
| :--- | :--- | :--- |
| `local` (default) | Single VPS or local server | `LOCAL_STORAGE_PATH=./uploads` (persisted via Docker volume `sg_uploads`) |
| `s3` | AWS S3, MinIO, Cloudflare R2, DigitalOcean Spaces | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` |
| `azure` | Microsoft Azure Blob Storage | `AZURE_STORAGE_CONNECTION_STRING` (or `AZURE_STORAGE_ACCOUNT_NAME` + `AZURE_STORAGE_ACCOUNT_KEY`) and `AZURE_STORAGE_CONTAINER` |
| `sharepoint` | Microsoft 365 SharePoint Document Library (Graph API) | `SHAREPOINT_TENANT_ID`, `SHAREPOINT_CLIENT_ID`, `SHAREPOINT_CLIENT_SECRET`, `SHAREPOINT_SITE_URL`, `SHAREPOINT_DRIVE_NAME` |

To spin up a local **MinIO** bucket alongside Smart Guide:

```bash
docker compose --profile s3 up -d --build
```

Other storage controls:
- `STORAGE_MAX_IMAGE_MB=10` / `STORAGE_MAX_VIDEO_MB=150`: Maximum file sizes accepted on upload.
- `STORAGE_PUBLIC_MEDIA=false`: Keeps media private behind authenticated sessions and short-lived signed URLs for `<video>`/`<img>` tags. Video streaming supports HTTP `Range` (`206 Partial Content`) for instant seeking.

---

## Roles, Content & Integrations

### User Roles

- **Admin:** Manages users, categories, instance settings (logo, name, mobile QR code), and API keys. Cannot demote or delete the last active admin.
- **Creator:** Creates and edits trainings, uploads step media, reorders steps/attachments, and shares drafts or private trainings with specific users (`viewer` or `editor`).
- **User:** Reads published/public trainings or trainings shared with them, tracks completion progress per step, and exports PDFs.

### Mobile App Pairing (QR Code)

In **Management -> Instance Settings**, admins can display a QR Code pointing to the server's public API URL. Users running the Expo mobile client scan the QR Code on the **Connect Server** screen (`smartguide://connect?server=...`) instead of typing URLs manually.

### External API (HR / ERP Sync)

Admins can generate scoped API keys in **Management -> API Keys** (`users:read`, `users:write`, `trainings:read`). The plain key (`sg_live_...`) is displayed once and stored only as a SHA-256 hash.

Send the key in the `x-api-key` header (query-string keys like `?api_key=` are always rejected):

```bash
curl -sS https://guides.yourcompany.com/api/v1/ext/trainings \
  -H "x-api-key: sg_live_your_key_here"
```

---

## Security Summary

- Uploaded files are inspected by binary magic bytes (`file-type`), not just filename extensions. `.svg`, HTML, and executable payloads are blocked.
- Rich text is sanitized with a strict tag allowlist (`sanitize-html`) before saving, rendering, and generating PDFs.
- User identity and role are always taken from the verified server session cookie/token.
- API keys are compared with `crypto.timingSafeEqual`.

---

## Common Operations & Troubleshooting

### Updating to a newer version

```bash
git pull
docker compose up -d --build
```

Database migrations run automatically on startup.

### Backup & Restore

```bash
# Create compressed backup in ./backups/
./docker/scripts/backup-postgres.sh

# Restore from a backup file
./docker/scripts/restore-postgres.sh ./backups/smart-guide-smart_guide-YYYYMMDDTHHMMSSZ.sql.gz
```

### Troubleshooting

- **`sg-api` times out connecting to Postgres after changing `POSTGRES_PASSWORD`:**
  Postgres only sets `POSTGRES_PASSWORD` when initializing an empty database volume. If the `pg_data` volume already existed from a previous run with a different password, either update the password inside Postgres (`ALTER USER smart_guide WITH PASSWORD '...';`) or reset the fresh test volume with `docker compose down -v && docker compose up -d`.
- **Login fails or browser keeps calling `localhost` on a VPS:**
  Make sure `EXPO_PUBLIC_API_URL=` is empty in `.env` (then run `docker compose up -d --build sg-web` so the static bundle is rebuilt) and check that `WEB_PUBLIC_URL`, `BETTER_AUTH_URL`, and `CORS_ORIGINS` match the exact `http://` or `https://` URL shown in your browser.
- **Permission denied / CORS error on a custom port:**
  Include the port in `CORS_ORIGINS` (e.g., `http://203.0.113.10:1110`, not just `http://203.0.113.10`).

---

## Local Development (Without Docker for App Code)

Run PostgreSQL (via Docker or locally), then start the backend and frontend:

```bash
# Backend
cd sg-api
npm install
npm run dev

# Verification suite
npm test && npm run lint && npx tsc --noEmit
```

```bash
# Frontend
cd sg-web
npm install
npx expo start --web

# Verification suite
npx tsc --noEmit && npx expo lint && npx expo export --platform web
```

---

## Documentation

### Guides (`pt-BR`, `en`, `es`)

| Language | Getting Started | Admin | Creator | Learner & Mobile |
| :--- | :--- | :--- | :--- | :--- |
| **Português (BR)** | [getting-started.md](./docs/guides/pt-BR/getting-started.md) | [admin-guide.md](./docs/guides/pt-BR/admin-guide.md) | [creator-guide.md](./docs/guides/pt-BR/creator-guide.md) | [learner-mobile-guide.md](./docs/guides/pt-BR/learner-mobile-guide.md) |
| **English** | [getting-started.md](./docs/guides/en/getting-started.md) | [admin-guide.md](./docs/guides/en/admin-guide.md) | [creator-guide.md](./docs/guides/en/creator-guide.md) | [learner-mobile-guide.md](./docs/guides/en/learner-mobile-guide.md) |
| **Español** | [getting-started.md](./docs/guides/es/getting-started.md) | [admin-guide.md](./docs/guides/es/admin-guide.md) | [creator-guide.md](./docs/guides/es/creator-guide.md) | [learner-mobile-guide.md](./docs/guides/es/learner-mobile-guide.md) |

### System Reference

- **Architecture:** [EN](./docs/system/architecture.md) | [PT-BR](./docs/system/pt-BR/architecture.md) | [ES](./docs/system/es/architecture.md)
- **Database Schema:** [EN](./docs/system/database-schema.md) | [PT-BR](./docs/system/pt-BR/database-schema.md) | [ES](./docs/system/es/database-schema.md)
- **Authentication:** [EN](./docs/system/authentication.md) | [PT-BR](./docs/system/pt-BR/authentication.md) | [ES](./docs/system/es/authentication.md)
- **Storage Connectors:** [EN](./docs/system/storage-connectors.md) | [PT-BR](./docs/system/pt-BR/storage-connectors.md) | [ES](./docs/system/es/storage-connectors.md)
- **Security Controls:** [EN](./docs/system/security.md) | [PT-BR](./docs/system/pt-BR/security.md) | [ES](./docs/system/es/security.md)
- **API Reference:** [EN](./docs/system/api-reference.md) | [PT-BR](./docs/system/pt-BR/api-reference.md) | [ES](./docs/system/es/api-reference.md)

---

## License

MIT

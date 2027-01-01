# HopStock

A lightweight local homebrew equipment inventory app. Catalogue your gear with photos, track condition, and get a clear picture of what you own.

Current version: v3.0.0. Read the [changelog](CHANGELOG.md) before upgrading: it lists the breaking changes.

---

## Stack

| Layer | Choice |
|---|---|
| Runtime | Node.js + Express |
| Database | SQLite (`better-sqlite3`) |
| Photo storage | Local filesystem (`server/uploads/`, or `/data/uploads` in Docker) |
| Frontend | Vue 3 + Vite (SPA) |
| Import / Export | CSV + JSON |

---

## Features

- Browse and search your homebrew equipment inventory
- Add, edit, and delete equipment listings
- Attach one or more photos per item
- Track condition per item: **Good · Fair · Needs Repair · Retired**
- Dashboard summary — counts by category and condition
- Export the inventory to CSV or JSON (see [Import and export](#import-and-export))
- Import from CSV or JSON
- Theme selector — five built-in colour schemes (default: Oxidised Copper)
- Equipment icon picker — homebrew-specific icon library (kettles, fermenters, chillers, John Guest fittings, valves, kegs, instruments, and more)

---

## Setup

> **Prerequisites: npm, and Node.js 22.22.2 or later in the 22 line, 24.15.0 or later in the 24 line, or 26**
>
> Check your version: `node --version`
>
> **Recommended:** use [nvm](https://github.com/nvm-sh/nvm) — a `.nvmrc` is included:
> ```bash
> nvm install   # installs the pinned version (22)
> nvm use       # switches to it
> ```
> Or install via [Homebrew](https://brew.sh): `brew install node@22 && brew link node@22`

Download release [v3.0.0](https://github.com/incendiary/HopStock/releases/tag/v3.0.0), extract it, then in the extracted folder:

```bash
npm install
npm run build
npm start
```

The app is then at `http://localhost:3000`. The database (`hopstock.db`), photos (`server/uploads/`) and backups (`backups/`) stay on your machine and are not tracked by git.

Without a token the app is reachable from this machine only. To use it from another machine, copy `.env.example` to `.env`, set `HOPSTOCK_TOKEN` (see [Access token](#access-token)) and start it again.

### Running from source

If you want the latest unreleased changes instead:

```bash
git clone https://github.com/incendiary/HopStock.git
cd HopStock
npm install
npm run dev
```

`npm run dev` serves the app at `http://localhost:5173`, with the API on port 3000 (or `PORT` from `.env`).

---

## Docker / Proxmox

The image is published to [GitHub Container Registry](https://ghcr.io/incendiary/hopstock) on every release.

### Quick start

```bash
# Download the compose file
curl -O https://raw.githubusercontent.com/incendiary/HopStock/main/docker-compose.yml

# Create the access token that Compose requires
echo "HOPSTOCK_TOKEN=$(openssl rand -hex 32)" > .env

# Create the data directory, owned by the container's user (uid 1000)
sudo mkdir -p /opt/hopstock/data
sudo chown 1000:1000 /opt/hopstock/data

# Pull the image and start
docker compose up -d

# App is now running at http://localhost:3000
```

The login screen asks for the value in `.env`. Run later `docker compose` commands from the same folder.

### Proxmox LXC container setup

Proxmox LXC containers are lighter than VMs and work well for Docker. The steps below create a Debian 12 container with Docker and start HopStock.

**1. Create the LXC container in Proxmox**

In the Proxmox web UI:
- Download the Debian 12 template if you don't have it (`Datacenter → node → local → CT Templates → Templates → debian-12-standard`)
- `Create CT` → set hostname (`hopstock`), password, disk size (4 GB minimum), CPU (1 core), RAM (512 MB)
- Network: DHCP or a static IP on your LAN
- Uncheck "Unprivileged container" — Docker requires a privileged container, **or** keep it unprivileged and enable nesting (see below)

> **Unprivileged with nesting (recommended):** Keep "Unprivileged" checked, then after creating the CT go to `Options → Features` and enable **Nesting**. This is safer than full privileged mode and Docker works fine with nesting.

**2. Start the container and install Docker**

```bash
# In the Proxmox shell (pct enter <ctid>) or via the console tab
apt-get update && apt-get install -y curl
curl -fsSL https://get.docker.com | sh
```

**3. Create the data directory**

```bash
mkdir -p /opt/hopstock/data
chown -R 1000:1000 /opt/hopstock/data
```

The container runs as the non-root `node` user (uid 1000), so a bind-mounted host directory must be owned by uid 1000. Alternatively, use a named volume, which inherits the correct ownership from the image.

All persistent data (database, photos, backups) lives here and survives image updates.

**4. Pull the compose file and start**

```bash
curl -O https://raw.githubusercontent.com/incendiary/HopStock/main/docker-compose.yml
echo "HOPSTOCK_TOKEN=$(openssl rand -hex 32)" > .env
docker compose up -d
```

The login screen asks for the value in `.env`.

**5. Access the app**

`http://<container-ip>:3000`

To find the container IP: `ip addr show eth0` inside the CT, or check the Proxmox network tab.

**6. Updating to a new release**

Data lives on the host at `/opt/hopstock/data` and is not touched by an update. The compose file names one version, so first change the number on its `image:` line to the [new release](https://github.com/incendiary/HopStock/releases), then:

```bash
docker compose pull          # pull that image
docker compose up -d         # replace the running container
```

To expose on a different port, edit `docker-compose.yml` and change `"3000:3000"` to e.g. `"8080:3000"`. If you change `PORT` itself, change the number after the colon to match.

### Persistent data

All state is bind-mounted from the host into the container at `/data`:

| Host path | Container path | Contents |
|---|---|---|
| `/opt/hopstock/data/hopstock.db` | `/data/hopstock.db` | SQLite database |
| `/opt/hopstock/data/uploads/` | `/data/uploads/` | Equipment photos |
| `/opt/hopstock/data/backups/` | `/data/backups/` | Auto-backup archives |

The app creates these paths on first run, inside the data directory you made.

### Backup and restore

The app writes an archive of the database and photos every 24 hours, and on **Backup now** on the dashboard. Use these rather than copying `hopstock.db` while the app is running, which can lose recent changes. Copy them somewhere else as well.

To restore with Docker, from the folder holding `docker-compose.yml`, using the name of the archive you want (leave out `sudo` if you are already root, as in the Proxmox container). Paste the whole block:

```bash
(
  set -e
  docker compose stop
  cd /opt/hopstock/data
  new=$(sudo mktemp -d restore.XXXXXX)
  sudo tar -xzf backups/hopstock-backup-YYYY-MM-DDTHH-MM-SS.tar.gz -C "$new"
  sudo chown -R 1000:1000 "$new/hopstock.db" "$new/uploads"
  old=$(sudo mktemp -d before-restore.XXXXXX)
  for f in hopstock.db hopstock.db-wal hopstock.db-shm uploads; do
    [ ! -e "$f" ] || sudo mv "$f" "$old/"
  done
  sudo mv "$new/hopstock.db" "$new/uploads" .
  sudo rmdir "$new"
)
[ $? -eq 0 ] && docker compose start
```

To restore a source install, stop the app, then from the repository root:

```bash
(
  set -e
  new=$(mktemp -d restore.XXXXXX)
  tar -xzf backups/hopstock-backup-YYYY-MM-DDTHH-MM-SS.tar.gz -C "$new"
  test -f "$new/hopstock.db"
  test -d "$new/uploads"
  old=$(mktemp -d before-restore.XXXXXX)
  for f in hopstock.db hopstock.db-wal hopstock.db-shm server/uploads; do
    [ ! -e "$f" ] || mv "$f" "$old/"
  done
  mv "$new/hopstock.db" hopstock.db
  mv "$new/uploads" server/uploads
  rmdir "$new"
)
[ $? -eq 0 ] && npm start
```

The app starts only if every step worked. If the archive cannot be opened, your data is untouched: correct the name and paste the block again. If a later step fails, move anything in the new `before-restore.*` folder back before you start the app. After a restore, the previous database and photos are in that folder (beside the database). Delete it once you have checked the result.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Server listen port |
| `HOST` | `127.0.0.1` without a token, otherwise all interfaces | Server listen address |
| `ANTHROPIC_API_KEY` | — | Enables receipt scanning |
| `RECEIPT_MODEL` | `claude-sonnet-5-5` | Claude model for receipt extraction. Set only if you have a different model available (e.g. `claude-opus-5-5` for higher accuracy). |
| `HOPSTOCK_TOKEN` | — | Shared access token, required by Docker Compose. When set, `/api` and `/uploads` require it (see [Access token](#access-token)) |
| `BACKUP_INTERVAL_HOURS` | `24` | How often to auto-backup (`0` = disabled) |
| `BACKUP_KEEP` | `7` | Number of backup archives to retain |
| `BACKUP_DIR` | `backups/` in the repository, `/data/backups` in Docker | Where backup archives are written. A relative path is taken from `server/` |
| `TRUST_PROXY` | — | Number of reverse proxies in front of HopStock, so rate limits apply to each client |

With Docker, set variables in `docker-compose.yml` under `environment:`. When running from source, copy `.env.example` to `.env` in the repository root; `npm run dev` and `npm start` read it.

### Access token

HopStock has no user accounts. Anyone who can reach it without a token can read and change data, trigger backups and spend your Anthropic credit through receipt scanning. So without `HOPSTOCK_TOKEN` the server listens on this machine only (`127.0.0.1`), and Docker Compose refuses to start. Set one shared secret in `.env`:

```bash
HOPSTOCK_TOKEN=   # paste the output of: openssl rand -hex 32
```

Without a token the server also answers only requests addressed to a loopback name (`localhost`, `127.0.0.1`, `[::1]`), which stops other web pages reaching it under their own domain name. To use any other address or host name, set a token. `HOST` changes the listen address.

- **What it protects:** every `/api` and `/uploads` request, including exports, backups and photos. `GET /api/health` (the Docker healthcheck) and the login/logout/status endpoints stay open, as does the web app shell so the login screen can load.
- **Browser:** a login screen asks for the token and stores it in an HttpOnly, SameSite=Strict cookie for 30 days, so photos and export links work without any script access to the token.
- **Scripts:** send `Authorization: Bearer <token>`, for example `curl -H "Authorization: Bearer $HOPSTOCK_TOKEN" http://host:3000/api/export/json`.
- **Rotating:** change the value and restart the container. Existing cookies stop working immediately.
- **Not user accounts:** everyone shares one secret and there is no per-person audit trail or revocation. Use a long random value (for example `openssl rand -hex 32`).
- **Use HTTPS:** the token travels in every request. Serve HopStock behind a TLS reverse proxy or over a VPN; the cookie gains the `Secure` flag when the request arrives over HTTPS (directly or via `X-Forwarded-Proto: https`).
- **Rate limits:** login allows 10 attempts per 15 minutes, 10 different wrong tokens sent in a header or cookie block that client for 15 minutes, and `POST /api/scan-receipt` 20 per hour, per client IP, held in memory (a restart resets them). The scan limit applies even when no token is set. Behind a reverse proxy every request appears to come from the proxy, so set `TRUST_PROXY` to the number of proxies (usually `1`), otherwise all clients share one limit. Set it only when a proxy is there: without one, clients can fake their address.

---

## Source setup

### Development commands

All commands run from the repo root:

| Command | What it does |
|---|---|
| `npm run dev` | Start server + client in watch mode (hot reload) |
| `npm test` | Run the full test suite — server (Vitest + supertest) and client (Vitest + @vue/test-utils) |
| `npm run lint` | ESLint across the server and client |
| `npm run build` | Production Vite build (output → `server/public/`) |
| `npm start` | Serve the API and the built app on port 3000 |
| `npm test -w server` | Server tests only |
| `npm test -w client` | Client tests only |

---

## Project Structure

```
HopStock/
├── server/
│   ├── src/
│   │   ├── db/              # SQLite schema, migrations, constants
│   │   ├── routes/          # API route handlers (one file per resource)
│   │   ├── __tests__/       # Server integration tests (Vitest + supertest)
│   │   ├── app.js           # Express app factory
│   │   ├── backup.js        # Auto-backup scheduler
│   │   └── index.js         # Entry point (listen)
│   ├── public/              # Built Vue client served by Express (gitignored)
│   └── uploads/             # Photo storage (gitignored)
├── client/
│   ├── src/
│   │   ├── components/      # Shared Vue components
│   │   ├── views/           # Page-level Vue components
│   │   ├── __tests__/       # Client component tests (Vitest + @vue/test-utils)
│   │   ├── api.js           # Fetch wrappers for all API endpoints
│   │   └── router.js        # Vue Router configuration
│   └── vite.config.js
├── backups/                 # Auto-backup archives (gitignored)
├── .env.example             # Environment variable reference
└── hopstock.db              # SQLite database (gitignored)
```

---

## Purchase price

The price is for one item. The dashboard total is price × quantity, with a separate total for each currency.

## Import and export

- **A backup, not an export, is the complete copy.** A backup (**Backup now** on the dashboard, or the automatic ones) holds the database and every photo.
- **JSON** is the most detailed export, but it leaves out loans, the maintenance log, service routines and photo captions. It includes every item field plus `tags` (`{name, color}`) and `location` (by name). Importing it restores name, category, condition, notes, icon, purchase date/price/currency, retailer, serial and model number, warranty expiry, quantity, tags and location. Tags and locations are matched by name (case-insensitive) and created if missing.
- **CSV import** reads any column whose header matches a field name (for example `name`, `category`, `condition`, `notes`, `serial_number`, `purchase_price`, `quantity`, `location`), so the insurance CSV restores its purchase columns. `tags` are JSON-only: a `tags` cell is rejected as a row error. The plain CSV export is for spreadsheets and omits most fields.
- **Photos are not restored.** The export lists them, but the image files are not part of it; back up the uploads directory separately.
- **Timestamps are not restored.** `created_at` and `updated_at` are not imported; imported items get new timestamps.
- **Duplicates are skipped**: a record is ignored when a non-deleted item with the same name (trimmed, case-insensitive) and serial number already exists, including earlier rows in the same file. Re-importing a file is therefore safe.
- The response is `{ imported, duplicates, skipped, errors }`, where `skipped` counts rows with errors. Bad rows (non-objects, unknown category, non-numeric or negative price, dates not written as `YYYY-MM-DD`, quantity that is not a positive integer, malformed tags) are reported and do not stop the valid rows. Status is 200 unless nothing was imported and there were errors (422).

## Roadmap

Open features:

- PWA / mobile-first: service worker, offline read, native camera capture
- Multi-user / sharing: read-only share links

See [ROADMAP.md](ROADMAP.md) for smaller items.

---

## Security

This project uses a layered pre-commit pipeline covering both secret detection and code quality:

- **gitleaks** — pattern-based secret detection
- **ESLint** — Vue 3 + JS code quality (client source files)

CI runs on every pull request and before an image is published:
- `.github/workflows/ci.yml` — gitleaks (pull requests), ESLint, tests (server + client), and production build in one job, then a Docker smoke test

To install the pre-commit hooks locally:

```bash
pip install pre-commit
pre-commit install
```

---

## Authorised use

Use HopStock only on systems and data you are authorised to use. It comes with no warranty, and you use it at your own risk.

---

## Licence

This project is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). Commercial use needs a paid licence (see LICENSE).

<p align="center">
  <img src="public/logo.svg" alt="KCastle" height="64">
</p>

<p align="center">
  <b>Self-hosted sign-in analytics and bot protection for <a href="https://www.better-auth.com">Better Auth</a>.</b><br>
  One dashboard for every app you run, an invisible proof-of-work challenge instead of CAPTCHAs,
  a live view of bots hammering your server, and no data leaving it.
</p>

<p align="center">
  <a href="https://kondzio-p.github.io/kcastle/">Website</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#connecting-an-app">Connecting an app</a> ·
  <a href="SECURITY.md">Security</a>
</p>

![KCastle overview](docs/screenshots/overview.png)

## Why

Hosted auth dashboards and bot-protection services see every sign-in of every user: e-mail
addresses, IP addresses and devices. KCastle is a small Next.js service you run next to your apps.
It records authentication events, shows them on a dashboard and decides in real time whether a
sign-in attempt should pass, solve a challenge or be blocked. Everything stays in your own PostgreSQL.

## Features

**Dashboard**
- Active users (24 h), new users, sign-ins and failed sign-ins with period-over-period change
- Charts of total and active users, daily sign-ins and weekly retention
- Live event feed, world map and top countries
- Full event log with filters (type, e-mail, IP, date range) and a user list with last location
- Several projects in one panel, each with its own API key and rules
- Privacy mode that masks e-mails, names and IPs, for screen sharing

**Protection**
- **Credential stuffing**: failed sign-ins from one IP against at least 3 different accounts
- **Velocity**: sign-ins, sign-ups and password resets per IP (resets weighted ×3)
- Escalation: allow → ALTCHA challenge → temporary block; repeat blocks double in length (up to 24 h)
- [ALTCHA](https://altcha.org) proof-of-work solved silently in the browser: no Google, no
  Cloudflare, no puzzles for real users
- Solutions are single-use, valid for 5 minutes and bound to the IP that received them
- Manual block and unblock, allow-list and per-project rule tuning in the panel
- **Fail-open**: if KCastle is down or slow (800 ms timeout), your users can still sign in

**Server monitoring**
- A small agent on each server reports closed-port probes (UFW or its own iptables LOG rule),
  SSH login attempts, reverse-proxy traffic (Nginx Proxy Manager or nginx `combined` logs) and fail2ban bans
- Attacks per day or hour, attacker map and countries, most active IPs, probed ports, SSH usernames
  and the paths scanners look for (`.env`, `wp-login.php`, `.git/config`…)
- Traffic per website: requests, 4xx/5xx and the share of scanner traffic
- Ban and unban from the panel through fail2ban; the `kcastle` jail blocks all host ports and traffic
  to Docker containers (`DOCKER-USER`)
- Automatic bans for website scanners: an IP that probes several distinct known attack paths
  (5 in 10 minutes by default) is banned; private networks, Tailscale, IPs with a successful SSH
  login and your own allowlist are never banned

**Privacy**
- Offline IP geolocation from a local `.mmdb` file (DB-IP City Lite or MaxMind GeoLite2); IPs are
  never sent to a third party
- Write-only ingestion API; API keys are stored as SHA-256 hashes

## Screenshots

| Events | Blocks |
|---|---|
| ![Events](docs/screenshots/events.png) | ![Blocks](docs/screenshots/blocks.png) |
| **Users** | **Project settings** |
| ![Users](docs/screenshots/users.png) | ![Settings](docs/screenshots/settings.png) |

| **Server: attacks** | **Server: websites** |
| ![Attacks on the server](docs/screenshots/server-attacks.png) | ![Websites](docs/screenshots/server-sites.png) |

<p align="center"><img src="docs/screenshots/mobile.png" alt="Mobile view" width="300"></p>

The panel UI is in Polish.

## How it works

```
 browser ──► your app (Better Auth + kcastle() plugin) ──► KCastle ──► PostgreSQL
                 before sign-in:  POST /api/v1/decide
                 after the request: POST /api/v1/events

 decision "challenge" → 403 with an ALTCHA challenge
 → kcastleClient() solves it in the background and retries the request
```

1. Before `sign-in`, `sign-up` and `forget-password`, the server plugin asks KCastle for a decision.
2. `allow` lets the request through. `challenge` returns a 403 with an ALTCHA challenge; the client
   plugin solves it (SHA-256 proof-of-work, typically 0.2–1 s) and retries with the solution header.
   `block` returns 429 with `Retry-After`.
3. After the request, the plugin records the outcome (`sign_in`, `sign_in_failed`, `sign_up`,
   `sign_out`, `password_reset_request`, `password_reset` and an hourly `session_active`).

### Default rules

| Rule | Counted per IP in a 15-minute window | Challenge | Block |
|---|---|---|---|
| Credential stuffing | failed sign-ins, when they target ≥ 3 different accounts | after 10 | after 30 |
| Velocity | sign-ins + sign-ups + password resets × 3 | from 20 | from 60 |

Challenge difficulty grows with every 10 points above the threshold (50k → 600k SHA-256 attempts).
Successful sign-ins never count towards credential stuffing, so an office behind one NAT is fine.

## Quick start

Docker Compose (PostgreSQL 17 + KCastle):

```sh
git clone https://github.com/kondzio-p/kcastle && cd kcastle
cp .env.example .env              # set POSTGRES_PASSWORD=$(openssl rand -base64 32)
sh deploy/wdroz.sh                # builds, starts and waits for the health check
docker exec -it kcastle node scripts/admin.mjs you@example.com    # panel account, password printed once
docker exec -it kcastle node scripts/project.mjs shop "Shop"       # project, API key printed once
```

The panel listens on `127.0.0.1:8300` only. Keep it private: `sh deploy/tailscale.sh` exposes it to
your Tailscale network only. Behind a reverse proxy with HTTPS, set `COOKIE_SECURE=true`. Apps on
the same host reach the API over the `kcastle` Docker network at `http://kcastle:3000`.

Local development without Docker (PGlite acts as PostgreSQL):

```sh
npm install
npm run db:local                  # PostgreSQL wire protocol on :54329, data in ./dane
npm run dev                       # http://localhost:8300, migrations run on start
```

## Connecting an app

```sh
npm run pack:tgz -w kcastle-better-auth     # dist/kcastle-better-auth-0.1.0.tgz
```

Copy the tarball into your app (for example `vendor/`) and add
`"kcastle-better-auth": "file:vendor/kcastle-better-auth-0.1.0.tgz"` to its dependencies.

Server:

```ts
import { betterAuth } from 'better-auth'
import { kcastle } from 'kcastle-better-auth'

export const auth = betterAuth({
  // …
  plugins: [kcastle()], // reads KCASTLE_URL and KCASTLE_API_KEY
})
```

Client:

```ts
import { createAuthClient } from 'better-auth/react'
import { kcastleClient } from 'kcastle-better-auth/client'

export const authClient = createAuthClient({ plugins: [kcastleClient()] })
```

## Server agent

The agent (`agent/`) is a single Python file with no dependencies, shipped as a Docker image with
`journalctl`. It runs in the host network namespace and reads, read-only, the systemd journal,
`/var/log/fail2ban.log` and the reverse proxy logs.

```sh
docker exec -it kcastle node scripts/server.mjs vps "Production VPS"   # agent key, printed once
cp agent/.env.example agent/.env                                      # KCASTLE_AGENT_KEY=ks_vps_…
sh agent/fail2ban/install.sh          # optional: "kcastle" jail for bans from the panel
docker compose -f agent/compose.yml up -d --build
```

| Source | Read from |
|---|---|
| Closed-port probes | `[UFW BLOCK]` kernel log lines, or an iptables `LOG` rule (`MANAGE_FIREWALL=true`) |
| SSH | `ssh.service` journal: invalid users, failed and accepted logins, pre-auth disconnects |
| Websites | access logs, Nginx Proxy Manager or nginx `combined` format |
| fail2ban | bans and unbans from its log, the live ban list and commands over its control socket |

Events are classified on the KCastle side (for example what counts as a scan), so rule changes do
not need a new agent. Server events are kept for 30 days (`SERVER_RETENTION_DAYS`).

## API

Endpoints take a key as `Authorization: Bearer …`: a project key `kc_…` or a server agent key `ks_…`.

| Endpoint | Body | Result |
|---|---|---|
| `POST /api/v1/decide` | `{ action, ip, email?, userAgent?, solution? }` | `{ decision: "allow" \| "challenge" \| "block", … }` |
| `POST /api/v1/events` | one event or `{ events: [...] }` (max 100) | `{ ok, count }` |
| `POST /api/v1/server/events` | `{ events: [...] }` (max 1000), agent key `ks_…` | `{ ok, count }` |
| `POST /api/v1/server/sync` | `{ info, bans, results }`, agent key | `{ commands }` |
| `GET /api/zdrowie` | | health check |

## Tests

```sh
npm run project -- test "Test"              # prints an API key
KCASTLE_API_KEY=kc_test_… npm test
```

The suite runs a real Better Auth instance with the plugin against a running KCastle. It simulates
credential stuffing, velocity and password-reset floods, replayed ALTCHA solutions and an outage
(fail-open), and drives the browser client solving challenges in the background. It also checks the
TOTP implementation against the RFC 6238 test vectors.

## Stack

Next.js 15 (App Router, server actions) · React 19 · Tailwind CSS · PostgreSQL (`pg`, plain SQL
migrations) · Recharts · d3-geo · altcha-lib · maxmind · TypeScript · Python (agent)

## License

[MIT](LICENSE). IP geolocation by [DB-IP](https://db-ip.com) (CC BY 4.0).

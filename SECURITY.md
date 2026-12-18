# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's
[private vulnerability reporting](https://github.com/kondzio-p/kcastle/security/advisories/new)
and include steps to reproduce. You will get a reply within a few days.

## Design

**Panel**
- Not meant to be public: it binds to `127.0.0.1` and is reached through a VPN (Tailscale) or an
  authenticated reverse proxy.
- Passwords hashed with scrypt; unknown e-mails are checked against a dummy hash, so response time
  does not reveal which accounts exist.
- Optional TOTP two-factor authentication (RFC 6238, ±30 s window, codes cannot be replayed).
- Sign-in lockout after 5 failures per IP or 10 per account in 15 minutes.
- Sessions: random 256-bit token, only its SHA-256 hash stored, `HttpOnly`, `SameSite=Strict`,
  7-day lifetime, "sign out everywhere"; a password change ends all other sessions.
- Every change made in the panel (blocks, rules, keys, 2FA, password) goes to an audit log.
- Server actions validate and length-limit every input; IP addresses are checked with `net.isIP`.
- Headers: strict Content-Security-Policy (`default-src 'self'`, `frame-ancestors 'none'`,
  `base-uri 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store`.
- Privacy mode masks personal data on screen.

**API**
- Per-project keys (`kc_<project>_<192 random bits>`), stored only as SHA-256 hashes, rotatable.
- Ingestion is write-only: a key cannot read anything back.
- Strict schemas (zod), 64 KB body limit, batch limit of 100 events, per-project rate limits.
- ALTCHA solutions are HMAC-signed, single-use, expire after 5 minutes and are bound to the IP.

**Plugin**
- Fails open with an 800 ms timeout, so an outage of KCastle never locks users out.
- The API key stays on the server; the browser only ever sees challenges.

**Server agent**
- Reads logs read-only; the only write access is the fail2ban control socket (for ban/unban) and,
  when `MANAGE_FIREWALL=true`, one iptables `LOG` rule.
- Runs with a read-only filesystem, all capabilities dropped except `DAC_READ_SEARCH` (reading
  root-owned logs) and `NET_ADMIN`/`NET_RAW` (the optional LOG rule), and `no-new-privileges`.
- Accepts only ban/unban commands for a valid IP and a jail fail2ban reports; it never runs shell
  commands from KCastle. Agent keys (`ks_…`) are stored as SHA-256 hashes and can be rotated.

**Deployment**
- The container runs as a non-root user with a read-only filesystem, all Linux capabilities
  dropped, `no-new-privileges`, and memory and process limits.
- PostgreSQL is reachable only on an internal Docker network.
- IP geolocation uses a local database; no IP address is sent to a third party.

## Limits

KCastle only sees traffic of the apps connected to it. It has no shared reputation data about
IP addresses across the internet and no browser fingerprinting.

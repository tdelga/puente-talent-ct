# Deploy TrackerAPI

A small REST API that tracks deployments to a server and their lifecycle
(`pending` → `success` | `failed`). Built with Bun's native HTTP server
(`Bun.serve`), no framework, in-memory storage.

## Install

```bash
bun install
```

## Run

```bash
bun run start   # or: bun run dev (watch mode)
```

The server listens on `http://localhost:3000` by default (override with the
`PORT` env var).

## Test

```bash
bun test
```

## Type check

```bash
bun run typecheck
```

## API

| Method | Path                      | Description                                    |
|--------|---------------------------|-------------------------------------------------|
| POST   | `/deployments`            | Create a deployment (`status: "pending"`)       |
| GET    | `/deployments`            | List deployments, newest first (filters: `service`, `status`) |
| PATCH  | `/deployments/:id`        | Transition a pending deployment to `success`/`failed` |
| GET    | `/services/:name/latest`  | Latest successful deployment for a service      |
| GET    | `/health`                 | Health check (`{ status, uptime }`)             |

### Example

```bash
curl -X POST localhost:3000/deployments \
  -H "Content-Type: application/json" \
  -d '{"service":"api","version":"1.2.0"}'

curl -X PATCH localhost:3000/deployments/<id> \
  -H "Content-Type: application/json" \
  -d '{"status":"success"}'
```

## Deploying this to a self-hosted Ubuntu server

I'd run the Bun process under a process manager like `pm2` or a plain
`systemd` unit so it restarts automatically on crash or reboot, rather than
running `bun run start` in a raw terminal. In front of it I'd put Caddy or
nginx as a reverse proxy to terminate TLS, handle the domain, and give me a
stable port 443 → 3000 mapping; Caddy is the lower-effort choice since it
handles Let's Encrypt certificates automatically. For CI/CD I'd keep the
GitHub Actions workflow already in this repo for type-checking and tests on
every push, and extend it with a deploy job that SSHs into the server (or
uses a webhook) to pull the latest main branch and restart the service after
checks pass — Coolify would remove most of that glue if I wanted a simpler
self-hosted PaaS on top of the same Ubuntu box. For monitoring, I'd start
with the `/health` endpoint wired into an uptime checker (e.g. UptimeRobot or
a cron hitting it) plus `journalctl`/pm2 logs, and add basic resource alerts
(disk, memory) at the OS level so I know before the box falls over, not
after.

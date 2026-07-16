import { DeploymentStore } from "./store";
import type { DeploymentRepository, DeploymentStatus } from "./types";

const VALID_STATUSES: DeploymentStatus[] = ["pending", "success", "failed"];
const FINAL_STATUSES: DeploymentStatus[] = ["success", "failed"];

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

export function createApp(store: DeploymentRepository = new DeploymentStore()) {
  const startedAt = Date.now();

  async function fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const { pathname } = url;
    const method = req.method;

    if (method === "GET" && pathname === "/health") {
      const uptime = (Date.now() - startedAt) / 1000;
      const dbHealthy = store.ping ? store.ping() : true;
      if (!dbHealthy) {
        return json({ status: "error", uptime }, 503);
      }
      return json({ status: "ok", uptime });
    }

    if (method === "POST" && pathname === "/deployments") {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return error("Invalid JSON body", 400);
      }

      const { service, version } = (body ?? {}) as Record<string, unknown>;
      if (typeof service !== "string" || service.trim() === "") {
        return error("'service' is required and must be a non-empty string", 400);
      }
      if (typeof version !== "string" || version.trim() === "") {
        return error("'version' is required and must be a non-empty string", 400);
      }

      const deployment = store.create(service, version);
      return json(deployment, 201);
    }

    if (method === "GET" && pathname === "/deployments") {
      const service = url.searchParams.get("service") ?? undefined;
      const status = url.searchParams.get("status") ?? undefined;

      if (status && !VALID_STATUSES.includes(status as DeploymentStatus)) {
        return error(
          `Invalid 'status' filter. Must be one of: ${VALID_STATUSES.join(", ")}`,
          400
        );
      }

      return json(store.list({ service, status }));
    }

    const patchMatch = pathname.match(/^\/deployments\/([^/]+)$/);
    if (method === "PATCH" && patchMatch) {
      const id = patchMatch[1]!;
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return error("Invalid JSON body", 400);
      }

      const { status } = (body ?? {}) as Record<string, unknown>;
      if (status !== "success" && status !== "failed") {
        return error("'status' must be one of: success, failed", 400);
      }

      const deployment = store.findById(id);
      if (!deployment) {
        return error(`Deployment '${id}' not found`, 404);
      }
      if (FINAL_STATUSES.includes(deployment.status)) {
        return error(
          `Deployment '${id}' is already finalized with status '${deployment.status}'`,
          409
        );
      }

      const updated = store.updateStatus(id, status);
      return json(updated);
    }

    const latestMatch = pathname.match(/^\/services\/([^/]+)\/latest$/);
    if (method === "GET" && latestMatch) {
      const name = decodeURIComponent(latestMatch[1]!);
      const deployment = store.latestSuccessful(name);
      if (!deployment) {
        return error(`No successful deployment found for service '${name}'`, 404);
      }
      return json(deployment);
    }

    return error("Not found", 404);
  }

  return { fetch, store };
}

if (import.meta.main) {
  // Persist to a SQLite file by default when actually running the server;
  // tests keep using the in-memory store (createApp()) for speed/isolation.
  const { SqliteDeploymentStore } = await import("./sqliteStore");
  const dbPath = process.env.DB_PATH ?? "deployments.sqlite";
  const app = createApp(new SqliteDeploymentStore(dbPath));
  const port = Number(process.env.PORT ?? 3000);
  Bun.serve({ port, fetch: app.fetch });
  console.log(`Deploy TrackerAPI listening on http://localhost:${port} (db: ${dbPath})`);
}

import { describe, expect, test } from "bun:test";
import { createApp } from "./server";
import type { Deployment } from "./types";

const BASE = "http://localhost";

function req(app: ReturnType<typeof createApp>, path: string, init?: RequestInit) {
  return app.fetch(new Request(BASE + path, init));
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

async function createDeployment(
  app: ReturnType<typeof createApp>,
  service: string,
  version: string
) {
  const res = await req(app, "/deployments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ service, version }),
  });
  return { res, body: await json<Deployment>(res) };
}

describe("POST /deployments", () => {
  test("creates a deployment with status pending and returns 201", async () => {
    const app = createApp();
    const { res, body } = await createDeployment(app, "api", "1.0.0");

    expect(res.status).toBe(201);
    expect(body.service).toBe("api");
    expect(body.version).toBe("1.0.0");
    expect(body.status).toBe("pending");
    expect(body.id).toBeDefined();
    expect(body.createdAt).toBeDefined();
  });

  test("rejects invalid payloads with 400", async () => {
    const app = createApp();
    const res = await req(app, "/deployments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service: "" }),
    });

    expect(res.status).toBe(400);
    const body = await json<{ error: string }>(res);
    expect(body.error).toBeDefined();
  });
});

describe("PATCH /deployments/:id - status transitions", () => {
  test("allows pending -> success", async () => {
    const app = createApp();
    const { body: created } = await createDeployment(app, "web", "2.0.0");

    const res = await req(app, `/deployments/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "success" }),
    });

    expect(res.status).toBe(200);
    const body = await json<Deployment>(res);
    expect(body.status).toBe("success");
  });

  test("allows pending -> failed", async () => {
    const app = createApp();
    const { body: created } = await createDeployment(app, "web", "2.0.1");

    const res = await req(app, `/deployments/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "failed" }),
    });

    expect(res.status).toBe(200);
    const body = await json<Deployment>(res);
    expect(body.status).toBe("failed");
  });

  test("rejects updates to already finalized deployments with 409", async () => {
    const app = createApp();
    const { body: created } = await createDeployment(app, "web", "2.0.2");

    await req(app, `/deployments/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "success" }),
    });

    const res = await req(app, `/deployments/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "failed" }),
    });

    expect(res.status).toBe(409);
  });

  test("returns 404 for a non-existent deployment", async () => {
    const app = createApp();
    const res = await req(app, "/deployments/does-not-exist", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "success" }),
    });

    expect(res.status).toBe(404);
  });

  test("rejects invalid status values with 400", async () => {
    const app = createApp();
    const { body: created } = await createDeployment(app, "web", "2.0.3");

    const res = await req(app, `/deployments/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "bogus" }),
    });

    expect(res.status).toBe(400);
  });
});

describe("GET /deployments", () => {
  test("returns all deployments newest first, filterable by service and status", async () => {
    const app = createApp();
    await createDeployment(app, "api", "1.0.0");
    const { body: second } = await createDeployment(app, "api", "1.0.1");
    const { body: third } = await createDeployment(app, "web", "1.0.0");

    await req(app, `/deployments/${second.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "success" }),
    });

    const all = await json<Deployment[]>(await req(app, "/deployments"));
    expect(all.length).toBe(3);
    expect(all[0]?.id).toBe(third.id);

    const apiOnly = await json<Deployment[]>(
      await req(app, "/deployments?service=api")
    );
    expect(apiOnly.length).toBe(2);

    const successOnly = await json<Deployment[]>(
      await req(app, "/deployments?service=api&status=success")
    );
    expect(successOnly.length).toBe(1);
    expect(successOnly[0]?.id).toBe(second.id);
  });
});

describe("GET /services/:name/latest", () => {
  test("returns the most recent successful deployment", async () => {
    const app = createApp();
    const { body: first } = await createDeployment(app, "api", "1.0.0");
    const { body: second } = await createDeployment(app, "api", "1.0.1");

    await req(app, `/deployments/${first.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "success" }),
    });
    await req(app, `/deployments/${second.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "success" }),
    });

    const res = await req(app, "/services/api/latest");
    const body = await json<Deployment>(res);

    expect(res.status).toBe(200);
    expect(body.id).toBe(second.id);
  });

  test("returns 404 when no successful deployment exists", async () => {
    const app = createApp();
    const res = await req(app, "/services/unknown/latest");
    expect(res.status).toBe(404);
  });
});

describe("GET /health", () => {
  test("returns status ok and uptime", async () => {
    const app = createApp();
    const res = await req(app, "/health");
    const body = await json<{ status: string; uptime: number }>(res);

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(typeof body.uptime).toBe("number");
  });
});

import { describe, expect, test } from "bun:test";
import { SqliteDeploymentStore } from "./sqliteStore";
import { createApp } from "./server";

describe("SqliteDeploymentStore", () => {
  test("creates, lists (newest first) and updates status", () => {
    const store = new SqliteDeploymentStore(":memory:");

    store.create("api", "1.0.0");
    const second = store.create("api", "1.0.1");
    const third = store.create("web", "1.0.0");

    const all = store.list({});
    expect(all.length).toBe(3);
    expect(all[0]?.id).toBe(third.id);

    const updated = store.updateStatus(second.id, "success");
    expect(updated?.status).toBe("success");
    expect(store.findById(second.id)?.status).toBe("success");

    const apiOnly = store.list({ service: "api" });
    expect(apiOnly.length).toBe(2);
  });

  test("latestSuccessful returns the most recent successful deployment", () => {
    const store = new SqliteDeploymentStore(":memory:");

    const first = store.create("api", "1.0.0");
    const second = store.create("api", "1.0.1");
    store.updateStatus(first.id, "success");
    store.updateStatus(second.id, "success");

    expect(store.latestSuccessful("api")?.id).toBe(second.id);
    expect(store.latestSuccessful("unknown")).toBeUndefined();
  });

  test("works end-to-end through the HTTP app", async () => {
    const app = createApp(new SqliteDeploymentStore(":memory:"));

    const createRes = await app.fetch(
      new Request("http://localhost/deployments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service: "api", version: "1.0.0" }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string };

    const patchRes = await app.fetch(
      new Request(`http://localhost/deployments/${created.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "success" }),
      })
    );
    expect(patchRes.status).toBe(200);

    const latestRes = await app.fetch(
      new Request("http://localhost/services/api/latest")
    );
    expect(latestRes.status).toBe(200);
  });

  test("ping reflects real DB connectivity", () => {
    const store = new SqliteDeploymentStore(":memory:");
    expect(store.ping()).toBe(true);
  });
});

describe("GET /health with SQLite store", () => {
  test("returns 200 when the DB is reachable", async () => {
    const app = createApp(new SqliteDeploymentStore(":memory:"));
    const res = await app.fetch(new Request("http://localhost/health"));
    const body = (await res.json()) as { status: string };

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
  });

  test("returns 503 when the DB connection is down", async () => {
    const store = new SqliteDeploymentStore(":memory:");
    const app = createApp(store);

    // Simulate the DB going away underneath the app.
    (store as unknown as { db: { close(): void } }).db.close();

    const res = await app.fetch(new Request("http://localhost/health"));
    const body = (await res.json()) as { status: string };

    expect(res.status).toBe(503);
    expect(body.status).toBe("error");
  });
});

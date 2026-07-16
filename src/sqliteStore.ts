import { Database } from "bun:sqlite";
import type {
  Deployment,
  DeploymentFilters,
  DeploymentRepository,
  DeploymentStatus,
} from "./types";

/**
 * SQLite-backed implementation (bonus persistence layer).
 * Ordering uses the auto-incrementing `seq` rowid rather than `createdAt`,
 * since the timestamp only has millisecond resolution and can tie when
 * deployments are created in quick succession.
 */
export class SqliteDeploymentStore implements DeploymentRepository {
  private db: Database;

  constructor(path = ":memory:") {
    this.db = new Database(path);
    this.db.run(`
      CREATE TABLE IF NOT EXISTS deployments (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT UNIQUE NOT NULL,
        service TEXT NOT NULL,
        version TEXT NOT NULL,
        status TEXT NOT NULL,
        createdAt TEXT NOT NULL
      )
    `);
  }

  create(service: string, version: string): Deployment {
    const deployment: Deployment = {
      id: crypto.randomUUID(),
      service,
      version,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.db
      .query(
        `INSERT INTO deployments (id, service, version, status, createdAt)
         VALUES ($id, $service, $version, $status, $createdAt)`
      )
      .run({
        $id: deployment.id,
        $service: deployment.service,
        $version: deployment.version,
        $status: deployment.status,
        $createdAt: deployment.createdAt,
      });
    return deployment;
  }

  findById(id: string): Deployment | undefined {
    const row = this.db
      .query<Deployment, { $id: string }>(
        `SELECT id, service, version, status, createdAt FROM deployments WHERE id = $id`
      )
      .get({ $id: id });
    return row ?? undefined;
  }

  updateStatus(id: string, status: DeploymentStatus): Deployment | undefined {
    this.db
      .query(`UPDATE deployments SET status = $status WHERE id = $id`)
      .run({ $status: status, $id: id });
    return this.findById(id);
  }

  list(filters: DeploymentFilters): Deployment[] {
    const conditions: string[] = [];
    const params: Record<string, string> = {};

    if (filters.service) {
      conditions.push("service = $service");
      params.$service = filters.service;
    }
    if (filters.status) {
      conditions.push("status = $status");
      params.$status = filters.status;
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    return this.db
      .query<Deployment, Record<string, string>>(
        `SELECT id, service, version, status, createdAt FROM deployments ${where} ORDER BY seq DESC`
      )
      .all(params);
  }

  latestSuccessful(service: string): Deployment | undefined {
    const row = this.db
      .query<Deployment, { $service: string }>(
        `SELECT id, service, version, status, createdAt FROM deployments
         WHERE service = $service AND status = 'success'
         ORDER BY seq DESC LIMIT 1`
      )
      .get({ $service: service });
    return row ?? undefined;
  }

  /** Real readiness check: round-trips a trivial query against SQLite. */
  ping(): boolean {
    try {
      this.db.query("SELECT 1").get();
      return true;
    } catch {
      return false;
    }
  }
}

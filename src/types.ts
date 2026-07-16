export type DeploymentStatus = "pending" | "success" | "failed";

export interface Deployment {
  id: string;
  service: string;
  version: string;
  status: DeploymentStatus;
  createdAt: string;
}

export interface CreateDeploymentInput {
  service: string;
  version: string;
}

export interface UpdateDeploymentInput {
  status: Extract<DeploymentStatus, "success" | "failed">;
}

export interface DeploymentFilters {
  service?: string;
  status?: string;
}

/** Storage-agnostic contract implemented by both the in-memory and SQLite stores. */
export interface DeploymentRepository {
  create(service: string, version: string): Deployment;
  findById(id: string): Deployment | undefined;
  updateStatus(id: string, status: DeploymentStatus): Deployment | undefined;
  list(filters: DeploymentFilters): Deployment[];
  latestSuccessful(service: string): Deployment | undefined;
  /**
   * Readiness check for the underlying storage. Optional because the
   * in-memory store has no real dependency to fail; SQLite implements it
   * with an actual query so /health reflects real DB connectivity.
   */
  ping?(): boolean;
}

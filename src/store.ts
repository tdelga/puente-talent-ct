import type {
  Deployment,
  DeploymentFilters,
  DeploymentRepository,
  DeploymentStatus,
} from "./types";

/** In-memory implementation. Fast and isolated — used by default in tests. */
export class DeploymentStore implements DeploymentRepository {
  private deployments: Deployment[] = [];

  create(service: string, version: string): Deployment {
    const deployment: Deployment = {
      id: crypto.randomUUID(),
      service,
      version,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.deployments.push(deployment);
    return deployment;
  }

  findById(id: string): Deployment | undefined {
    return this.deployments.find((d) => d.id === id);
  }

  updateStatus(id: string, status: DeploymentStatus): Deployment | undefined {
    const deployment = this.findById(id);
    if (!deployment) return undefined;
    deployment.status = status;
    return deployment;
  }

  list(filters: DeploymentFilters): Deployment[] {
    let results = [...this.deployments];
    if (filters.service) {
      results = results.filter((d) => d.service === filters.service);
    }
    if (filters.status) {
      results = results.filter((d) => d.status === filters.status);
    }
    // Insertion order is already chronological, so reversing gives newest
    // first without relying on createdAt, which only has millisecond
    // resolution and can tie under fast, sequential creation.
    return results.reverse();
  }

  latestSuccessful(service: string): Deployment | undefined {
    for (let i = this.deployments.length - 1; i >= 0; i--) {
      const deployment = this.deployments[i]!;
      if (deployment.service === service && deployment.status === "success") {
        return deployment;
      }
    }
    return undefined;
  }

  /** Nothing to actually check — there's no external dependency in memory. */
  ping(): boolean {
    return true;
  }
}

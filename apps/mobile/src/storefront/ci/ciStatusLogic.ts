// Storefront Code (fork): pure CI status helpers shared by mobile components and unit tests.
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";

const CI_TASK_PATTERN = /\b(ci|gate|deploy|production|manifest|workflow|github actions)\b/i;

export interface PendingBackgroundTaskLike {
  readonly description?: string | null | undefined;
  readonly awaited?: boolean | undefined;
}

export interface ScopedProjectCiStatus {
  readonly environmentId: EnvironmentId;
  readonly status: StorefrontProjectCiStatus;
}

export function ciProjectKey(environmentId: EnvironmentId, projectId: ProjectId): string {
  return `${environmentId}\0${projectId}`;
}

/** True when a thread has a background task waiting on CI or a deploy. */
export function isThreadWaitingOnCi(
  tasks: ReadonlyArray<PendingBackgroundTaskLike> | undefined,
): boolean {
  if (!tasks || tasks.length === 0) return false;
  return tasks.some((task) => CI_TASK_PATTERN.test(task.description ?? ""));
}

/** Filters to non-green CI projects (failed first, then running, newest updated first). */
export function selectVisibleCiProjects(
  byKey: ReadonlyMap<string, ScopedProjectCiStatus>,
): ReadonlyArray<ScopedProjectCiStatus> {
  const visible: ScopedProjectCiStatus[] = [];
  for (const entry of byKey.values()) {
    if (entry.status.state === "running" || entry.status.state === "failed") {
      visible.push(entry);
    }
  }
  visible.sort((a, b) => {
    if (a.status.state !== b.status.state) {
      return a.status.state === "failed" ? -1 : 1;
    }
    return b.status.updatedAt.localeCompare(a.status.updatedAt);
  });
  return visible;
}

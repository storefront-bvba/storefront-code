// Storefront Code (fork): client-side cache & polling for per-project default-branch CI status.
// One mounted poller feeds the sidebar footer strip, project folders, and thread rows.
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";
import * as Effect from "effect/Effect";
import * as Atom from "effect/reactivity/Atom";
import { useEffect, useSyncExternalStore } from "react";

import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentSummaries } from "../../state/presentation";
import { readCiStatus } from "./ciHost";

const POLL_INTERVAL_MS = 60_000;

const CI_TASK_PATTERN = /\b(ci|gate|deploy|production|manifest|workflow|github actions)\b/i;

export interface ScopedProjectCiStatus {
  readonly environmentId: EnvironmentId;
  readonly status: StorefrontProjectCiStatus;
}

export function ciProjectKey(environmentId: EnvironmentId, projectId: ProjectId): string {
  return `${environmentId}\0${projectId}`;
}

export interface PendingBackgroundTaskLike {
  readonly description?: string | null | undefined;
  readonly awaited?: boolean | undefined;
}

/** True when a thread has an active/awaited background task waiting on CI or a deploy. */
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

/** Picks the highest-priority visible CI status across a project group's member refs. */
export function resolveGroupCiStatus(
  byKey: ReadonlyMap<string, ScopedProjectCiStatus>,
  refs: ReadonlyArray<ScopedProjectRef>,
): ScopedProjectCiStatus | null {
  let chosen: ScopedProjectCiStatus | null = null;
  for (const ref of refs) {
    const entry = byKey.get(ciProjectKey(ref.environmentId, ref.projectId));
    if (!entry || entry.status.state === "green") continue;
    if (entry.status.state === "failed") return entry;
    if (chosen === null) chosen = entry;
  }
  return chosen;
}

let snapshotMap: ReadonlyMap<string, ScopedProjectCiStatus> = new Map();
let visibleList: ReadonlyArray<ScopedProjectCiStatus> = [];
const listeners = new Set<() => void>();

function notify() {
  visibleList = selectVisibleCiProjects(snapshotMap);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshotMap() {
  return snapshotMap;
}

function getVisibleList() {
  return visibleList;
}

export function setEnvironmentCiStatuses(
  environmentId: EnvironmentId,
  projects: ReadonlyArray<StorefrontProjectCiStatus>,
) {
  const next = new Map(snapshotMap);
  for (const key of next.keys()) {
    if (key.startsWith(`${environmentId}\0`)) {
      next.delete(key);
    }
  }
  for (const status of projects) {
    next.set(ciProjectKey(environmentId, status.projectId), { environmentId, status });
  }
  snapshotMap = next;
  notify();
}

export function clearCiStatusesForTesting() {
  snapshotMap = new Map();
  notify();
}

const ciStatusAtom = Atom.family((environmentId: EnvironmentId) =>
  connectionAtomRuntime
    .atom(() =>
      readCiStatus(environmentId).pipe(
        Effect.tap((read) =>
          Effect.sync(() => {
            if (read._tag === "Ok") {
              setEnvironmentCiStatuses(environmentId, read.status.projects);
            }
          }),
        ),
        Effect.catch(() => Effect.void),
      ),
    )
    .pipe(Atom.setIdleTTL(POLL_INTERVAL_MS), Atom.withLabel(`storefront-ci:${environmentId}`)),
);

/** Polls connected environments while visible; mounted once in the sidebar footer. */
export function usePollStorefrontCi(enabled: boolean) {
  const connectedIds = useAtomValue(environmentSummaries.connectedEnvironmentIdsAtom);
  const envKey = connectedIds.join("\0");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls connected hosts for CI status while the sidebar is visible
  useEffect(() => {
    if (!enabled || envKey.length === 0) return;
    const ids = envKey.split("\0") as Array<EnvironmentId>;

    const refreshAll = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      for (const id of ids) {
        const atom = ciStatusAtom(id);
        appAtomRegistry.mount(atom);
        appAtomRegistry.refresh(atom);
      }
    };

    refreshAll();
    const timer = window.setInterval(refreshAll, POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshAll();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, envKey]);
}

export function useVisibleCiProjects(): ReadonlyArray<ScopedProjectCiStatus> {
  return useSyncExternalStore(subscribe, getVisibleList, getVisibleList);
}

export function useProjectCiStatus(
  environmentId: EnvironmentId,
  projectId: ProjectId,
): ScopedProjectCiStatus | null {
  const map = useSyncExternalStore(subscribe, getSnapshotMap, getSnapshotMap);
  const entry = map.get(ciProjectKey(environmentId, projectId)) ?? null;
  if (entry === null || entry.status.state === "green") return null;
  return entry;
}

export function useProjectGroupCiStatus(
  refs: ReadonlyArray<ScopedProjectRef>,
): ScopedProjectCiStatus | null {
  const map = useSyncExternalStore(subscribe, getSnapshotMap, getSnapshotMap);
  return resolveGroupCiStatus(map, refs);
}

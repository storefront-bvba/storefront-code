// Storefront Code (fork): mobile cache & foreground poller for per-project default-branch CI status.
// Reference-counted so multiple mounted thread lists share one timer and pause in the background.
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { ciProjectKey, selectVisibleCiProjects, type ScopedProjectCiStatus } from "./ciStatusLogic";
import { readHostCiStatus } from "./hostCiClient";

const POLL_INTERVAL_MS = 60_000;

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

function setEnvironmentCiStatuses(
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

let activeSubscribers = 0;
let currentEnvIds: ReadonlyArray<EnvironmentId> = [];
let pollTimer: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let inFlight = false;

async function refreshNow() {
  if (inFlight || AppState.currentState !== "active" || currentEnvIds.length === 0) return;
  inFlight = true;
  try {
    const ids = [...currentEnvIds];
    await Promise.all(
      ids.map(async (environmentId) => {
        const result = await readHostCiStatus(environmentId);
        if (result._tag === "Ok") {
          setEnvironmentCiStatuses(environmentId, result.value.projects);
        }
      }),
    );
  } finally {
    inFlight = false;
  }
}

function startPolling() {
  if (pollTimer !== null) return;
  void refreshNow();
  pollTimer = setInterval(() => {
    void refreshNow();
  }, POLL_INTERVAL_MS);
  appStateSub = AppState.addEventListener("change", (state: AppStateStatus) => {
    if (state === "active") void refreshNow();
  });
}

function stopPolling() {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (appStateSub !== null) {
    appStateSub.remove();
    appStateSub = null;
  }
}

/** Keeps foreground CI polling alive while at least one thread list is mounted. */
export function usePollMobileStorefrontCi() {
  const connectedIds = useAtomValue(connectedEnvironmentIdsAtom);
  const envKey = connectedIds.join("\0");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs connected environment ids into the shared foreground CI poller
  useEffect(() => {
    currentEnvIds = envKey.length === 0 ? [] : (envKey.split("\0") as Array<EnvironmentId>);
    if (activeSubscribers > 0 && currentEnvIds.length > 0) {
      void refreshNow();
    }
  }, [envKey]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ref-counts the shared CI polling timer across mounted thread lists
  useEffect(() => {
    activeSubscribers += 1;
    if (activeSubscribers === 1) startPolling();
    return () => {
      activeSubscribers = Math.max(0, activeSubscribers - 1);
      if (activeSubscribers === 0) stopPolling();
    };
  }, []);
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

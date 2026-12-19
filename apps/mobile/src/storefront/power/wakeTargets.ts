// Storefront Code (fork): which hosts a queued message should wake (F8), apart so it tests
// without React Native.
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

/** Matches wakingVoice's 3-minute cap; past this the supervisor's backoff takes over. */
export const MAX_WAKE_WINDOW_MS = 3 * 60_000;

export interface QueuedWakeMessage {
  readonly environmentId: EnvironmentId;
  readonly messageId?: string;
}

/** Hosts with a queued message and no connection, the ones to wake. */
export function hostsToWake(
  queues: Readonly<Record<string, ReadonlyArray<QueuedWakeMessage>>>,
  connected: (environmentId: EnvironmentId) => boolean,
): ReadonlyArray<EnvironmentId> {
  const hosts = new Set<EnvironmentId>();
  for (const queue of Object.values(queues)) {
    for (const message of queue) hosts.add(message.environmentId);
  }
  return [...hosts].filter((environmentId) => !connected(environmentId));
}

export interface WakeWindowStep {
  readonly active: ReadonlyArray<EnvironmentId>;
  readonly settled: ReadonlyArray<EnvironmentId>;
}

/**
 * Tracks a bounded wake window per disconnected host with queued messages so a permanently
 * unreachable host does not keep nudging and overriding supervisor backoff indefinitely.
 * Queueing a new message for the same host starts a fresh window.
 */
export function createWakeWindowTracker(maxWindowMs = MAX_WAKE_WINDOW_MS) {
  const windows = new Map<
    EnvironmentId,
    { startedAt: number; seenMessageIds: Set<string>; expired: boolean }
  >();

  return (
    queues: Readonly<Record<string, ReadonlyArray<QueuedWakeMessage>>>,
    connected: (environmentId: EnvironmentId) => boolean,
    now: number,
  ): WakeWindowStep => {
    const messageIdsByHost = new Map<EnvironmentId, Set<string>>();
    for (const queue of Object.values(queues)) {
      for (const message of queue) {
        if (connected(message.environmentId)) continue;
        let ids = messageIdsByHost.get(message.environmentId);
        if (ids === undefined) {
          ids = new Set();
          messageIdsByHost.set(message.environmentId, ids);
        }
        if (message.messageId !== undefined) ids.add(message.messageId);
      }
    }

    const settled: Array<EnvironmentId> = [];
    for (const environmentId of windows.keys()) {
      if (!messageIdsByHost.has(environmentId)) {
        windows.delete(environmentId);
        settled.push(environmentId);
      }
    }

    const active: Array<EnvironmentId> = [];
    for (const [environmentId, currentIds] of messageIdsByHost) {
      let entry = windows.get(environmentId);
      if (entry === undefined) {
        entry = { startedAt: now, seenMessageIds: new Set(currentIds), expired: false };
        windows.set(environmentId, entry);
      } else {
        let hasNewMessage = false;
        for (const id of currentIds) {
          if (!entry.seenMessageIds.has(id)) {
            hasNewMessage = true;
            break;
          }
        }
        if (hasNewMessage) {
          if (entry.expired) settled.push(environmentId);
          entry.startedAt = now;
          entry.expired = false;
        }
        entry.seenMessageIds = new Set(currentIds);
      }

      if (now - entry.startedAt < maxWindowMs) {
        active.push(environmentId);
      } else {
        entry.expired = true;
      }
    }

    return { active, settled };
  };
}

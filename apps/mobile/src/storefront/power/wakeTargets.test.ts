import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { createWakeWindowTracker, hostsToWake, MAX_WAKE_WINDOW_MS } from "./wakeTargets";

const omarchy = EnvironmentId.make("env-omarchy");
const macbook = EnvironmentId.make("env-macbook");

describe("hostsToWake", () => {
  it("names each host with a queued message and no connection, once", () => {
    const queues = {
      a: [{ environmentId: omarchy }, { environmentId: omarchy }],
      b: [{ environmentId: macbook }],
    };
    expect(hostsToWake(queues, (id) => id === macbook)).toEqual([omarchy]);
  });

  it("wakes nothing when nothing waits or every host is connected", () => {
    expect(hostsToWake({}, () => false)).toEqual([]);
    expect(hostsToWake({ a: [{ environmentId: omarchy }] }, () => true)).toEqual([]);
  });
});

describe("createWakeWindowTracker", () => {
  it("stops nudging a host after the wake window expires and restarts on a new queued message", () => {
    const track = createWakeWindowTracker(MAX_WAKE_WINDOW_MS);
    const queues = { a: [{ environmentId: omarchy, messageId: "m1" }] };

    expect(track(queues, () => false, 1_000)).toEqual({ active: [omarchy], settled: [] });
    expect(track(queues, () => false, 1_000 + MAX_WAKE_WINDOW_MS - 1)).toEqual({
      active: [omarchy],
      settled: [],
    });
    expect(track(queues, () => false, 1_000 + MAX_WAKE_WINDOW_MS)).toEqual({
      active: [],
      settled: [],
    });

    const withFollowUp = {
      a: [
        { environmentId: omarchy, messageId: "m1" },
        { environmentId: omarchy, messageId: "m2" },
      ],
    };
    expect(track(withFollowUp, () => false, 1_000 + MAX_WAKE_WINDOW_MS + 5_000)).toEqual({
      active: [omarchy],
      settled: [omarchy],
    });
  });

  it("settles a host once connected or when its queue empties", () => {
    const track = createWakeWindowTracker(MAX_WAKE_WINDOW_MS);
    const queues = {
      a: [{ environmentId: omarchy, messageId: "m1" }],
      b: [{ environmentId: macbook, messageId: "m2" }],
    };

    expect(track(queues, () => false, 0)).toEqual({
      active: [omarchy, macbook],
      settled: [],
    });
    expect(track(queues, (id) => id === macbook, 10_000)).toEqual({
      active: [omarchy],
      settled: [macbook],
    });
    expect(track({}, () => false, 20_000)).toEqual({
      active: [],
      settled: [omarchy],
    });
  });
});

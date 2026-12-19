import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";
import { describe, expect, it } from "vite-plus/test";

import {
  ciProjectKey,
  isThreadWaitingOnCi,
  selectVisibleCiProjects,
  type ScopedProjectCiStatus,
} from "./ciStatusLogic";

const envId = EnvironmentId.make("env-1");

const makeStatus = (
  overrides: Partial<StorefrontProjectCiStatus> = {},
): StorefrontProjectCiStatus => ({
  projectId: ProjectId.make("proj-osu"),
  repo: "storefront-bvba/osu",
  branch: "master",
  state: "running",
  runId: 100,
  workflowName: "OSU CI Gate & Deploy",
  displayTitle: "Deploy fix",
  headSha: "1234567890abcdef",
  status: "in_progress",
  conclusion: null,
  queuedCount: 0,
  startedAt: "2026-12-14T13:00:00Z",
  updatedAt: "2026-12-14T13:05:00Z",
  url: "https://github.com/storefront-bvba/osu/actions/runs/100",
  ...overrides,
});

describe("mobile ciStatus", () => {
  it("matches CI and deploy background tasks only", () => {
    expect(
      isThreadWaitingOnCi([{ description: "Wait until my CI gate run completes", awaited: true }]),
    ).toBe(true);
    expect(isThreadWaitingOnCi([{ description: "Wait until the change reaches production" }])).toBe(
      true,
    );
    expect(isThreadWaitingOnCi([{ description: "Run local PHPUnit suite" }])).toBe(false);
    expect(isThreadWaitingOnCi(undefined)).toBe(false);
  });

  it("hides green projects and sorts failed before running", () => {
    const map = new Map<string, ScopedProjectCiStatus>();
    const green = makeStatus({ projectId: ProjectId.make("p-green"), state: "green" });
    const running = makeStatus({ projectId: ProjectId.make("p-run"), state: "running" });
    const failed = makeStatus({ projectId: ProjectId.make("p-fail"), state: "failed" });

    map.set(ciProjectKey(envId, green.projectId), { environmentId: envId, status: green });
    map.set(ciProjectKey(envId, running.projectId), { environmentId: envId, status: running });
    map.set(ciProjectKey(envId, failed.projectId), { environmentId: envId, status: failed });

    expect(selectVisibleCiProjects(map).map((item) => item.status.projectId)).toEqual([
      "p-fail",
      "p-run",
    ]);
  });
});

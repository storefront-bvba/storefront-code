import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";
import { describe, expect, it } from "vite-plus/test";

import {
  ciProjectKey,
  isThreadWaitingOnCi,
  resolveGroupCiStatus,
  selectVisibleCiProjects,
  type ScopedProjectCiStatus,
} from "./ciStatus";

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

describe("isThreadWaitingOnCi", () => {
  it("matches CI, gate, deploy, and production background tasks", () => {
    expect(
      isThreadWaitingOnCi([{ description: "Wait until my CI gate run completes", awaited: true }]),
    ).toBe(true);
    expect(
      isThreadWaitingOnCi([
        { description: "Wait until the change reaches production", awaited: true },
      ]),
    ).toBe(true);
    expect(
      isThreadWaitingOnCi([
        { description: "Wait until my commit is in production's manifest", awaited: true },
      ]),
    ).toBe(true);
  });

  it("ignores unrelated background tasks", () => {
    expect(
      isThreadWaitingOnCi([
        { description: "Run the full PHPUnit suite in the copy", awaited: true },
        { description: "Lighthouse budgets of the configurator pages", awaited: true },
      ]),
    ).toBe(false);
    expect(isThreadWaitingOnCi([])).toBe(false);
    expect(isThreadWaitingOnCi(undefined)).toBe(false);
  });
});

describe("selectVisibleCiProjects", () => {
  it("omits green projects and orders failed before running", () => {
    const map = new Map<string, ScopedProjectCiStatus>();
    const green = makeStatus({ projectId: ProjectId.make("p-green"), state: "green" });
    const running = makeStatus({ projectId: ProjectId.make("p-run"), state: "running" });
    const failed = makeStatus({ projectId: ProjectId.make("p-fail"), state: "failed" });

    map.set(ciProjectKey(envId, green.projectId), { environmentId: envId, status: green });
    map.set(ciProjectKey(envId, running.projectId), { environmentId: envId, status: running });
    map.set(ciProjectKey(envId, failed.projectId), { environmentId: envId, status: failed });

    const visible = selectVisibleCiProjects(map);
    expect(visible.map((item) => item.status.projectId)).toEqual(["p-fail", "p-run"]);
  });
});

describe("resolveGroupCiStatus", () => {
  it("prefers failed over running and ignores green", () => {
    const map = new Map<string, ScopedProjectCiStatus>();
    const p1 = ProjectId.make("p-1");
    const p2 = ProjectId.make("p-2");
    map.set(ciProjectKey(envId, p1), {
      environmentId: envId,
      status: makeStatus({ projectId: p1, state: "running" }),
    });
    map.set(ciProjectKey(envId, p2), {
      environmentId: envId,
      status: makeStatus({ projectId: p2, state: "failed" }),
    });

    const chosen = resolveGroupCiStatus(map, [
      { environmentId: envId, projectId: p1 },
      { environmentId: envId, projectId: p2 },
    ]);
    expect(chosen?.status.state).toBe("failed");
    expect(chosen?.status.projectId).toBe(p2);
  });
});

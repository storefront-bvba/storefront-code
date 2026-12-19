import { describe, expect, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";

import {
  type GhWorkflowRun,
  parseGithubRemoteSlug,
  summarizeWorkflowRuns,
} from "./HostCiStatus.ts";

const makeRun = (overrides: Partial<GhWorkflowRun> = {}): GhWorkflowRun => ({
  databaseId: 100,
  workflowName: "OSU CI Gate & Deploy",
  displayTitle: "Fix checkout rounding",
  status: "completed",
  conclusion: "success",
  headSha: "abcdef1234567890",
  createdAt: "2026-12-14T13:00:00Z",
  updatedAt: "2026-12-14T13:10:00Z",
  url: "https://github.com/storefront-bvba/osu/actions/runs/100",
  ...overrides,
});

describe("parseGithubRemoteSlug", () => {
  it("parses SSH, ssh://, and HTTPS GitHub remotes", () => {
    expect(parseGithubRemoteSlug("git@github.com:storefront-bvba/osu.git")).toBe(
      "storefront-bvba/osu",
    );
    expect(parseGithubRemoteSlug("ssh://git@github.com/storefront-bvba/osu.git")).toBe(
      "storefront-bvba/osu",
    );
    expect(parseGithubRemoteSlug("https://github.com/storefront-bvba/osu.git")).toBe(
      "storefront-bvba/osu",
    );
    expect(parseGithubRemoteSlug("https://github.com/storefront-bvba/osu")).toBe(
      "storefront-bvba/osu",
    );
  });

  it("rejects non-GitHub remotes", () => {
    expect(parseGithubRemoteSlug("git@gitlab.com:group/repo.git")).toBeNull();
    expect(parseGithubRemoteSlug("https://gitlab.com/group/repo")).toBeNull();
    expect(parseGithubRemoteSlug("not-a-url")).toBeNull();
  });
});

describe("summarizeWorkflowRuns", () => {
  const projectId = ProjectId.make("proj-osu");

  it("skips cancelled runs and reports active runs with queued count", () => {
    const status = summarizeWorkflowRuns({
      projectId,
      repo: "storefront-bvba/osu",
      branch: "master",
      runs: [
        makeRun({ databaseId: 103, status: "queued", conclusion: null }),
        makeRun({ databaseId: 102, status: "completed", conclusion: "cancelled" }),
        makeRun({ databaseId: 101, status: "in_progress", conclusion: null }),
        makeRun({ databaseId: 100, status: "completed", conclusion: "failure" }),
      ],
    });

    expect(status).toMatchObject({
      projectId,
      repo: "storefront-bvba/osu",
      branch: "master",
      state: "running",
      runId: 103,
      queuedCount: 1,
    });
  });

  it("reports failed when newest non-cancelled run failed", () => {
    const status = summarizeWorkflowRuns({
      projectId,
      repo: "storefront-bvba/osu",
      branch: "master",
      runs: [
        makeRun({ databaseId: 102, status: "completed", conclusion: "cancelled" }),
        makeRun({ databaseId: 101, status: "completed", conclusion: "failure" }),
        makeRun({ databaseId: 100, status: "completed", conclusion: "success" }),
      ],
    });

    expect(status).toMatchObject({
      state: "failed",
      runId: 101,
      conclusion: "failure",
      queuedCount: 0,
    });
  });

  it("reports green when newest non-cancelled run succeeded", () => {
    const status = summarizeWorkflowRuns({
      projectId,
      repo: "storefront-bvba/osu",
      branch: "master",
      runs: [makeRun({ databaseId: 105, status: "completed", conclusion: "success" })],
    });

    expect(status).toMatchObject({
      state: "green",
      runId: 105,
      queuedCount: 0,
    });
  });

  it("returns null when there are no non-cancelled runs", () => {
    expect(
      summarizeWorkflowRuns({
        projectId,
        repo: "storefront-bvba/osu",
        branch: "master",
        runs: [makeRun({ conclusion: "cancelled" })],
      }),
    ).toBeNull();
  });
});

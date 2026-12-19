/* oxlint-disable t3code/no-mock-soup-in-tests -- pre-existing fork test */
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import { SharedTooltipProvider } from "../ui/shared-tooltip";
import { SidebarProvider } from "../ui/sidebar";
import { TooltipProvider } from "../ui/tooltip";
import { ProjectFolderCiDot, SidebarCiStatusStrip, ThreadRowCiDot } from "./CiStatusBadge";
import { clearCiStatusesForTesting, setEnvironmentCiStatuses } from "./ciStatus";

vi.mock("./ciHost", () => ({
  readCiStatus: () => {
    throw new Error("readCiStatus should not be invoked when no environments are connected");
  },
}));

const envId = EnvironmentId.make("env-1");
const osuId = ProjectId.make("proj-osu");
const otherId = ProjectId.make("proj-other");

const makeStatus = (
  overrides: Partial<StorefrontProjectCiStatus> = {},
): StorefrontProjectCiStatus => ({
  projectId: osuId,
  repo: "storefront-bvba/osu",
  branch: "master",
  state: "running",
  runId: 49299681844,
  workflowName: "OSU CI Gate & Deploy",
  displayTitle: "Fix style.css build",
  headSha: "00edf8f03fbc0e8e",
  status: "in_progress",
  conclusion: null,
  queuedCount: 1,
  startedAt: "2026-12-14T13:50:00Z",
  updatedAt: "2026-12-14T13:55:00Z",
  url: "https://github.com/storefront-bvba/osu/actions/runs/49299681844",
  ...overrides,
});

function scopedCiCleanup() {
  return {
    [Symbol.dispose]: () => {
      clearCiStatusesForTesting();
    },
  };
}

describe("Storefront CI status badges", () => {
  it("stays quiet when all projects are green", async () => {
    using _cleanup = scopedCiCleanup();
    setEnvironmentCiStatuses(envId, [makeStatus({ state: "green", conclusion: "success" })]);

    await using screen = await render(
      <SidebarProvider>
        <TooltipProvider>
          <SharedTooltipProvider>
            <SidebarCiStatusStrip />
            <ProjectFolderCiDot refs={[{ environmentId: envId, projectId: osuId }]} />
            <ThreadRowCiDot
              environmentId={envId}
              projectId={osuId}
              pendingBackgroundTasks={[{ description: "Wait for CI gate", awaited: true }]}
            />
          </SharedTooltipProvider>
        </TooltipProvider>
      </SidebarProvider>,
    );

    expect(screen.container.querySelector("[data-testid='storefront-ci-strip']")).toBeNull();
    expect(screen.container.querySelector("[data-testid^='project-ci-dot']")).toBeNull();
    expect(screen.container.querySelector("[data-testid^='thread-ci-dot']")).toBeNull();
  });

  it("renders failed and running badges in the strip, folder header, and waiting thread row", async () => {
    using _cleanup = scopedCiCleanup();
    setEnvironmentCiStatuses(envId, [
      makeStatus({
        projectId: osuId,
        state: "failed",
        status: "completed",
        conclusion: "failure",
        queuedCount: 0,
      }),
      makeStatus({
        projectId: otherId,
        repo: "storefront-bvba/slaapwel",
        state: "running",
        status: "in_progress",
        conclusion: null,
        queuedCount: 2,
      }),
    ]);

    await using _screen = await render(
      <SidebarProvider>
        <TooltipProvider>
          <SharedTooltipProvider>
            <div className="dark w-72 space-y-3 rounded-lg border border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
              <div className="space-y-1.5 border-b border-sidebar-border pb-2.5">
                <div className="flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium">
                  <span className="flex-1 truncate">osu</span>
                  <ProjectFolderCiDot refs={[{ environmentId: envId, projectId: osuId }]} />
                </div>
                <div className="flex h-10 items-center gap-2 rounded-md bg-sidebar-row-hover px-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    yourChoice-catalogus geweigerd sinds 12/12
                  </span>
                  <ThreadRowCiDot
                    environmentId={envId}
                    projectId={osuId}
                    pendingBackgroundTasks={[
                      {
                        description: "Wait until my CI gate run completes",
                        awaited: true,
                      },
                    ]}
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">Waiting</span>
                </div>
                <div className="flex h-10 items-center gap-2 rounded-md px-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">Outlet, opruiming en promoties</span>
                  <ThreadRowCiDot
                    environmentId={envId}
                    projectId={osuId}
                    pendingBackgroundTasks={[
                      {
                        description: "Run local PHPUnit suite",
                        awaited: true,
                      },
                    ]}
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">Waiting</span>
                </div>
              </div>
              <SidebarCiStatusStrip />
            </div>
          </SharedTooltipProvider>
        </TooltipProvider>
      </SidebarProvider>,
    );

    await expect.element(page.getByTestId("storefront-ci-strip-failed")).toBeVisible();
    await expect.element(page.getByTestId("storefront-ci-strip-running")).toBeVisible();
    await expect.element(page.getByTestId("project-ci-dot-failed")).toBeVisible();
    await expect.element(page.getByTestId("thread-ci-dot-failed")).toBeVisible();
    expect(document.querySelectorAll("[data-testid^='thread-ci-dot']").length).toBe(1);
  });
});

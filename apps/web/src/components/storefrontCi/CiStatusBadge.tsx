// Storefront Code (fork): quiet-when-green CI status badges for the sidebar footer, project
// folders, and thread rows waiting on CI/deploy. Shows only running (blue) and failed (red) dots.
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { StorefrontProjectCiStatus } from "@t3tools/contracts/storefrontCi";
import { T, useGT, Var } from "gt-react";

import { cn } from "../../lib/utils";
import { useSidebarVisibility } from "../ui/sidebar";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  isThreadWaitingOnCi,
  type PendingBackgroundTaskLike,
  usePollStorefrontCi,
  useProjectCiStatus,
  useProjectGroupCiStatus,
  useVisibleCiProjects,
} from "./ciStatus";

function shortProjectName(repo: string): string {
  const parts = repo.split("/");
  return parts[1] ?? repo;
}

function CiTooltipBody({ status }: { readonly status: StorefrontProjectCiStatus }) {
  const shortSha = status.headSha.slice(0, 8);
  const isFailed = status.state === "failed";
  return (
    <div className="flex max-w-64 flex-col gap-1 text-left text-xs">
      <div className="flex items-center gap-1.5 font-medium text-foreground">
        <span
          aria-hidden
          className={cn("size-2 shrink-0 rounded-full", isFailed ? "bg-error" : "bg-info")}
        />
        <span className="truncate">{status.workflowName}</span>
      </div>
      <div className="line-clamp-2 text-muted-foreground">{status.displayTitle}</div>
      <div className="flex items-center gap-1.5 text-2xs tabular-nums text-muted-foreground">
        <span>{status.repo}</span>
        <span>·</span>
        <span>{status.branch}</span>
        <span>·</span>
        <span>{shortSha}</span>
        {status.queuedCount > 0 ? (
          <>
            <span>·</span>
            <span>
              <T>
                +<Var>{status.queuedCount}</Var> queued
              </T>
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** In the sidebar footer above the utility icons: visible only while a project's CI runs or fails. */
export function SidebarCiStatusStrip() {
  const visible = useSidebarVisibility();
  usePollStorefrontCi(visible);
  const projects = useVisibleCiProjects();
  const gt = useGT();

  if (projects.length === 0) return null;

  return (
    <div data-testid="storefront-ci-strip" className="flex flex-col gap-0.5">
      {projects.map(({ environmentId, status }) => {
        const isFailed = status.state === "failed";
        const name = shortProjectName(status.repo);
        const ariaLabel = isFailed
          ? gt`${{ project: name }}: CI failed on ${{ branch: status.branch }}`
          : gt`${{ project: name }}: CI running on ${{ branch: status.branch }}`;
        return (
          <Tooltip key={`${environmentId}:${status.projectId}`}>
            <TooltipTrigger
              render={
                <a
                  href={status.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={ariaLabel}
                  data-testid={`storefront-ci-strip-${status.state}`}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs leading-none outline-hidden hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
              }
            >
              <span
                aria-hidden
                className={cn("size-2 shrink-0 rounded-full", isFailed ? "bg-error" : "bg-info")}
              />
              <span className="min-w-0 truncate font-medium text-foreground">{name}</span>
              <span
                className={cn(
                  "shrink-0",
                  isFailed ? "text-error-foreground" : "text-info-foreground",
                )}
              >
                {isFailed ? <T>CI failed</T> : <T>CI running</T>}
              </span>
              {status.queuedCount > 0 ? (
                <span className="ms-auto shrink-0 tabular-nums text-muted-foreground">
                  +{status.queuedCount}
                </span>
              ) : (
                <span className="ms-auto shrink-0 font-mono text-2xs text-muted-foreground">
                  {status.headSha.slice(0, 7)}
                </span>
              )}
            </TooltipTrigger>
            <TooltipPopup side="top">
              <CiTooltipBody status={status} />
            </TooltipPopup>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Compact dot on a project folder header when its default-branch CI is running or failed. */
export function ProjectFolderCiDot(props: { readonly refs: ReadonlyArray<ScopedProjectRef> }) {
  const gt = useGT();
  const entry = useProjectGroupCiStatus(props.refs);
  if (entry === null) return null;

  const { status } = entry;
  const isFailed = status.state === "failed";
  const name = shortProjectName(status.repo);
  const ariaLabel = isFailed
    ? gt`${{ project: name }}: CI failed`
    : gt`${{ project: name }}: CI running`;

  return (
    <SharedTooltipTrigger
      side="right"
      render={
        <a
          href={status.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={ariaLabel}
          data-testid={`project-ci-dot-${status.state}`}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
      }
      label={<CiTooltipBody status={status} />}
    >
      <span aria-hidden className={cn("size-2 rounded-full", isFailed ? "bg-error" : "bg-info")} />
    </SharedTooltipTrigger>
  );
}

/** Compact dot top-right on a thread tile when that thread is waiting on CI/deploy. */
export function ThreadRowCiDot(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly pendingBackgroundTasks: ReadonlyArray<PendingBackgroundTaskLike> | undefined;
}) {
  const gt = useGT();
  const entry = useProjectCiStatus(props.environmentId, props.projectId);
  if (entry === null || !isThreadWaitingOnCi(props.pendingBackgroundTasks)) return null;

  const { status } = entry;
  const isFailed = status.state === "failed";
  const name = shortProjectName(status.repo);
  const ariaLabel = isFailed
    ? gt`${{ project: name }}: CI failed`
    : gt`${{ project: name }}: CI running`;

  return (
    <SharedTooltipTrigger
      side="right"
      render={
        <a
          href={status.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={ariaLabel}
          data-testid={`thread-ci-dot-${status.state}`}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
      }
      label={<CiTooltipBody status={status} />}
    >
      <span aria-hidden className={cn("size-2 rounded-full", isFailed ? "bg-error" : "bg-info")} />
    </SharedTooltipTrigger>
  );
}

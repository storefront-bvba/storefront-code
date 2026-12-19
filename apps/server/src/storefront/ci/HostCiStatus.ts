// Storefront Code (fork): per-project default-branch GitHub Actions CI status. Only projects with
// a `.github/workflows/*.yml|yaml` file and a GitHub `origin` remote are queried, cached briefly
// in memory so multiple clients share one `gh run list` pass.
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationProjectShell } from "@t3tools/contracts/orchestrationProject";
import type {
  StorefrontCiStatusResponse,
  StorefrontProjectCiStatus,
} from "@t3tools/contracts/storefrontCi";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ProjectService from "../../project/ProjectService.ts";

const CACHE_TTL_MS = 45_000;
const COMMAND_TIMEOUT = "15 seconds";
const MAX_CONCURRENT_REPOS = 4;

const ACTIVE_STATUSES = new Set(["in_progress", "queued", "pending", "waiting", "requested"]);

const FAILURE_CONCLUSIONS = new Set(["failure", "timed_out", "action_required", "startup_failure"]);

const GhRunSchema = Schema.Struct({
  databaseId: Schema.Number,
  workflowName: Schema.String,
  displayTitle: Schema.String,
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  headSha: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  url: Schema.String,
});
export type GhWorkflowRun = typeof GhRunSchema.Type;
const decodeGhRuns = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(GhRunSchema)));

/** Extracts `owner/repo` from a GitHub HTTPS or SSH remote URL. */
export function parseGithubRemoteSlug(remoteUrl: string): string | null {
  const trimmed = remoteUrl.trim().replace(/\.git$/i, "");
  const sshMatch = /^git@github\.com:([^/\s]+\/[^/\s]+)$/i.exec(trimmed);
  if (sshMatch?.[1]) return sshMatch[1];
  const sshSchemeMatch = /^ssh:\/\/git@github\.com\/([^/\s]+\/[^/\s]+)$/i.exec(trimmed);
  if (sshSchemeMatch?.[1]) return sshSchemeMatch[1];
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() !== "github.com") return null;
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, "").split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    return `${parts[0]}/${parts[1]}`;
  } catch {
    return null;
  }
}

/** Summarizes the default-branch workflow runs for one project into running / failed / green. */
export function summarizeWorkflowRuns(input: {
  readonly projectId: ProjectId;
  readonly repo: string;
  readonly branch: string;
  readonly runs: ReadonlyArray<GhWorkflowRun>;
}): StorefrontProjectCiStatus | null {
  const relevant = input.runs.filter((run) => run.conclusion !== "cancelled");
  const latest = relevant[0];
  if (!latest) return null;

  const activeOthers = relevant.slice(1).filter((run) => ACTIVE_STATUSES.has(run.status)).length;
  const latestIsActive = ACTIVE_STATUSES.has(latest.status);
  const state = latestIsActive
    ? "running"
    : latest.status === "completed" &&
        latest.conclusion !== null &&
        FAILURE_CONCLUSIONS.has(latest.conclusion)
      ? "failed"
      : latest.status === "completed" && latest.conclusion === "success"
        ? "green"
        : null;
  if (state === null) return null;

  return {
    projectId: input.projectId,
    repo: input.repo,
    branch: input.branch,
    state,
    runId: latest.databaseId,
    workflowName: latest.workflowName,
    displayTitle: latest.displayTitle,
    headSha: latest.headSha,
    status: latest.status,
    conclusion: latest.conclusion,
    queuedCount: activeOthers,
    startedAt: latest.createdAt,
    updatedAt: latest.updatedAt,
    url: latest.url,
  };
}

export class HostCiStatus extends Context.Service<
  HostCiStatus,
  {
    readonly status: Effect.Effect<StorefrontCiStatusResponse>;
  }
>()("t3/storefront/ci/HostCiStatus") {}

interface CachedCiStatus {
  readonly expiresAt: number;
  readonly response: StorefrontCiStatusResponse;
}

const make = Effect.gen(function* () {
  const projects = yield* ProjectService.ProjectService;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const clock = yield* Clock.Clock;
  const cacheRef = yield* Ref.make<CachedCiStatus | null>(null);
  const refreshLock = yield* Semaphore.make(1);

  const runCommandStdout = Effect.fn("HostCiStatus.runCommandStdout")(function* (
    command: string,
    args: ReadonlyArray<string>,
    cwd?: string,
  ) {
    return yield* spawner
      .string(
        ChildProcess.make(command, args, {
          cwd,
          stdin: "ignore",
          stderr: "ignore",
        }),
      )
      .pipe(
        Effect.timeoutOption(COMMAND_TIMEOUT),
        Effect.map((opt) => (opt._tag === "Some" ? opt.value : null)),
        Effect.orElseSucceed(() => null),
      );
  });

  const hasGithubWorkflows = Effect.fn("HostCiStatus.hasGithubWorkflows")(function* (
    workspaceRoot: string,
  ) {
    const workflowsDir = path.join(workspaceRoot, ".github", "workflows");
    const entries = yield* fs
      .readDirectory(workflowsDir)
      .pipe(Effect.orElseSucceed(() => [] as ReadonlyArray<string>));
    return entries.some((name) => name.endsWith(".yml") || name.endsWith(".yaml"));
  });

  const resolveProjectTarget = Effect.fn("HostCiStatus.resolveProjectTarget")(function* (
    project: Pick<OrchestrationProjectShell, "id" | "workspaceRoot" | "repositoryIdentity">,
  ) {
    const hasWorkflows = yield* hasGithubWorkflows(project.workspaceRoot);
    if (!hasWorkflows) return null;

    // Prefer `origin` so forks watch their own repo rather than a third-party `upstream`.
    const originUrl = yield* runCommandStdout("git", [
      "-C",
      project.workspaceRoot,
      "remote",
      "get-url",
      "origin",
    ]);
    const originSlug = originUrl ? parseGithubRemoteSlug(originUrl) : null;
    const fallbackSlug =
      project.repositoryIdentity?.provider === "github" &&
      project.repositoryIdentity.owner &&
      project.repositoryIdentity.name
        ? `${project.repositoryIdentity.owner}/${project.repositoryIdentity.name}`
        : null;
    const repo = originSlug ?? fallbackSlug;
    if (!repo) return null;

    const originHead = yield* runCommandStdout("git", [
      "-C",
      project.workspaceRoot,
      "symbolic-ref",
      "--short",
      "refs/remotes/origin/HEAD",
    ]);
    const branchFromOrigin = originHead?.trim().replace(/^origin\//, "");
    const branch =
      branchFromOrigin && branchFromOrigin.length > 0
        ? branchFromOrigin
        : (yield* runCommandStdout("git", [
            "-C",
            project.workspaceRoot,
            "rev-parse",
            "--abbrev-ref",
            "HEAD",
          ]))?.trim() || "master";

    return { projectId: project.id, repo, branch };
  });

  const fetchProjectStatus = Effect.fn("HostCiStatus.fetchProjectStatus")(function* (target: {
    readonly projectId: ProjectId;
    readonly repo: string;
    readonly branch: string;
  }) {
    const stdout = yield* runCommandStdout("gh", [
      "run",
      "list",
      "--repo",
      target.repo,
      "--branch",
      target.branch,
      "--limit",
      "10",
      "--json",
      "databaseId,workflowName,displayTitle,status,conclusion,headSha,createdAt,updatedAt,url",
    ]);
    if (!stdout) return null;
    const parsedRuns = yield* decodeGhRuns(stdout).pipe(Effect.orElseSucceed(() => null));
    if (!parsedRuns) return null;
    return summarizeWorkflowRuns({
      projectId: target.projectId,
      repo: target.repo,
      branch: target.branch,
      runs: parsedRuns,
    });
  });

  const refresh = Effect.fn("HostCiStatus.refresh")(function* () {
    const now = yield* clock.currentTimeMillis;
    const cached = yield* Ref.get(cacheRef);
    if (cached !== null && cached.expiresAt > now) {
      return cached.response;
    }

    const shells = yield* projects.listShells().pipe(Effect.orElseSucceed(() => []));
    const activeShells = shells.filter((project) => project.archivedAt == null);

    const targets = yield* Effect.forEach(activeShells, resolveProjectTarget, {
      concurrency: MAX_CONCURRENT_REPOS,
    });
    const validTargets = targets.filter((t): t is NonNullable<typeof t> => t !== null);

    const statuses = yield* Effect.forEach(validTargets, fetchProjectStatus, {
      concurrency: MAX_CONCURRENT_REPOS,
    });
    const projectStatuses = statuses.filter((s): s is StorefrontProjectCiStatus => s !== null);

    const checkedNow = yield* clock.currentTimeMillis;
    const response: StorefrontCiStatusResponse = {
      checkedAt: DateTime.formatIso(DateTime.makeUnsafe(checkedNow)),
      projects: projectStatuses,
    };
    yield* Ref.set(cacheRef, { expiresAt: checkedNow + CACHE_TTL_MS, response });
    return response;
  });

  const status = refreshLock.withPermits(1)(refresh());

  return HostCiStatus.of({ status });
});

export const layer = Layer.effect(HostCiStatus, make);

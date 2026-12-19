// Storefront Code (fork): quiet-when-green CI status strip and per-thread dot for mobile.
// Invisible while every project is green; shows blue (running/deploying) and red (failed) indicators.
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { T, useGT } from "gt-react-native";
import { Linking, Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { usePollMobileStorefrontCi, useProjectCiStatus, useVisibleCiProjects } from "./ciStatus";
import { isThreadWaitingOnCi, type PendingBackgroundTaskLike } from "./ciStatusLogic";

function shortProjectName(repo: string): string {
  const parts = repo.split("/");
  return parts[1] ?? repo;
}

/** Compact strip at the top of the thread list; hidden when all projects are green. */
export function MobileCiStatusStrip() {
  usePollMobileStorefrontCi();
  const projects = useVisibleCiProjects();
  const gt = useGT();

  if (projects.length === 0) return null;

  return (
    <View className="gap-1.5 px-4 pb-2 pt-1">
      {projects.map(({ environmentId, status }) => {
        const isFailed = status.state === "failed";
        const name = shortProjectName(status.repo);
        const label = isFailed
          ? gt`${{ project: name }}: CI failed on ${{ branch: status.branch }}`
          : gt`${{ project: name }}: CI running on ${{ branch: status.branch }}`;
        return (
          <Pressable
            key={`${environmentId}:${status.projectId}`}
            accessibilityRole="link"
            accessibilityLabel={label}
            onPress={() => {
              void Linking.openURL(status.url);
            }}
            className={cn(
              "flex-row items-center gap-2 rounded-xl border px-3 py-2 active:opacity-70",
              isFailed
                ? "border-danger-border bg-danger"
                : "border-adaptive-sky-500-a25-400-a25 bg-adaptive-sky-500-a10-400-a10",
            )}
          >
            <View
              className={cn(
                "size-2 shrink-0 rounded-full",
                isFailed ? "bg-danger-foreground" : "bg-adaptive-sky-600-400",
              )}
            />
            <Text className="shrink-0 text-xs font-semibold text-foreground" numberOfLines={1}>
              {name}
            </Text>
            <Text
              className={cn(
                "min-w-0 flex-1 text-xs font-medium",
                isFailed ? "text-danger-foreground" : "text-adaptive-sky-600-400",
              )}
              numberOfLines={1}
            >
              {isFailed ? <T>CI failed</T> : <T>CI running</T>}
            </Text>
            <Text className="shrink-0 text-xs text-foreground-muted tabular-nums" numberOfLines={1}>
              {status.queuedCount > 0 ? `+${status.queuedCount}` : status.headSha.slice(0, 7)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Whether a thread row should show the CI/deploy waiting dot in its top-right corner. */
export function useHasMobileThreadCiDot(
  environmentId: EnvironmentId,
  projectId: ProjectId,
  pendingBackgroundTasks: ReadonlyArray<PendingBackgroundTaskLike> | undefined,
): boolean {
  const entry = useProjectCiStatus(environmentId, projectId);
  return entry !== null && isThreadWaitingOnCi(pendingBackgroundTasks);
}

/** Small 8pt dot in a thread row's top-right corner when that thread is waiting on CI/deploy. */
export function MobileThreadCiDot(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly pendingBackgroundTasks: ReadonlyArray<PendingBackgroundTaskLike> | undefined;
}) {
  const gt = useGT();
  const entry = useProjectCiStatus(props.environmentId, props.projectId);
  if (entry === null || !isThreadWaitingOnCi(props.pendingBackgroundTasks)) return null;

  const isFailed = entry.status.state === "failed";
  const name = shortProjectName(entry.status.repo);
  const label = isFailed
    ? gt`${{ project: name }}: CI failed`
    : gt`${{ project: name }}: CI running`;

  return (
    <View
      accessible
      accessibilityLabel={label}
      className={cn(
        "size-2 shrink-0 rounded-full",
        isFailed ? "bg-danger-foreground" : "bg-adaptive-sky-600-400",
      )}
    />
  );
}

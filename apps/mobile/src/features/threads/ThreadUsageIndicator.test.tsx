/* oxlint-disable t3code/no-mock-soup-in-tests -- pre-existing fork test */
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { UsageLimitsReport } from "@t3tools/contracts/providerUsageLimits";
import type { ServerConfig, ServerProvider } from "@t3tools/contracts/server";
import type { UsageLimitDisplay } from "@t3tools/shared/usageLimitsDisplay";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  display: "remaining" as UsageLimitDisplay,
  indicatorEnabled: undefined as boolean | undefined,
  press: null as (() => void) | null,
}));

vi.mock("react-native", () => ({
  Pressable: ({
    children,
    accessibilityLabel,
    onPress,
  }: {
    children: ReactNode;
    accessibilityLabel: string;
    onPress: () => void;
  }) => {
    state.press = onPress;
    return (
      <button type="button" aria-label={accessibilityLabel}>
        {children}
      </button>
    );
  },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => {
  const transition = { duration: () => transition, reduceMotion: () => transition };
  return {
    default: { View: ({ children }: { children: ReactNode }) => <div>{children}</div> },
    FadeIn: transition,
    FadeOut: transition,
    ReduceMotion: { System: "system" },
  };
});
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("../../components/ui/GlassSurface", () => ({
  GlassSurface: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../lib/clock", () => ({
  useNowMinuteMs: () => Date.parse("2026-09-03T12:00:00.000Z"),
}));
vi.mock("../../state/preferences", () => ({
  mobilePreferencesAtom: {},
  usageLimitsShowUsedAtom: "usageLimitsShowUsedAtom",
}));
vi.mock("@effect/atom-react", () => ({
  useAtomValue: (atom: unknown) =>
    atom === "usageLimitsShowUsedAtom"
      ? state.display === "used"
      : AsyncResult.success({
          usageLimitsShowUsed: state.display === "used",
          threadUsageIndicatorEnabled: state.indicatorEnabled,
        }),
}));

import { ThreadUsageIndicator } from "./ThreadUsageIndicator";

const instanceId = ProviderInstanceId.make("claude");
const checkedAt = "2026-09-03T11:00:00.000Z";

function claude(windows: NonNullable<ServerProvider["usageLimits"]>["windows"]): ServerProvider {
  return {
    instanceId,
    driver: ProviderDriverKind.make("claudeAgent"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated", email: "me@example.com" },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: { checkedAt, windows },
  };
}

const limits = [
  { id: "five_hour", kind: "session", label: "Session", usedPercent: 40 },
  { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: 71 },
  {
    id: "seven_day_fable",
    kind: "weekly",
    label: "Weekly · Fable",
    usedPercent: 95,
    modelIds: ["claude-fable"],
  },
] as const;

function renderIndicator(provider: ServerProvider, onOpen = vi.fn()) {
  state.press = null;
  const markup = renderToStaticMarkup(
    <ThreadUsageIndicator
      serverConfig={{ providers: [provider], usageLimitSources: [] } as unknown as ServerConfig}
      modelSelection={{ instanceId, model: "claude-opus" }}
      top={100}
      onOpen={onOpen}
    />,
  );
  const text = markup.replace(/<[^>]+>/g, "");
  const label = markup.match(/aria-label="([^"]*)"/)?.[1] ?? null;
  return { text, label };
}

describe("ThreadUsageIndicator", () => {
  it("shows the thread's tightest limit and opens the full panel", () => {
    const onOpen = vi.fn<(report: UsageLimitsReport | null) => void>();
    const screen = renderIndicator(claude([...limits]), onOpen);

    // The Fable-only weekly limit does not hold back an Opus thread.
    expect(screen.text).toBe("Weekly29% left");
    expect(screen.label).toBe("Usage limits: Session 60% left, Weekly 29% left");
    state.press?.();
    expect(onOpen.mock.calls[0]![0]?.accounts.map((account) => account.instanceId)).toEqual([
      instanceId,
    ]);
  });

  it("says to the minute when the tightest limit resets and what is left then", () => {
    const resetting = [
      { ...limits[0] },
      { ...limits[1], resetsAt: "2026-09-03T12:21:00.000Z" },
    ] as const;
    // A reset later today reads as its local clock time, not a countdown.
    const clock = new Intl.DateTimeFormat("en", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(Date.parse("2026-09-03T12:21:00.000Z"));
    const soon = renderIndicator(claude([...resetting]));
    expect(soon.text).toBe(`Weekly29% left100% at ${clock}`);
    expect(soon.label).toContain(`, 100% at ${clock}`);

    state.display = "used";
    const later = [{ ...limits[1], resetsAt: "2026-09-07T16:00:00.000Z" }] as const;
    expect(renderIndicator(claude([...later])).text).toMatch(/^Weekly71% used0% \D+ \d{2}:00$/);
    state.display = "remaining";
  });

  it("reads as used when limits are shown as used", () => {
    using _display = {
      [Symbol.dispose]: () => {
        state.display = "remaining";
      },
    };
    state.display = "used";
    expect(renderIndicator(claude([...limits])).text).toBe("Weekly71% used");
  });

  it("stays hidden when turned off or when the account reports no limits", () => {
    using _enabled = {
      [Symbol.dispose]: () => {
        state.indicatorEnabled = undefined;
      },
    };
    state.indicatorEnabled = false;
    expect(renderIndicator(claude([...limits])).text).toBe("");

    state.indicatorEnabled = undefined;
    expect(renderIndicator(claude([])).text).toBe("");
  });
});

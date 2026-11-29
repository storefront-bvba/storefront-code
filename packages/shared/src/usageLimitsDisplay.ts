import {
  EnvironmentId,
  type ProviderInstanceId,
  type ServerProvider,
  type ServerProviderUsageLimits,
  type ServerProviderUsageWindow,
  type UsageLimitSourceSnapshots,
} from "@t3tools/contracts";
import type { UsageLimitDisplay } from "@t3tools/contracts/settings";
import { mFallback, msg } from "gt-i18n";
import type { MFunctionType } from "gt-i18n/types";

import {
  collectLimitAccounts,
  collectLimitPools,
  collectProviderUsageLimits,
  displayLimitWindows,
  hubRoutes,
  instanceHubs,
  type LimitPoolMember,
  type LimitPoolWindow,
  remainingPercent,
} from "./usageLimits.ts";
import { limitsNotice } from "./usageLimitsCopy.ts";

export { resetTimeText } from "./usageLimitsCopy.ts";

export type { UsageLimitDisplay };

const clampPercent = (value: number) => Math.max(0, Math.min(100, value));

/**
 * A percentage of quota or time left as the display reads it: unchanged for "remaining", the
 * share used or elapsed for "used". Bars, numbers and pace marks all flip through this.
 */
export function shownPercent(remaining: number, display: UsageLimitDisplay): number {
  return display === "used" ? 100 - remaining : remaining;
}

/** "40% left" or "60% used". */
export function limitPercentText(
  remaining: number,
  display: UsageLimitDisplay,
  resolve: MFunctionType = mFallback,
): string {
  return display === "used"
    ? resolve(msg("{used}% used", { used: 100 - remaining }))
    : resolve(msg("{remaining}% left", { remaining }));
}

/** How much of the window's time is left, or has passed when limits read as used. */
export function limitWindowTimeText(
  timeLeft: number,
  display: UsageLimitDisplay,
  resolve: MFunctionType = mFallback,
): string {
  return display === "used"
    ? resolve(msg("{elapsed}% of the window passed", { elapsed: 100 - timeLeft }))
    : resolve(msg("{timeLeft}% of the window left", { timeLeft }));
}

/** Where even spending would stand by now. */
export function limitEvenPaceText(
  timeLeft: number,
  display: UsageLimitDisplay,
  resolve: MFunctionType = mFallback,
): string {
  return display === "used"
    ? resolve(msg("{elapsed}% used by now", { elapsed: 100 - timeLeft }))
    : resolve(msg("{timeLeft}% left by now", { timeLeft }));
}

/** A limit's quota and time, as one line. */
export function limitPercentWithTimeText(
  remaining: number,
  timeLeft: number | null,
  display: UsageLimitDisplay,
  resolve: MFunctionType = mFallback,
): string {
  if (timeLeft === null) return limitPercentText(remaining, display, resolve);
  return display === "used"
    ? resolve(
        msg("{used}% used · {elapsed}% of the window passed", {
          used: 100 - remaining,
          elapsed: 100 - timeLeft,
        }),
      )
    : resolve(msg("{remaining}% left · {timeLeft}% of the window left", { remaining, timeLeft }));
}

/** A limit window read aloud: its label, quota, time and reset. */
export function limitWindowSummary(
  input: {
    readonly label: string;
    readonly remaining: number;
    readonly timeLeft: number | null;
    readonly resetsIn: string | null;
  },
  display: UsageLimitDisplay,
  resolve: MFunctionType = mFallback,
): string {
  const { label, remaining, timeLeft, resetsIn } = input;
  if (display === "used") {
    const used = 100 - remaining;
    if (timeLeft === null) {
      return resetsIn
        ? resolve(msg("{label}: {used}% used, {resetsIn}", { label, used, resetsIn }))
        : resolve(msg("{label}: {used}% used", { label, used }));
    }
    const elapsed = 100 - timeLeft;
    return resetsIn
      ? resolve(
          msg("{label}: {used}% used, {elapsed}% of the window passed, {resetsIn}", {
            label,
            used,
            elapsed,
            resetsIn,
          }),
        )
      : resolve(
          msg("{label}: {used}% used, {elapsed}% of the window passed", { label, used, elapsed }),
        );
  }
  if (timeLeft === null) {
    return resetsIn
      ? resolve(msg("{label}: {remaining}% left, {resetsIn}", { label, remaining, resetsIn }))
      : resolve(msg("{label}: {remaining}% left", { label, remaining }));
  }
  return resetsIn
    ? resolve(
        msg("{label}: {remaining}% left, {timeLeft}% of the window left, {resetsIn}", {
          label,
          remaining,
          timeLeft,
          resetsIn,
        }),
      )
    : resolve(
        msg("{label}: {remaining}% left, {timeLeft}% of the window left", {
          label,
          remaining,
          timeLeft,
        }),
      );
}

/**
 * Account colors of the pool timeline, light and dark steps of one categorical palette (the
 * Expiring First status page's), checked all-pairs on the card backgrounds.
 */
export const POOL_SERIES_COLORS = {
  light: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"],
  dark: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181"],
} as const;

/** Dark ink that reads on every series color in both themes. */
export const POOL_SERIES_INK = "#10151c";

export interface PoolTimelineAccount {
  readonly member: LimitPoolMember;
  /** Index into `POOL_SERIES_COLORS`, stable per account name rather than per reset order. */
  readonly series: number;
  readonly share: number;
  readonly usedPercent: number;
  /** Used up: hatched in the bar. */
  readonly full: boolean;
  /** The hub sends new sessions here: raised out of the bar. */
  readonly newSessions: boolean;
  readonly resetAt: number | null;
  /** Where the reset sits on the timeline, 0 (now) to 1 (end of the span); null without a reset. */
  readonly resetX: number | null;
  /** The account's use in the bar and its room left in the track, in percent of the whole pool. */
  readonly used: number;
  readonly free: number;
}

export interface PoolTimelineBand {
  readonly from: number;
  readonly to: number;
  /** A moment inside the band to name it by; the first band starts now. */
  readonly at: number;
  readonly first: boolean;
}

export interface PoolTimeline {
  /** Soonest reset first, the order of the bar's blocks. */
  readonly accounts: readonly PoolTimelineAccount[];
  readonly usedPercent: number;
  /** The pool right after its next reset, if nothing more is used until then. */
  readonly afterNextReset: { readonly at: number; readonly usedPercent: number } | null;
  /** The edges between the accounts' rooms, 0 to 100. */
  readonly edges: readonly number[];
  readonly span: number;
  readonly unit: "hour" | "day" | "week";
  readonly bands: readonly PoolTimelineBand[];
  /** The first account resets within a day with a tenth or more of its quota still unused. */
  readonly expiring: { readonly account: PoolTimelineAccount; readonly leftPercent: number } | null;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const SPAN_BY_KIND: Record<LimitPoolWindow["kind"], number> = {
  session: 5 * HOUR_MS,
  weekly: WEEK_MS,
  monthly: 31 * DAY_MS,
  other: WEEK_MS,
};
const MAX_BANDS = 8;
const EXPIRING_LEFT_PERCENT = 10;

function timelineSpan(window: LimitPoolWindow): number {
  const durations = window.members.flatMap(({ window: reported }) =>
    reported.windowDurationMins ? [reported.windowDurationMins * MINUTE_MS] : [],
  );
  return durations.length > 0 ? Math.max(...durations) : SPAN_BY_KIND[window.kind];
}

/** Local band edges from now to now + span: whole hours, midnights or Mondays, at most eight bands. */
function timelineBands(now: number, span: number) {
  const steps = [
    { unit: "hour", hours: 1 },
    { unit: "hour", hours: 2 },
    { unit: "hour", hours: 3 },
    { unit: "hour", hours: 6 },
    { unit: "hour", hours: 12 },
    { unit: "day", hours: 24 },
    { unit: "week", hours: 168 },
  ] as const;
  const step =
    steps.find(({ hours }) => span / (hours * HOUR_MS) <= MAX_BANDS) ?? steps[steps.length - 1]!;
  // @effect-diagnostics-next-line globalDate:off -- band edges are local midnights and hours, which only a Date steps through across DST.
  const edge = new Date(now);
  if (step.unit === "hour") {
    edge.setMinutes(0, 0, 0);
    edge.setHours(Math.floor(edge.getHours() / step.hours) * step.hours);
  } else {
    edge.setHours(0, 0, 0, 0);
    if (step.unit === "week") edge.setDate(edge.getDate() - ((edge.getDay() + 6) % 7));
  }
  const advance = () => {
    if (step.unit === "hour") edge.setHours(edge.getHours() + step.hours);
    else edge.setDate(edge.getDate() + (step.unit === "week" ? 7 : 1));
  };
  const xs = [0];
  for (advance(); edge.getTime() < now + span; advance()) {
    xs.push((edge.getTime() - now) / span);
  }
  xs.push(1);
  const bands = xs.slice(0, -1).map((from, index) => ({
    from,
    to: xs[index + 1]!,
    // An hour in, so a daylight-saving shift cannot name the band after the day before.
    at: index === 0 ? now : now + from * span + HOUR_MS,
    first: index === 0,
  }));
  return { unit: step.unit, bands };
}

const accountName = (member: LimitPoolMember) =>
  (member.account.email ?? member.account.displayName ?? member.account.key).toLowerCase();

/**
 * Lays a pool window out as the Expiring First meter: a timeline from now to the end of the
 * window, with each account's next reset on it, above one bar where each account fills its share
 * of the pool with what it has used, soonest reset first. Always reads as used.
 */
export function poolTimeline(window: LimitPoolWindow, now: number): PoolTimeline {
  const span = timelineSpan(window);
  const share = (member: LimitPoolMember) => window.shares.get(member.account.key) ?? 0;
  const series = new Map(
    [...window.members]
      .sort((left, right) => accountName(left).localeCompare(accountName(right)))
      .map((member, index) => [member, index % POOL_SERIES_COLORS.light.length]),
  );
  const resetOf = (member: LimitPoolMember) => {
    const at = resetsAtMillis(member.window);
    return at !== null && at > now ? at : null;
  };
  const accounts = [...window.members]
    .sort(
      (left, right) =>
        (resetOf(left) ?? Number.POSITIVE_INFINITY) -
          (resetOf(right) ?? Number.POSITIVE_INFINITY) ||
        accountName(left).localeCompare(accountName(right)),
    )
    .map((member): PoolTimelineAccount => {
      const usedPercent = clampPercent(member.window.usedPercent);
      const resetAt = resetOf(member);
      return {
        member,
        series: series.get(member) ?? 0,
        share: share(member),
        usedPercent,
        full: usedPercent >= 100,
        newSessions: member.account.newSessions === true,
        resetAt,
        resetX: resetAt === null ? null : Math.min(1, (resetAt - now) / span),
        used: usedPercent * share(member),
        free: (100 - usedPercent) * share(member),
      };
    });
  const edges = [0];
  for (const account of accounts) edges.push(edges[edges.length - 1]! + account.share * 100);
  if (accounts.length > 0) edges[edges.length - 1] = 100;
  const next = nextPoolReset(window, now);
  const first = accounts.find((account) => account.resetAt !== null);
  const leftPercent = first ? 100 - first.usedPercent : 0;
  return {
    accounts,
    usedPercent: window.usedPercent,
    afterNextReset: next ? { at: next.at, usedPercent: 100 - next.remainingPercent } : null,
    edges,
    span,
    ...timelineBands(now, span),
    // A five-hour window always resets within a day, so only longer windows warn.
    expiring:
      first &&
      span >= 2 * DAY_MS &&
      first.resetAt! - now < DAY_MS &&
      leftPercent >= EXPIRING_LEFT_PERCENT
        ? { account: first, leftPercent }
        : null,
  };
}

/** A band on the timeline: "Mon 30" for a day, "14:00" for an hour, "30 Nov" for a week. */
export function timelineBandLabel(
  band: PoolTimelineBand,
  unit: PoolTimeline["unit"],
  locale?: string,
): string {
  const format: Intl.DateTimeFormatOptions =
    unit === "hour"
      ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
      : unit === "day"
        ? { weekday: "short", day: "numeric" }
        : { day: "numeric", month: "short" };
  return new Intl.DateTimeFormat(locale, format).format(band.at);
}

/**
 * Time until a reset, as the timeline counts it: "2d 4h", "5h 20m", "12m". Storefront Code (fork):
 * Wouter wants the Expiring First countdown here (2026-11-29), unlike the clock times elsewhere.
 */
export function countdownText(ms: number, resolve: MFunctionType = mFallback): string {
  const minutes = Math.max(0, Math.round(ms / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) {
    return hours % 24
      ? resolve(msg("{days}d {hours}h", { days, hours: hours % 24 }))
      : resolve(msg("{days}d", { days }));
  }
  if (hours > 0) {
    return minutes % 60
      ? resolve(msg("{hours}h {minutes}m", { hours, minutes: minutes % 60 }))
      : resolve(msg("{hours}h", { hours }));
  }
  return resolve(msg("{minutes}m", { minutes }));
}

/** The far end of the timeline: "+7d", "+5h". */
export function timelineSpanText(span: number, resolve: MFunctionType = mFallback): string {
  return span < 2 * DAY_MS
    ? resolve(msg("+{hours}h", { hours: Math.round(span / HOUR_MS) }))
    : resolve(msg("+{days}d", { days: Math.round(span / DAY_MS) }));
}

/** "anna@example" for "anna@example.com": what tells accounts apart where room is short. */
export function compactAccountName(name: string): string {
  const at = name.indexOf("@");
  return at < 0 ? name : `${name.slice(0, at)}@${name.slice(at + 1).split(".")[0]}`;
}

export type ThreadLimits =
  | { readonly kind: "instance"; readonly limits: ServerProviderUsageLimits }
  | { readonly kind: "pool"; readonly windows: readonly LimitPoolWindow[] };

// collectLimitAccounts keys its input by environment; the card reads one, so any id serves.
const CARD_ENVIRONMENT = EnvironmentId.make("thread-details");

/** The limits a thread spends from: its instance's own, or the pool its hub routes the model to. */
export function resolveThreadLimits(
  providerInstanceId: ProviderInstanceId | null,
  model: string | null,
  providers: readonly ServerProvider[],
  sources: UsageLimitSourceSnapshots,
  now: number,
): ThreadLimits | null {
  const provider = providers.find((entry) => entry.instanceId === providerInstanceId);
  if (!provider) return null;
  const report = collectProviderUsageLimits(provider.instanceId, providers, sources, now, model);
  // Only this instance's data: the report keeps one instance per login, and any other entry may be
  // a different login or workspace, so fall back to the instance's own snapshot.
  const own =
    report?.accounts.find((entry) => entry.instanceId === provider.instanceId)?.limits ??
    provider.usageLimits;
  if (!own) return null;
  const hubs = instanceHubs(provider, sources);
  if (limitsNotice(own) === null || hubs.length === 0) return { kind: "instance", limits: own };
  // An instance sent to a hub reads no limits of its own; its hub pools the accounts it spends.
  return hubPool(provider.driver, model, providers, hubs, now) ?? { kind: "instance", limits: own };
}

function hubPool(
  driver: ServerProvider["driver"],
  model: string | null,
  providers: readonly ServerProvider[],
  sources: UsageLimitSourceSnapshots,
  now: number,
): ThreadLimits | null {
  const routes = hubRoutes(sources, driver, model);
  const routed = sources.map((source) => ({
    ...source,
    accounts: source.accounts.filter(routes),
  }));
  const readable = routed
    .flatMap((source) => source.accounts)
    .filter((account) => limitsNotice(account.usageLimits) === null);
  if (readable.length === 0) return null;
  // A signed-in login joins the pool only as a fresher reading of an account the hub routes to.
  const signedIn = providers.filter((provider) =>
    readable.some(
      (account) =>
        account.driver === provider.driver &&
        account.workspaceId === provider.auth.workspaceId &&
        account.email !== undefined &&
        account.email.toLowerCase() === provider.auth.email?.toLowerCase(),
    ),
  );
  const presentations = new Map([
    [
      CARD_ENVIRONMENT,
      {
        entry: { target: { label: "" } },
        serverConfig: { providers: signedIn, usageLimitSources: routed },
      },
    ],
  ]);
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  return pools.length > 0 ? { kind: "pool", windows: pools.flatMap(displayLimitWindows) } : null;
}

export interface ThreadLimitWindow {
  readonly key: string;
  readonly label: string;
  readonly remainingPercent: number;
  /** The next reset and what is left right after it; null when the window reports none. */
  readonly nextReset: { readonly at: number; readonly remainingPercent: number } | null;
}

const resetsAtMillis = (window: ServerProviderUsageWindow) => {
  const at = window.resetsAt === undefined ? Number.NaN : Date.parse(window.resetsAt);
  return Number.isFinite(at) ? at : null;
};

/** A pool's next reset: every account resetting in that same minute gives its share back. */
function nextPoolReset(window: LimitPoolWindow, now: number): ThreadLimitWindow["nextReset"] {
  const first = window.resets.find((reset) => reset.at > now);
  if (first === undefined) return null;
  const minute = Math.floor(first.at / MINUTE_MS);
  const restored = window.resets
    .filter((reset) => Math.floor(reset.at / MINUTE_MS) === minute)
    .reduce((sum, reset) => sum + reset.restoresPercent, 0);
  return { at: first.at, remainingPercent: clampPercent(window.remainingPercent + restored) };
}

const countsModel = (window: ServerProviderUsageWindow, model: string | null) =>
  model === null ||
  ((window.modelIds === undefined || window.modelIds.includes(model)) &&
    (window.providerIds === undefined || window.providerIds.includes(model.split("/")[0] ?? "")));

/** The windows a thread's next turn spends from, in display order; model-only windows of other models drop out. */
export function threadLimitWindows(
  limits: ThreadLimits | null,
  model: string | null,
  now: number,
): readonly ThreadLimitWindow[] {
  if (limits === null) return [];
  if (limits.kind === "pool") {
    return limits.windows
      .filter((window) => window.members.some((member) => countsModel(member.window, model)))
      .map((window) => ({
        key: `${window.kind}:${window.id}`,
        label: window.label,
        remainingPercent: window.remainingPercent,
        nextReset: nextPoolReset(window, now),
      }));
  }
  if (limitsNotice(limits.limits) !== null) return [];
  return limits.limits.windows
    .filter((window) => countsModel(window, model))
    .map((window) => {
      const at = resetsAtMillis(window);
      return {
        key: `${window.kind}:${window.id}`,
        label: window.label,
        remainingPercent: remainingPercent(window),
        nextReset: at !== null && at > now ? { at, remainingPercent: 100 } : null,
      };
    });
}

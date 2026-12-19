import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type {
  ServerProviderUsageLimits,
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshots,
} from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import { mSource, msg, type M } from "gt-i18n";

import {
  collectLimitAccounts,
  collectLimitPools,
  collectProviderUsageLimits,
  displayLimitWindows,
  effectiveScopedWeeklyWindow,
  hubRoutes,
  instanceHubs,
  type LimitAccount,
  type LimitPool,
  type LimitPoolMember,
  type LimitPoolWindow,
  type LimitPresentations,
  remainingPercent,
  sortUsageWindows,
  unshownFailedHubAccounts,
} from "./usageLimits.ts";
import { limitsNotice } from "./usageLimitsCopy.ts";

export { resetTimeText } from "./usageLimitsCopy.ts";

export type UsageLimitDisplay = "remaining" | "used";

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
  resolve: M = mSource,
): string {
  return display === "used"
    ? resolve(msg`${{ used: 100 - remaining }}% used`)
    : resolve(msg`${{ remaining }}% left`);
}

/** How much of the window's time is left, or has passed when limits read as used. */
export function limitWindowTimeText(
  timeLeft: number,
  display: UsageLimitDisplay,
  resolve: M = mSource,
): string {
  return display === "used"
    ? resolve(msg`${{ elapsed: 100 - timeLeft }}% of the window passed`)
    : resolve(msg`${{ timeLeft }}% of the window left`);
}

/** Where even spending would stand by now. */
export function limitEvenPaceText(
  timeLeft: number,
  display: UsageLimitDisplay,
  resolve: M = mSource,
): string {
  return display === "used"
    ? resolve(msg`${{ elapsed: 100 - timeLeft }}% used by now`)
    : resolve(msg`${{ timeLeft }}% left by now`);
}

/** A limit's quota and time, as one line. */
export function limitPercentWithTimeText(
  remaining: number,
  timeLeft: number | null,
  display: UsageLimitDisplay,
  resolve: M = mSource,
): string {
  if (timeLeft === null) return limitPercentText(remaining, display, resolve);
  return display === "used"
    ? resolve(
        msg`${{ used: 100 - remaining }}% used · ${{ elapsed: 100 - timeLeft }}% of the window passed`,
      )
    : resolve(msg`${{ remaining }}% left · ${{ timeLeft }}% of the window left`);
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
  resolve: M = mSource,
): string {
  const { label, remaining, timeLeft, resetsIn } = input;
  if (display === "used") {
    const used = 100 - remaining;
    if (timeLeft === null) {
      return resetsIn
        ? resolve(msg`${{ label }}: ${{ used }}% used, ${{ resetsIn }}`)
        : resolve(msg`${{ label }}: ${{ used }}% used`);
    }
    const elapsed = 100 - timeLeft;
    return resetsIn
      ? resolve(
          msg`${{ label }}: ${{ used }}% used, ${{ elapsed }}% of the window passed, ${{ resetsIn }}`,
        )
      : resolve(msg`${{ label }}: ${{ used }}% used, ${{ elapsed }}% of the window passed`);
  }
  if (timeLeft === null) {
    return resetsIn
      ? resolve(msg`${{ label }}: ${{ remaining }}% left, ${{ resetsIn }}`)
      : resolve(msg`${{ label }}: ${{ remaining }}% left`);
  }
  return resetsIn
    ? resolve(
        msg`${{ label }}: ${{ remaining }}% left, ${{ timeLeft }}% of the window left, ${{ resetsIn }}`,
      )
    : resolve(msg`${{ label }}: ${{ remaining }}% left, ${{ timeLeft }}% of the window left`);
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

export interface PoolUnavailableAccount {
  readonly key: string;
  readonly driver: ServerProvider["driver"];
  readonly name: string;
  readonly email?: string | undefined;
  readonly plan?: string | undefined;
  readonly sourceLabel: string;
  /** "loginExpired" when the provider refused auth (HTTP 401/403), else "unavailable". */
  readonly kind: "loginExpired" | "unavailable";
  readonly message: string | undefined;
  /** Index into `POOL_SERIES_COLORS`, stable across active and unavailable accounts of one driver. */
  readonly series: number;
}

export interface PoolTimeline {
  /** Soonest reset first, the order of the bar's blocks. */
  readonly accounts: readonly PoolTimelineAccount[];
  /** Storefront Code (fork): hub accounts of this driver that failed (e.g. expired login). */
  readonly unavailable: readonly PoolUnavailableAccount[];
  /** Share of the bar width/height belonging to active accounts (1 when none are unavailable). */
  readonly activeFraction: number;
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
  // oxlint-disable-next-line effecttsgo/global-date -- band edges are local midnights and hours, which only a Date steps through across DST.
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

const accountSortKey = (account: LimitAccount) =>
  (account.email ?? account.displayName ?? account.key).toLowerCase();

const accountName = (member: LimitPoolMember) => accountSortKey(member.account);

/**
 * Storefront Code (fork): failed hub accounts (e.g. expired OAuth login) grouped by driver so the
 * provider's pool card can show them clearly instead of hiding them in a footer notice or stale 0%.
 */
export function collectPoolUnavailableAccounts(
  presentations: LimitPresentations,
): ReadonlyMap<ServerProvider["driver"], readonly PoolUnavailableAccount[]> {
  const failed = unshownFailedHubAccounts(presentations);
  const byDriver = new Map<ServerProvider["driver"], Map<string, PoolUnavailableAccount>>();
  const labelEnvironment = presentations.size > 1;
  for (const presentation of presentations.values()) {
    for (const source of presentation.serverConfig?.usageLimitSources ?? []) {
      const sourceLabel = labelEnvironment
        ? `${presentation.entry.target.label} · ${source.label}`
        : source.label;
      for (const account of source.accounts) {
        const name = failed.get(account);
        if (name === undefined) continue;
        const dedupeKey = (account.email ?? name).trim().toLowerCase();
        const message = account.usageLimits.unavailable?.message;
        const kind: PoolUnavailableAccount["kind"] = /\bHTTP (?:401|403)\b|login|unauth/i.test(
          message ?? "",
        )
          ? "loginExpired"
          : "unavailable";
        const bucket = byDriver.get(account.driver) ?? new Map<string, PoolUnavailableAccount>();
        if (!bucket.has(dedupeKey)) {
          bucket.set(dedupeKey, {
            key: `unavailable:${account.driver}:${dedupeKey}`,
            driver: account.driver,
            name,
            ...(account.email ? { email: account.email } : {}),
            ...(account.plan ? { plan: account.plan } : {}),
            sourceLabel,
            kind,
            message,
            series: 0,
          });
        }
        byDriver.set(account.driver, bucket);
      }
    }
  }
  const result = new Map<ServerProvider["driver"], readonly PoolUnavailableAccount[]>();
  for (const [driver, map] of byDriver) {
    const sorted = [...map.values()]
      .sort((left, right) => left.name.toLowerCase().localeCompare(right.name.toLowerCase()))
      .map((entry, index) => ({
        ...entry,
        series: index % POOL_SERIES_COLORS.light.length,
      }));
    result.set(driver, sorted);
  }
  return result;
}

/**
 * Lays a pool window out as the Expiring First meter: a timeline from now to the end of the
 * window, with each account's next reset on it, above one bar where each account fills its share
 * of the pool with what it has used, soonest reset first. Always reads as used.
 */
export function poolTimeline(
  window: LimitPoolWindow,
  now: number,
  colorAccounts?: readonly LimitAccount[],
  unavailableAccounts: readonly PoolUnavailableAccount[] = [],
): PoolTimeline {
  const span = timelineSpan(window);
  const share = (member: LimitPoolMember) => window.shares.get(member.account.key) ?? 0;
  const paletteAccounts = colorAccounts ?? window.members.map((member) => member.account);
  const paletteEntries: ReadonlyArray<{ readonly key: string; readonly sort: string }> = [
    ...paletteAccounts.map((account) => ({ key: account.key, sort: accountSortKey(account) })),
    ...unavailableAccounts.map((account) => ({
      key: account.key,
      sort: (account.email ?? account.name).toLowerCase(),
    })),
  ];
  const seriesByKey = new Map(
    [...paletteEntries]
      .sort(
        (left, right) => left.sort.localeCompare(right.sort) || left.key.localeCompare(right.key),
      )
      .map((entry, index) => [entry.key, index % POOL_SERIES_COLORS.light.length]),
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
        series: seriesByKey.get(member.account.key) ?? 0,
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
  const unavailable = unavailableAccounts.map((account) => ({
    ...account,
    series: seriesByKey.get(account.key) ?? account.series,
  }));
  const totalAccounts = accounts.length + unavailable.length;
  const activeFraction =
    unavailable.length === 0 || totalAccounts === 0 ? 1 : accounts.length / totalAccounts;
  const edges = [0];
  for (const account of accounts) edges.push(edges[edges.length - 1]! + account.share * 100);
  if (accounts.length > 0) edges[edges.length - 1] = 100;
  const next = nextPoolReset(window, now);
  const first = accounts.find((account) => account.resetAt !== null);
  const leftPercent = first ? Math.round(100 - first.usedPercent) : 0;
  return {
    accounts,
    unavailable,
    activeFraction,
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

export interface ProviderSubWindow {
  readonly window: LimitPoolWindow;
  readonly shortLabel: string;
  readonly timeline: PoolTimeline;
}

export interface ProviderBucketWindow {
  readonly window: LimitPoolWindow;
  readonly timeline: PoolTimeline;
}

export interface ProviderBucket {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  /** Index into `POOL_SERIES_COLORS` for single-account bucket bars and timeline pins. */
  readonly series: number;
  readonly weekly: ProviderBucketWindow | null;
  readonly session: ProviderBucketWindow | null;
}

export interface ProviderBucketPin {
  readonly key: string;
  readonly label: string;
  readonly series: number;
  readonly resetAt: number;
  readonly resetX: number;
  readonly window: LimitPoolWindow;
  readonly account: PoolTimelineAccount;
}

export type ProviderUsageLayout =
  | {
      /** Storefront Code (fork): one weekly timeline with scoped sub-bars (e.g. Claude Weekly + Fable). */
      readonly kind: "paired";
      readonly primary: LimitPoolWindow;
      readonly timeline: PoolTimeline;
      readonly subWindows: readonly ProviderSubWindow[];
      readonly extras: readonly LimitPoolWindow[];
    }
  | {
      /** Storefront Code (fork): one shared weekly timeline with per-model-group rows and inline 5h gauges (e.g. Antigravity). */
      readonly kind: "buckets";
      readonly span: number;
      readonly unit: PoolTimeline["unit"];
      readonly bands: readonly PoolTimelineBand[];
      readonly pins: readonly ProviderBucketPin[];
      readonly buckets: readonly ProviderBucket[];
      readonly multiAccount: boolean;
      readonly extras: readonly LimitPoolWindow[];
    }
  | {
      readonly kind: "windows";
      readonly windows: readonly LimitPoolWindow[];
    };

const BUCKET_SERIES_ORDER = [0, 2, 1, 3, 4] as const;

function antigravityBucketMeta(window: LimitPoolWindow): {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly rank: number;
} {
  const prefix = window.id.match(/^(gemini|3p)-/)?.[1];
  const labelPrefix = window.label.split(/\s*·\s*/)[0]?.trim() || window.label;
  if (prefix === "gemini") {
    return { id: "gemini", label: labelPrefix, shortLabel: "Gemini", rank: 0 };
  }
  if (prefix === "3p") {
    return { id: "3p", label: labelPrefix, shortLabel: "Claude & GPT", rank: 1 };
  }
  return {
    id: labelPrefix.toLowerCase(),
    label: labelPrefix,
    shortLabel: labelPrefix,
    rank: 2,
  };
}

/**
 * Storefront Code (fork): collapses a provider's windows into one card where they share a
 * cadence or model-group hierarchy (Claude Weekly + Fable; Antigravity Gemini + Claude & GPT).
 */
export function providerUsageLayout(
  pool: LimitPool,
  windows: readonly LimitPoolWindow[],
  now: number,
  unavailableAccounts: readonly PoolUnavailableAccount[] = [],
): ProviderUsageLayout {
  const primaryWeekly = windows.find(
    (window) => window.kind === "weekly" && window.id === "seven_day",
  );
  const scopedWeekly = primaryWeekly
    ? windows.filter((window) => window.kind === "weekly" && window.id.startsWith("seven_day_"))
    : [];
  if (primaryWeekly && scopedWeekly.length > 0) {
    const grouped = new Set([primaryWeekly, ...scopedWeekly]);
    return {
      kind: "paired",
      primary: primaryWeekly,
      timeline: poolTimeline(primaryWeekly, now, pool.accounts, unavailableAccounts),
      subWindows: scopedWeekly.map((window) => ({
        window,
        shortLabel: window.label.replace(/^Weekly\s*·\s*/i, "").trim() || window.label,
        timeline: poolTimeline(window, now, pool.accounts, unavailableAccounts),
      })),
      extras: windows.filter((window) => !grouped.has(window)),
    };
  }

  if (pool.driver === "antigravity" && windows.length > 1) {
    const byId = new Map<
      string,
      {
        readonly id: string;
        readonly label: string;
        readonly shortLabel: string;
        readonly rank: number;
        readonly order: number;
        weekly: ProviderBucketWindow | null;
        session: ProviderBucketWindow | null;
      }
    >();
    const extras: LimitPoolWindow[] = [];
    for (const window of windows) {
      if (window.kind !== "weekly" && window.kind !== "session") {
        extras.push(window);
        continue;
      }
      const meta = antigravityBucketMeta(window);
      const existing = byId.get(meta.id) ?? {
        ...meta,
        order: byId.size,
        weekly: null,
        session: null,
      };
      const entry = { window, timeline: poolTimeline(window, now, pool.accounts) };
      if (window.kind === "weekly" && !existing.weekly) existing.weekly = entry;
      else if (window.kind === "session" && !existing.session) existing.session = entry;
      else extras.push(window);
      byId.set(meta.id, existing);
    }
    const sorted = [...byId.values()].sort(
      (left, right) => left.rank - right.rank || left.order - right.order,
    );
    if (sorted.some((bucket) => bucket.weekly !== null)) {
      const buckets: ProviderBucket[] = sorted.map((bucket, index) => ({
        id: bucket.id,
        label: bucket.label,
        shortLabel: bucket.shortLabel,
        series: BUCKET_SERIES_ORDER[index % BUCKET_SERIES_ORDER.length]!,
        weekly: bucket.weekly,
        session: bucket.session,
      }));
      const span = Math.max(
        WEEK_MS,
        ...buckets.flatMap((bucket) => (bucket.weekly ? [bucket.weekly.timeline.span] : [])),
      );
      const multiAccount = pool.accounts.length > 1;
      const pins: ProviderBucketPin[] = [];
      for (const bucket of buckets) {
        if (!bucket.weekly) continue;
        if (multiAccount) {
          for (const account of bucket.weekly.timeline.accounts) {
            if (account.resetAt === null) continue;
            pins.push({
              key: `${bucket.id}:${account.member.account.key}`,
              label: bucket.shortLabel,
              series: account.series,
              resetAt: account.resetAt,
              resetX: Math.min(1, (account.resetAt - now) / span),
              window: bucket.weekly.window,
              account,
            });
          }
        } else {
          const first = bucket.weekly.timeline.accounts.find((account) => account.resetAt !== null);
          if (first && first.resetAt !== null) {
            pins.push({
              key: bucket.id,
              label: bucket.shortLabel,
              series: bucket.series,
              resetAt: first.resetAt,
              resetX: Math.min(1, (first.resetAt - now) / span),
              window: bucket.weekly.window,
              account: first,
            });
          }
        }
      }
      pins.sort((left, right) => left.resetAt - right.resetAt || left.key.localeCompare(right.key));
      return {
        kind: "buckets",
        span,
        ...timelineBands(now, span),
        pins,
        buckets,
        multiAccount,
        extras,
      };
    }
  }

  return { kind: "windows", windows };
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
export function countdownText(ms: number, resolve: M = mSource): string {
  const minutes = Math.max(0, Math.round(ms / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) {
    return hours % 24
      ? resolve(msg`${{ days }}d ${{ hours: hours % 24 }}h`)
      : resolve(msg`${{ days }}d`);
  }
  if (hours > 0) {
    return minutes % 60
      ? resolve(msg`${{ hours }}h ${{ minutes: minutes % 60 }}m`)
      : resolve(msg`${{ hours }}h`);
  }
  return resolve(msg`${{ minutes }}m`);
}

/** The far end of the timeline: "+7d", "+5h". */
export function timelineSpanText(span: number, resolve: M = mSource): string {
  return span < 2 * DAY_MS
    ? resolve(msg`+${{ hours: Math.round(span / HOUR_MS) }}h`)
    : resolve(msg`+${{ days: Math.round(span / DAY_MS) }}d`);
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
  const fallbackOwn = provider.usageLimits;
  const fallbackWindows = fallbackOwn
    ? sortUsageWindows(provider.driver, fallbackOwn.windows)
    : undefined;
  const own =
    report?.accounts.find((entry) => entry.instanceId === provider.instanceId)?.limits ??
    (fallbackOwn && fallbackWindows !== fallbackOwn.windows
      ? { ...fallbackOwn, windows: fallbackWindows! }
      : fallbackOwn);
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

const countsModel = (window: ServerProviderUsageWindow, model: string | null) => {
  if (model === null) return true;
  if (window.modelIds !== undefined && !window.modelIds.includes(model)) return false;
  if (window.providerIds !== undefined && !window.providerIds.includes(model.split("/")[0] ?? "")) {
    return false;
  }
  // `agy usage` meters Gemini and Claude/GPT ("3p-") models in separate buckets.
  const pool = window.id.match(/^(gemini|3p)-/)?.[1];
  const family = model.match(/^(gemini|claude|gpt)-/)?.[1];
  return (
    pool === undefined || family === undefined || (pool === "gemini") === (family === "gemini")
  );
};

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
  const allWindows = limits.limits.windows;
  return allWindows
    .filter((window) => countsModel(window, model))
    .map((reported) => {
      const capped = effectiveScopedWeeklyWindow(
        ProviderDriverKind.make("claudeAgent"),
        reported,
        allWindows,
        now,
        limits.limits.checkedAt,
      );
      const window = capped?.window ?? reported;
      const at = resetsAtMillis(window);
      const remaining = remainingPercent(window);
      return {
        key: `${window.kind}:${window.id}`,
        label: window.label,
        remainingPercent: remaining,
        nextReset:
          at !== null && at > now
            ? {
                at,
                remainingPercent: capped
                  ? clampPercent(remaining + Math.round(capped.refillPercent))
                  : 100,
              }
            : null,
      };
    });
}

// Storefront Code (fork): unified per-provider usage cards drawn with the Expiring First timeline
// meter (Wouter, 2026-11-29 / 2026-12-09): Claude combines Weekly + scoped Fable in one card;
// Antigravity combines Gemini (first) and Claude & GPT Weekly + inline 5-hour gauges in one card.
import type { LimitAccount, LimitPoolWindow } from "@t3tools/shared/usageLimits";
import {
  compactAccountName,
  countdownText,
  POOL_SERIES_COLORS,
  POOL_SERIES_INK,
  poolTimeline,
  type PoolTimeline,
  type PoolTimelineAccount,
  type PoolUnavailableAccount,
  type ProviderBucket,
  type ProviderSubWindow,
  type ProviderUsageLayout,
  resetTimeText,
  timelineBandLabel,
  timelineSpanText,
} from "@t3tools/shared/usageLimitsDisplay";
import { part, plural, T, useGT, useMessages } from "gt-react";
import { AlertTriangleIcon, ChevronRightIcon, TicketIcon } from "lucide-react";
import {
  type ComponentType,
  type CSSProperties,
  Fragment,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useState,
} from "react";

import { observeResize } from "../../lib/observeResize";
import { cn } from "../../lib/utils";
import { providerClients } from "../settings/providerDriverMeta";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";

/** Wraps one of an account's elements (`render`) so it opens that account's details. */
export type PoolTimelineTrigger = ComponentType<{
  readonly account: PoolTimelineAccount;
  readonly window?: LimitPoolWindow | undefined;
  readonly render: ReactElement;
  readonly hover: boolean;
  readonly children?: ReactNode;
}>;

type Messages = ReturnType<typeof useMessages>;

const VERTICAL_BELOW_PX = 560;
const VERTICAL_HEIGHT_PX = 360;
const LABEL_HEIGHT_PX = 32;
const HATCH =
  "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.2) 0 5px, transparent 5px 11px)";
const ERROR_HATCH =
  "repeating-linear-gradient(135deg, color-mix(in srgb, var(--error) 22%, transparent) 0 6px, transparent 6px 12px)";
// `muted` is too faint in the light theme. The card is `bg-card`, so a day name on `bg-card` under
// RULER_BG matches the ruler exactly and hides the dotted line behind it.
const RULER_BG = "bg-foreground/5";
const TRACK_BG = "bg-foreground/8";
// The account's color as `--c`, the dark step under the dark theme.
const SERIES_CLASS = "[--c:var(--c-l)] dark:[--c:var(--c-d)]";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

const seriesStyleByIndex = (series: number) =>
  ({
    "--c-l": POOL_SERIES_COLORS.light[series] ?? POOL_SERIES_COLORS.light[0],
    "--c-d": POOL_SERIES_COLORS.dark[series] ?? POOL_SERIES_COLORS.dark[0],
  }) as CSSProperties;

const seriesStyle = (account: PoolTimelineAccount) => seriesStyleByIndex(account.series);

function accountName(account: PoolTimelineAccount): string {
  const { displayName, email, driver } = account.member.account;
  return displayName ?? email ?? providerClients.get(driver)?.label ?? String(driver);
}

const percentText = (value: number) => `${Math.round(value)}%`;

/** Width of a 12px tabular label, close enough to keep labels apart. */
const labelWidth = (text: string) => text.length * 7 + 8;

function useWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the meter's DOM width before paint and remeasures through a ResizeObserver
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    return observeResize(element, measure);
  }, [element]);
  return width;
}

export function PoolTimelineCard({
  pool,
  colorAccounts,
  unavailableAccounts = [],
  subWindows = [],
  now,
  label,
  description,
  trigger,
}: {
  readonly pool: LimitPoolWindow;
  readonly colorAccounts?: readonly LimitAccount[] | undefined;
  readonly unavailableAccounts?: readonly PoolUnavailableAccount[] | undefined;
  readonly subWindows?: readonly ProviderSubWindow[] | undefined;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
  readonly trigger: PoolTimelineTrigger;
}) {
  const timeline = poolTimeline(pool, now, colorAccounts, unavailableAccounts);
  const [box, setBox] = useState<HTMLElement | null>(null);
  const width = useWidth(box);
  const gt = useGT();
  const m = useMessages();
  const { afterNextReset, expiring, unavailable } = timeline;
  const totalPoolAccounts = timeline.accounts.length + unavailable.length;
  const meter = { timeline, poolWindow: pool, subWindows, now, trigger, m };
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/60 bg-card p-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <div className="flex flex-col gap-1">
            {label !== null ? (
              <span className="text-sm font-medium text-foreground">{label ?? pool.label}</span>
            ) : null}
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <span className="flex items-baseline gap-2">
                <span className="text-5xl font-semibold tracking-tight text-foreground tabular-nums">
                  {timeline.usedPercent}%
                </span>
                <span className="text-sm text-muted-foreground">
                  {unavailable.length > 0 ? (
                    gt({
                      context: "used usage percentage with active account count",
                    })`used (${{ active: timeline.accounts.length }} of ${{ total: totalPoolAccounts }} active)`
                  ) : (
                    <T context="used usage percentage">used</T>
                  )}
                </span>
              </span>
              {afterNextReset ? (
                <span className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                    {afterNextReset.usedPercent}%
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {gt({
                      context: "how much of the pool is used once its next reset has happened",
                    })`in ${{ countdown: countdownText(afterNextReset.at - now, m) }}`}
                  </span>
                </span>
              ) : null}
            </div>
          </div>
          {subWindows.map((sub) => (
            <div
              key={`${sub.window.kind}:${sub.window.id}`}
              className="flex flex-col gap-1 sm:border-s sm:border-border/60 sm:ps-4"
            >
              <span className="text-xs font-medium text-muted-foreground">{sub.shortLabel}</span>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                    {sub.timeline.usedPercent}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    <T context="used usage percentage">used</T>
                  </span>
                </span>
                {sub.timeline.afterNextReset ? (
                  <span className="flex items-baseline gap-1.5">
                    <span className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                      {sub.timeline.afterNextReset.usedPercent}%
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {gt({
                        context: "how much of the pool is used once its next reset has happened",
                      })`in ${{ countdown: countdownText(sub.timeline.afterNextReset.at - now, m) }}`}
                    </span>
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        {unavailable.length > 0 ? <UnavailableAlert accounts={unavailable} /> : null}
        {expiring ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <AlertTriangleIcon className="size-4 shrink-0 text-warning" aria-hidden />
            {gt`${{ account: compactAccountName(accountName(expiring.account)) }} resets in ${{ countdown: countdownText(expiring.account.resetAt! - now, m) }} with ${{ left: expiring.leftPercent }}% still unused`}
          </span>
        ) : null}
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      <div ref={setBox} className="min-w-0">
        {width === 0 ? null : width < VERTICAL_BELOW_PX ? (
          <VerticalMeter {...meter} />
        ) : (
          <HorizontalMeter {...meter} width={width} />
        )}
      </div>
      <AccountList {...meter} />
    </div>
  );
}

/** Storefront Code (fork): shown when every hub account of a driver is unavailable (no active bars). */
export function UnavailablePoolCard({
  accounts,
}: {
  readonly accounts: readonly PoolUnavailableAccount[];
}) {
  const gt = useGT();
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-error/40 bg-card p-4">
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-semibold tracking-tight text-foreground">–</span>
        <span className="text-sm text-muted-foreground">{gt`no usable accounts`}</span>
      </div>
      <UnavailableAlert accounts={accounts} />
    </div>
  );
}

function UnavailableAlert({ accounts }: { readonly accounts: readonly PoolUnavailableAccount[] }) {
  const gt = useGT();
  return (
    <div
      role="alert"
      className="flex flex-col gap-1 rounded-lg border border-error/40 bg-error-surface px-3 py-2 text-xs"
    >
      {accounts.map((account) => {
        const statusText = account.kind === "loginExpired" ? gt`login expired` : gt`unavailable`;
        const hint =
          account.kind === "loginExpired"
            ? gt`· excluded from pool, sign in again on ${{ source: account.sourceLabel }}`
            : gt`· excluded from pool`;
        return (
          <div key={account.key} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <AlertTriangleIcon className="size-3.5 shrink-0 text-error" aria-hidden />
            <span
              aria-hidden
              className={cn(SERIES_CLASS, "size-2.5 shrink-0 rounded-xs bg-(--c)")}
              style={seriesStyleByIndex(account.series)}
            />
            <span className="font-semibold text-foreground">
              {compactAccountName(account.name)}
            </span>
            <span className="font-medium text-error-foreground">{statusText}</span>
            <span className="text-muted-foreground">{hint}</span>
          </div>
        );
      })}
    </div>
  );
}

function UnavailableSegments({
  accounts,
  vertical,
  slim = false,
  hasActive,
  barSize,
}: {
  readonly accounts: readonly PoolUnavailableAccount[];
  readonly vertical: boolean;
  readonly slim?: boolean;
  readonly hasActive: boolean;
  readonly barSize: number;
}) {
  const gt = useGT();
  if (accounts.length === 0) return null;
  return accounts.map((account, index) => {
    const statusText = account.kind === "loginExpired" ? gt`login expired` : gt`unavailable`;
    const ariaLabel =
      account.kind === "loginExpired"
        ? gt`${{ account: account.name }}: login expired, sign in again on ${{ source: account.sourceLabel }}`
        : gt`${{ account: account.name }}: unavailable`;
    const showFullLabel = !vertical && !slim && barSize / (accounts.length + 1) >= 120;
    return (
      <div
        key={account.key}
        aria-label={ariaLabel}
        className={cn(
          SERIES_CLASS,
          "relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded border border-dashed border-error/70",
          vertical ? "w-full" : "h-full",
          index === 0 && hasActive ? (vertical ? "mb-1.5" : "ms-1.5") : "",
        )}
        style={{
          ...seriesStyleByIndex(account.series),
          flex: "1 1 0",
          backgroundColor: "color-mix(in srgb, var(--error) 10%, transparent)",
          backgroundImage: ERROR_HATCH,
          boxShadow: vertical ? "inset -4px 0 0 var(--c)" : "inset 0 -4px 0 var(--c)",
        }}
      >
        {!slim ? (
          <span className="pointer-events-none inline-flex items-center gap-1 rounded bg-card/85 px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap text-error-foreground">
            <AlertTriangleIcon className="size-3 shrink-0 text-error" aria-hidden />
            {showFullLabel ? statusText : null}
          </span>
        ) : null}
      </div>
    );
  });
}

interface MeterProps {
  readonly timeline: PoolTimeline;
  readonly poolWindow: LimitPoolWindow;
  readonly subWindows: readonly ProviderSubWindow[];
  readonly now: number;
  readonly trigger: PoolTimelineTrigger;
  readonly m: Messages;
}

function useBarLabel(timeline: PoolTimeline, prefix?: string) {
  const gt = useGT();
  const base = gt`Pool ${{ used: timeline.usedPercent }}% used: ${{
    accounts: timeline.accounts
      .map((account) => `${accountName(account)} ${percentText(account.usedPercent)}`)
      .join(", "),
  }}`;
  return prefix ? `${prefix} · ${base}` : base;
}

function UsedSegments({
  timeline,
  poolWindow,
  trigger,
  vertical,
  slim = false,
  fits,
}: {
  readonly timeline: PoolTimeline;
  readonly poolWindow: LimitPoolWindow;
  readonly trigger: PoolTimelineTrigger;
  readonly vertical: boolean;
  readonly slim?: boolean;
  /** Whether the account's own percentage fits inside its segment. */
  readonly fits: (account: PoolTimelineAccount) => boolean;
}) {
  const gt = useGT();
  const Trigger = trigger;
  return timeline.accounts.map((account) => {
    if (account.used <= 0) return null;
    const size = `calc(${account.used}% - 2px)`;
    return (
      <Trigger
        key={account.member.account.key}
        account={account}
        window={poolWindow}
        hover
        render={
          <button
            type="button"
            aria-label={gt`${{ account: accountName(account) }}: ${{ used: Math.round(account.usedPercent) }}% used`}
            className={cn(
              SERIES_CLASS,
              FOCUS,
              "relative flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded bg-(--c) hover:brightness-110",
              vertical ? "min-h-0.5" : "min-w-0.5",
              // The account taking new sessions stands out of the bar.
              account.newSessions
                ? cn(
                    "shadow-md",
                    vertical
                      ? slim
                        ? "w-[calc(100%+6px)]"
                        : "w-[calc(100%+10px)]"
                      : slim
                        ? "h-[calc(100%+6px)]"
                        : "h-[calc(100%+10px)]",
                  )
                : vertical
                  ? "w-full"
                  : "h-full",
            )}
            style={{
              ...seriesStyle(account),
              ...(vertical ? { height: size } : { width: size }),
              ...(account.full ? { backgroundImage: HATCH } : {}),
            }}
          />
        }
      >
        {fits(account) ? (
          <span
            className={cn(
              "pointer-events-none font-semibold whitespace-nowrap tabular-nums",
              slim ? "text-2xs" : "text-xs",
            )}
            style={{ color: POOL_SERIES_INK }}
          >
            {percentText(account.usedPercent)}
          </span>
        ) : null}
      </Trigger>
    );
  });
}

/** The grey rest of the bar, one piece per account with room left, edged in its color. */
function FreeTrack({
  timeline,
  poolWindow,
  trigger,
  vertical,
}: {
  readonly timeline: PoolTimeline;
  readonly poolWindow: LimitPoolWindow;
  readonly trigger: PoolTimelineTrigger;
  readonly vertical: boolean;
}) {
  const gt = useGT();
  if (timeline.accounts.reduce((sum, account) => sum + account.used, 0) >= 99.95) return null;
  const Trigger = trigger;
  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-1 gap-0.5 overflow-hidden rounded",
        TRACK_BG,
        vertical ? "w-full flex-col-reverse" : "h-full",
      )}
    >
      {timeline.accounts.map((account) =>
        account.free <= 0 ? null : (
          <Trigger
            key={account.member.account.key}
            account={account}
            window={poolWindow}
            hover
            render={
              <button
                type="button"
                aria-label={gt`${{ account: accountName(account) }}: ${{ left: Math.round(100 - account.usedPercent) }}% left`}
                className={cn(
                  SERIES_CLASS,
                  FOCUS,
                  "group/free relative min-h-0 min-w-0 shrink basis-0 cursor-pointer",
                  vertical ? "w-full" : "h-full",
                )}
                style={{ ...seriesStyle(account), flexGrow: account.free }}
              />
            }
          >
            <span
              aria-hidden
              className="absolute inset-0 bg-(--c) opacity-0 group-hover/free:opacity-10"
            />
            {/* Along the edge away from the timeline, half see-through: room left, not use. */}
            <span
              aria-hidden
              className={cn(
                "absolute bg-(--c) opacity-50",
                vertical ? "inset-y-0 end-0 w-1" : "inset-x-0 bottom-0 h-1",
              )}
            />
          </Trigger>
        ),
      )}
    </div>
  );
}

function ResetDot({
  account,
  poolWindow,
  seriesOverride,
  ariaLabel,
  now,
  trigger,
  m,
  style,
  className,
}: Pick<MeterProps, "now" | "trigger" | "m"> & {
  readonly account: PoolTimelineAccount;
  readonly poolWindow?: LimitPoolWindow | undefined;
  readonly seriesOverride?: number | undefined;
  readonly ariaLabel?: string | undefined;
  readonly style: CSSProperties;
  readonly className: string;
}) {
  const gt = useGT();
  const Trigger = trigger;
  const styleSeries =
    seriesOverride !== undefined ? seriesStyleByIndex(seriesOverride) : seriesStyle(account);
  return (
    <Trigger
      account={account}
      window={poolWindow}
      hover
      render={
        <button
          type="button"
          aria-label={
            ariaLabel ??
            gt`${{ account: accountName(account) }} resets in ${{ countdown: countdownText(account.resetAt! - now, m) }}`
          }
          className={cn(
            SERIES_CLASS,
            FOCUS,
            "absolute z-2 size-4.5 cursor-pointer rounded-full border-2 border-card bg-(--c) hover:brightness-110",
            className,
          )}
          style={{ ...styleSeries, ...style }}
        />
      }
    />
  );
}

function EdgeScale({
  timeline,
  vertical,
}: {
  readonly timeline: PoolTimeline;
  readonly vertical: boolean;
}) {
  const gt = useGT();
  const last = timeline.edges.length - 1;
  const hasUnavailable = timeline.unavailable.length > 0;
  const activeSpan = hasUnavailable ? timeline.activeFraction * 100 : 100;
  const errMid = hasUnavailable ? activeSpan + (100 - activeSpan) / 2 : 0;
  return (
    <>
      {timeline.edges.map((edge, index) => {
        const pos = (edge / 100) * activeSpan;
        return (
          <span
            key={edge}
            className={cn("absolute whitespace-nowrap", vertical ? "start-1.5" : "top-0.5")}
            style={
              vertical
                ? {
                    top: `${100 - pos}%`,
                    transform:
                      index === 0
                        ? "translateY(-100%)"
                        : index === last
                          ? "none"
                          : "translateY(-50%)",
                  }
                : {
                    left: `${pos}%`,
                    transform:
                      index === 0
                        ? "none"
                        : index === last
                          ? "translateX(-100%)"
                          : "translateX(-50%)",
                  }
            }
          >
            {percentText(edge)}
          </span>
        );
      })}
      {hasUnavailable ? (
        <span
          className={cn(
            "absolute font-medium whitespace-nowrap text-error-foreground",
            vertical ? "start-1.5" : "top-0.5",
          )}
          style={
            vertical
              ? { top: `${100 - errMid}%`, transform: "translateY(-50%)" }
              : { left: `${errMid}%`, transform: "translateX(-50%)" }
          }
        >
          {vertical ? gt`off` : gt`unavailable`}
        </span>
      ) : null}
    </>
  );
}

function HorizontalPoolBar({
  timeline,
  poolWindow,
  barWidth,
  trigger,
  slim = false,
  ariaLabel,
  className,
}: {
  readonly timeline: PoolTimeline;
  readonly poolWindow: LimitPoolWindow;
  readonly barWidth: number;
  readonly trigger: PoolTimelineTrigger;
  readonly slim?: boolean;
  readonly ariaLabel: string;
  readonly className: string;
}) {
  const hasUnavailable = timeline.unavailable.length > 0;
  const activeWidth = barWidth * timeline.activeFraction;
  const activeContent = (
    <>
      <UsedSegments
        timeline={timeline}
        poolWindow={poolWindow}
        trigger={trigger}
        vertical={false}
        slim={slim}
        fits={(account) =>
          labelWidth(percentText(account.usedPercent)) <= (account.used * activeWidth) / 100 - 2
        }
      />
      <FreeTrack timeline={timeline} poolWindow={poolWindow} trigger={trigger} vertical={false} />
    </>
  );
  return (
    <div role="img" aria-label={ariaLabel} className={className}>
      {hasUnavailable ? (
        <div
          className="flex h-full min-w-0 items-center gap-0.5"
          style={{ flex: `${timeline.accounts.length} 1 0` }}
        >
          {activeContent}
        </div>
      ) : (
        activeContent
      )}
      <UnavailableSegments
        accounts={timeline.unavailable}
        vertical={false}
        slim={slim}
        hasActive={timeline.accounts.length > 0}
        barSize={barWidth}
      />
    </div>
  );
}

function HorizontalSubBarRow({
  sub,
  barWidth,
  trigger,
}: {
  readonly sub: ProviderSubWindow;
  readonly barWidth: number;
  readonly trigger: PoolTimelineTrigger;
}) {
  const ariaLabel = useBarLabel(sub.timeline, sub.shortLabel);
  return (
    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2">
      <span className="truncate text-xs font-medium text-muted-foreground">{sub.shortLabel}</span>
      <HorizontalPoolBar
        timeline={sub.timeline}
        poolWindow={sub.window}
        barWidth={barWidth}
        trigger={trigger}
        slim
        ariaLabel={ariaLabel}
        className="flex h-[24px] items-center gap-0.5"
      />
    </div>
  );
}

function HorizontalMeter({
  timeline,
  poolWindow,
  subWindows,
  now,
  width,
  trigger,
  m,
}: MeterProps & { width: number }) {
  const gt = useGT();
  const barAriaLabel = useBarLabel(timeline);
  const hasSubs = subWindows.length > 0;
  const barWidth = hasSubs ? Math.max(120, width - 64) : width;
  const rows: number[] = [];
  const labels = timeline.accounts
    .filter((account) => account.resetX !== null)
    .map((account) => ({ account, x: account.resetX! * width }))
    .sort((left, right) => left.x - right.x)
    .map(({ account, x }) => {
      const text = countdownText(account.resetAt! - now, m);
      const w = labelWidth(text);
      // Near the right edge a label ends at its marker instead of starting there.
      const flip = x - 1 + w > width;
      const from = flip ? x + 1 - w : x - 1;
      let row = rows.findIndex((end) => end + 10 <= from);
      if (row < 0) row = rows.push(0) - 1;
      rows[row] = from + w;
      return { account, text, flip, row, from: Math.max(0, from) };
    });
  return (
    <div className="flex flex-col">
      <div className="relative" style={{ height: rows.length * 18 + 4 }} aria-hidden>
        {labels.map(({ account, text, flip, row, from }) => (
          <Fragment key={account.member.account.key}>
            <span
              className={cn(
                "absolute flex items-center text-xs leading-4.5 whitespace-nowrap text-foreground tabular-nums",
                flip ? "pe-2" : "ps-2",
              )}
              style={{ left: `${(100 * from) / width}%`, bottom: 4 + row * 18 }}
            >
              {text}
            </span>
            <span
              className={cn(SERIES_CLASS, "absolute bottom-0 -ms-px w-0.5 rounded-full bg-(--c)")}
              style={{
                ...seriesStyle(account),
                left: `${account.resetX! * 100}%`,
                height: 4 + row * 18 + 15,
              }}
            />
          </Fragment>
        ))}
      </div>
      <div className={cn("relative h-9 rounded-t", RULER_BG)}>
        {timeline.bands.map((band) => (
          <Fragment key={band.from}>
            {band.first ? null : (
              <span
                className="absolute top-0 h-full w-px bg-border"
                style={{ left: `${band.from * 100}%` }}
              />
            )}
            {(band.to - band.from) * width < 40 ? null : (
              <span
                className="absolute top-0.5 truncate text-center text-2xs leading-3.5 text-muted-foreground"
                style={{ left: `${band.from * 100}%`, width: `${(band.to - band.from) * 100}%` }}
              >
                {band.first
                  ? timeline.unit === "hour"
                    ? gt({ context: "start of the usage timeline" })`now`
                    : gt({ context: "first day of the usage timeline" })`today`
                  : timelineBandLabel(band, timeline.unit)}
              </span>
            )}
          </Fragment>
        ))}
        {labels.map(({ account }) => (
          <Fragment key={account.member.account.key}>
            <span
              aria-hidden
              className={cn(
                SERIES_CLASS,
                "absolute top-0 -ms-px h-[25px] w-0.5 rounded-full bg-(--c)",
              )}
              style={{ ...seriesStyle(account), left: `${account.resetX! * 100}%` }}
            />
            <ResetDot
              account={account}
              poolWindow={poolWindow}
              now={now}
              trigger={trigger}
              m={m}
              className="top-4 -ms-2.25"
              style={{ left: `${account.resetX! * 100}%` }}
            />
          </Fragment>
        ))}
      </div>
      {hasSubs ? (
        <div className="mt-[7px] mb-1.5 flex flex-col gap-3">
          <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2">
            <span className="truncate text-xs font-medium text-muted-foreground">
              {poolWindow.label}
            </span>
            <HorizontalPoolBar
              timeline={timeline}
              poolWindow={poolWindow}
              barWidth={barWidth}
              trigger={trigger}
              ariaLabel={barAriaLabel}
              className="flex h-[38px] items-center gap-0.5"
            />
          </div>
          {subWindows.map((sub) => (
            <HorizontalSubBarRow
              key={`${sub.window.kind}:${sub.window.id}`}
              sub={sub}
              barWidth={barWidth}
              trigger={trigger}
            />
          ))}
        </div>
      ) : (
        <HorizontalPoolBar
          timeline={timeline}
          poolWindow={poolWindow}
          barWidth={barWidth}
          trigger={trigger}
          ariaLabel={barAriaLabel}
          className="mt-[7px] mb-1 flex h-[38px] items-center gap-0.5"
        />
      )}
      <div
        className={cn(
          hasSubs ? "grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2" : "block",
          "text-2xs text-muted-foreground tabular-nums",
        )}
        aria-hidden
      >
        {hasSubs ? <span /> : null}
        <div className="relative h-4.5">
          <EdgeScale timeline={timeline} vertical={false} />
        </div>
      </div>
    </div>
  );
}

function VerticalPoolBar({
  timeline,
  poolWindow,
  height,
  trigger,
  slim = false,
  ariaLabel,
  className,
}: {
  readonly timeline: PoolTimeline;
  readonly poolWindow: LimitPoolWindow;
  readonly height: number;
  readonly trigger: PoolTimelineTrigger;
  readonly slim?: boolean;
  readonly ariaLabel: string;
  readonly className: string;
}) {
  const hasUnavailable = timeline.unavailable.length > 0;
  const activeHeight = height * timeline.activeFraction;
  const activeContent = (
    <>
      <UsedSegments
        timeline={timeline}
        poolWindow={poolWindow}
        trigger={trigger}
        vertical
        slim={slim}
        fits={(account) => (account.used * activeHeight) / 100 - 2 >= 16}
      />
      <FreeTrack timeline={timeline} poolWindow={poolWindow} trigger={trigger} vertical />
    </>
  );
  return (
    <div role="img" aria-label={ariaLabel} className={className} style={{ height }}>
      {hasUnavailable ? (
        <div
          className="flex w-full min-h-0 flex-col-reverse items-center gap-0.5"
          style={{ flex: `${timeline.accounts.length} 1 0` }}
        >
          {activeContent}
        </div>
      ) : (
        activeContent
      )}
      <UnavailableSegments
        accounts={timeline.unavailable}
        vertical
        slim={slim}
        hasActive={timeline.accounts.length > 0}
        barSize={height}
      />
    </div>
  );
}

function VerticalSubBarColumn({
  sub,
  height,
  trigger,
}: {
  readonly sub: ProviderSubWindow;
  readonly height: number;
  readonly trigger: PoolTimelineTrigger;
}) {
  const ariaLabel = useBarLabel(sub.timeline, sub.shortLabel);
  return (
    <VerticalPoolBar
      timeline={sub.timeline}
      poolWindow={sub.window}
      height={height}
      trigger={trigger}
      slim
      ariaLabel={ariaLabel}
      className="flex w-[30px] flex-col-reverse items-center gap-0.5"
    />
  );
}

/** The same meter turned a quarter, for narrow screens: now at the bottom, the bar filling up. */
function VerticalMeter({ timeline, poolWindow, subWindows, now, trigger, m }: MeterProps) {
  const gt = useGT();
  const barAriaLabel = useBarLabel(timeline);
  const height = VERTICAL_HEIGHT_PX;
  const yOf = (x: number) => (1 - x) * height;
  const Trigger = trigger;
  // Labels sit beside their reset; ones that would overlap move apart and keep a line to it.
  const placed = timeline.accounts
    .filter((account) => account.resetX !== null)
    .map((account) => ({ account, y: yOf(account.resetX!), top: 0 }))
    .sort((left, right) => left.y - right.y);
  let bottom = Number.NEGATIVE_INFINITY;
  for (const entry of placed) {
    entry.top = Math.max(entry.y - LABEL_HEIGHT_PX / 2, bottom + 6, 0);
    bottom = entry.top + LABEL_HEIGHT_PX;
  }
  let limit = height;
  for (const entry of [...placed].reverse()) {
    if (entry.top + LABEL_HEIGHT_PX > limit) entry.top = Math.max(0, limit - LABEL_HEIGHT_PX);
    limit = entry.top - 6;
  }
  const barsWidth = 40 + subWindows.length * 42;
  return (
    <div className="grid" style={{ gridTemplateColumns: `minmax(0,1fr) 56px ${barsWidth}px 42px` }}>
      <span className="col-start-2 row-start-1 text-center text-2xs leading-4 text-muted-foreground">
        {timelineSpanText(timeline.span, m)}
      </span>
      {subWindows.length > 0 ? (
        <div className="col-start-3 row-start-1 ms-[3px] flex items-end gap-3 text-2xs leading-4 text-muted-foreground">
          <span className="w-[37px] truncate text-center">{poolWindow.label}</span>
          {subWindows.map((sub) => (
            <span
              key={`${sub.window.kind}:${sub.window.id}`}
              className="w-[30px] truncate text-center"
            >
              {sub.shortLabel}
            </span>
          ))}
        </div>
      ) : null}
      <div className="relative col-start-1 row-start-2" style={{ height }}>
        {placed.map(({ account, y, top }) => {
          const middle = top + LABEL_HEIGHT_PX / 2;
          return (
            <Fragment key={account.member.account.key}>
              <Trigger
                account={account}
                window={poolWindow}
                hover
                render={
                  <button
                    type="button"
                    className={cn(
                      FOCUS,
                      "absolute start-0 end-2.5 flex cursor-pointer flex-col items-end text-end text-xs leading-3.75",
                    )}
                    style={{ top, height: LABEL_HEIGHT_PX }}
                  />
                }
              >
                <span className="max-w-full truncate font-semibold text-foreground">
                  {compactAccountName(accountName(account))}
                </span>
                <span className="flex flex-wrap items-center justify-end gap-x-1.5 text-muted-foreground tabular-nums">
                  {countdownText(account.resetAt! - now, m)}
                  {account.newSessions ? <NewSessionsChip /> : null}
                </span>
              </Trigger>
              <span
                aria-hidden
                className={cn(SERIES_CLASS, "absolute end-0 w-[3px] rounded-full bg-(--c)")}
                style={{
                  ...seriesStyle(account),
                  top: Math.min(middle, y) - 1,
                  height: Math.abs(middle - y) + 2,
                }}
              />
            </Fragment>
          );
        })}
      </div>
      <div
        className={cn("relative col-start-2 row-start-2 rounded-s", RULER_BG)}
        style={{ height }}
      >
        {timeline.bands.map((band) => {
          const bandHeight = (band.to - band.from) * height;
          return (
            <Fragment key={band.from}>
              {band.first ? null : (
                <span
                  className="absolute inset-x-0 h-px bg-border"
                  style={{ top: yOf(band.from) }}
                />
              )}
              {bandHeight < 16 ? null : (
                <span
                  className="absolute start-0 end-[18px] z-1 flex items-center justify-center overflow-hidden text-2xs whitespace-nowrap text-muted-foreground"
                  style={{ top: yOf(band.to), height: bandHeight }}
                >
                  <span className="bg-card">
                    <span className={cn("block px-0.5", RULER_BG)}>
                      {timelineBandLabel(band, timeline.unit)}
                    </span>
                  </span>
                </span>
              )}
            </Fragment>
          );
        })}
        {placed.map(({ account, y }) => (
          <Fragment key={account.member.account.key}>
            <span
              aria-hidden
              className="absolute start-0 end-4 border-t border-dotted border-muted-foreground opacity-60"
              style={{ top: y }}
            />
            <ResetDot
              account={account}
              poolWindow={poolWindow}
              now={now}
              trigger={trigger}
              m={m}
              className="end-0 -mt-2.25"
              style={{ top: y }}
            />
          </Fragment>
        ))}
      </div>
      <div className="col-start-3 row-start-2 ms-[3px] flex gap-3" style={{ height }}>
        <VerticalPoolBar
          timeline={timeline}
          poolWindow={poolWindow}
          height={height}
          trigger={trigger}
          ariaLabel={barAriaLabel}
          className="flex w-[37px] flex-col-reverse items-center gap-0.5"
        />
        {subWindows.map((sub) => (
          <VerticalSubBarColumn
            key={`${sub.window.kind}:${sub.window.id}`}
            sub={sub}
            height={height}
            trigger={trigger}
          />
        ))}
      </div>
      <div
        className="relative col-start-4 row-start-2 text-2xs text-muted-foreground tabular-nums"
        style={{ height }}
        aria-hidden
      >
        <EdgeScale timeline={timeline} vertical />
      </div>
      <span className="col-start-2 row-start-3 text-center text-2xs leading-4 text-muted-foreground">
        {gt({ context: "start of the usage timeline" })`now`}
      </span>
    </div>
  );
}

function NewSessionsChip() {
  const gt = useGT();
  return (
    <span
      className={cn(
        "rounded-full px-2 text-2xs leading-4 whitespace-nowrap text-foreground",
        TRACK_BG,
      )}
    >
      {gt({ context: "the account a hub sends new sessions to" })`new sessions`}
    </span>
  );
}

/** Every account in a line: name, plan, use (and scoped sub-uses), when it resets. Collapsed by default. */
function AccountList({ timeline, poolWindow, subWindows, now, trigger, m }: MeterProps) {
  const gt = useGT();
  const Trigger = trigger;
  const subMaps = subWindows.map((sub) => ({
    sub,
    byKey: new Map(
      sub.timeline.accounts.map((entry) => [entry.member.account.key, entry] as const),
    ),
  }));
  const hasSubs = subMaps.length > 0;
  return (
    <Collapsible defaultOpen={timeline.unavailable.length > 0}>
      <CollapsibleTrigger className="group flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ChevronRightIcon
          className="size-4 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none"
          aria-hidden
        />
        <T>Per account</T>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div
          className={cn(
            "grid grid-cols-1 gap-y-1 pt-3 text-xs sm:gap-x-5",
            hasSubs
              ? "sm:grid-cols-[repeat(4,max-content)_repeat(var(--sub-cols),max-content)_minmax(0,1fr)]"
              : "sm:grid-cols-[repeat(4,max-content)_minmax(0,1fr)]",
          )}
          style={hasSubs ? ({ "--sub-cols": subMaps.length } as CSSProperties) : undefined}
        >
          {hasSubs ? (
            <div className="hidden pb-1 text-2xs font-medium text-muted-foreground uppercase sm:col-span-full sm:grid sm:grid-cols-subgrid">
              <span>
                <T>Account</T>
              </span>
              <span>
                <T context="subscription plan">Plan</T>
              </span>
              <span className="text-end">{poolWindow.label}</span>
              {subMaps.map(({ sub }) => (
                <span key={`${sub.window.kind}:${sub.window.id}`} className="text-end">
                  {sub.shortLabel}
                </span>
              ))}
              <span>
                <T context="when the usage window resets">Resets</T>
              </span>
              <span />
            </div>
          ) : null}
          {timeline.accounts.map((account) => {
            const credits = account.member.account.limits.resetCredits?.availableCount ?? 0;
            return (
              <Trigger
                key={account.member.account.key}
                account={account}
                window={poolWindow}
                hover={false}
                render={
                  <button
                    type="button"
                    className={cn(
                      FOCUS,
                      "flex min-w-0 cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 rounded-sm py-0.5 text-start hover:bg-accent/50 sm:col-span-full sm:grid sm:grid-cols-subgrid",
                    )}
                  />
                }
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn(SERIES_CLASS, "size-2.5 shrink-0 rounded-xs bg-(--c)")}
                    style={seriesStyle(account)}
                  />
                  <span className="truncate font-semibold text-foreground">
                    {accountName(account)}
                  </span>
                </span>
                <span className="text-muted-foreground">{account.member.account.plan ?? ""}</span>
                <span className="text-muted-foreground tabular-nums sm:text-end">
                  {hasSubs ? (
                    <>
                      <span className="sm:hidden">{poolWindow.label} </span>
                      {percentText(account.usedPercent)}
                    </>
                  ) : (
                    gt`${{ used: Math.round(account.usedPercent) }}% used`
                  )}
                </span>
                {subMaps.map(({ sub, byKey }) => {
                  const subAccount = byKey.get(account.member.account.key);
                  return (
                    <span
                      key={`${sub.window.kind}:${sub.window.id}`}
                      className="text-muted-foreground tabular-nums sm:text-end"
                    >
                      <span className="sm:hidden">{sub.shortLabel} </span>
                      {subAccount ? percentText(subAccount.usedPercent) : "-"}
                    </span>
                  );
                })}
                <span className="text-muted-foreground tabular-nums">
                  {account.resetAt === null
                    ? gt`reset unknown`
                    : gt({ context: "when a usage window resets" })`resets ${{
                        when: resetTimeText(account.resetAt, now, undefined, m),
                      }}`}
                </span>
                <span className="flex items-center gap-2">
                  {account.newSessions ? <NewSessionsChip /> : null}
                  {credits ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
                      <TicketIcon className="size-3" aria-hidden />
                      {credits}
                      <span className="sr-only">
                        {gt`${plural(
                          { count: credits },
                          {
                            one: part`${{ count: credits }} reset credit banked`,
                            other: part`${{ count: credits }} reset credits banked`,
                          },
                        )}`}
                      </span>
                    </span>
                  ) : null}
                </span>
              </Trigger>
            );
          })}
          {timeline.unavailable.map((account) => {
            const statusText =
              account.kind === "loginExpired" ? gt`login expired` : gt`unavailable`;
            return (
              <div
                key={account.key}
                className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-sm py-0.5 text-start sm:col-span-full sm:grid sm:grid-cols-subgrid"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn(SERIES_CLASS, "size-2.5 shrink-0 rounded-xs bg-(--c)")}
                    style={seriesStyleByIndex(account.series)}
                  />
                  <span className="truncate font-semibold text-foreground">{account.name}</span>
                </span>
                <span className="text-muted-foreground">{account.plan ?? ""}</span>
                <span className="sm:text-end">
                  <span className="inline-flex items-center gap-1 rounded-full bg-error-surface px-2 py-0.5 font-medium whitespace-nowrap text-error-foreground">
                    <AlertTriangleIcon className="size-3 shrink-0 text-error" aria-hidden />
                    {statusText}
                  </span>
                </span>
                {subMaps.map(({ sub }) => (
                  <span
                    key={`${sub.window.kind}:${sub.window.id}`}
                    className="text-muted-foreground sm:text-end"
                  >
                    –
                  </span>
                ))}
                <span className="text-muted-foreground">
                  {account.kind === "loginExpired"
                    ? gt`sign in again on ${{ source: account.sourceLabel }}`
                    : account.sourceLabel}
                </span>
                <span />
              </div>
            );
          })}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/**
 * Storefront Code (fork): one card for a provider with multiple model-group buckets (e.g.
 * Antigravity Gemini + Claude & GPT): one shared weekly timeline ruler above compact rows that
 * pair each bucket's weekly bar with an inline 5-hour gauge.
 */
export function BucketedUsageCard({
  layout,
  now,
  trigger,
}: {
  readonly layout: Extract<ProviderUsageLayout, { readonly kind: "buckets" }>;
  readonly now: number;
  readonly trigger: PoolTimelineTrigger;
}) {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const width = useWidth(box);
  const m = useMessages();
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/60 bg-card p-4">
      <div ref={setBox} className="min-w-0">
        {width > 0 ? (
          <BucketTimelineRuler layout={layout} now={now} width={width} trigger={trigger} m={m} />
        ) : null}
      </div>
      <div className="flex flex-col gap-2.5">
        {layout.buckets.map((bucket) => (
          <BucketRow
            key={bucket.id}
            bucket={bucket}
            multiAccount={layout.multiAccount}
            barWidth={Math.max(120, width - 24)}
            now={now}
            trigger={trigger}
            m={m}
          />
        ))}
      </div>
    </div>
  );
}

function BucketTimelineRuler({
  layout,
  now,
  width,
  trigger,
  m,
}: {
  readonly layout: Extract<ProviderUsageLayout, { readonly kind: "buckets" }>;
  readonly now: number;
  readonly width: number;
  readonly trigger: PoolTimelineTrigger;
  readonly m: Messages;
}) {
  const gt = useGT();
  const rows: number[] = [];
  const labels = layout.pins
    .map((pin) => ({ pin, x: pin.resetX * width }))
    .sort((left, right) => left.x - right.x)
    .map(({ pin, x }) => {
      const countdown = countdownText(pin.resetAt - now, m);
      const w = labelWidth(`${countdown} ${pin.label}`);
      const flip = x - 1 + w > width;
      const from = flip ? x + 1 - w : x - 1;
      let row = rows.findIndex((end) => end + 10 <= from);
      if (row < 0) row = rows.push(0) - 1;
      rows[row] = from + w;
      return { pin, countdown, flip, row, from: Math.max(0, from) };
    });
  return (
    <div className="flex flex-col">
      {labels.length > 0 ? (
        <div className="relative" style={{ height: rows.length * 18 + 4 }} aria-hidden>
          {labels.map(({ pin, countdown, flip, row, from }) => (
            <Fragment key={pin.key}>
              <span
                className={cn(
                  "absolute flex items-center gap-1.5 text-xs leading-4.5 whitespace-nowrap text-foreground tabular-nums",
                  flip ? "pe-2" : "ps-2",
                )}
                style={{ left: `${(100 * from) / width}%`, bottom: 4 + row * 18 }}
              >
                <span>{countdown}</span>
                <span className="text-2xs text-muted-foreground">{pin.label}</span>
              </span>
              <span
                className={cn(SERIES_CLASS, "absolute bottom-0 -ms-px w-0.5 rounded-full bg-(--c)")}
                style={{
                  ...seriesStyleByIndex(pin.series),
                  left: `${pin.resetX * 100}%`,
                  height: 4 + row * 18 + 15,
                }}
              />
            </Fragment>
          ))}
        </div>
      ) : null}
      <div className={cn("relative h-9 rounded", RULER_BG)}>
        {layout.bands.map((band) => (
          <Fragment key={band.from}>
            {band.first ? null : (
              <span
                className="absolute top-0 h-full w-px bg-border"
                style={{ left: `${band.from * 100}%` }}
              />
            )}
            {(band.to - band.from) * width < 38 ? null : (
              <span
                className="absolute top-0.5 truncate text-center text-2xs leading-3.5 text-muted-foreground"
                style={{ left: `${band.from * 100}%`, width: `${(band.to - band.from) * 100}%` }}
              >
                {band.first
                  ? layout.unit === "hour"
                    ? gt({ context: "start of the usage timeline" })`now`
                    : gt({ context: "first day of the usage timeline" })`today`
                  : timelineBandLabel(band, layout.unit)}
              </span>
            )}
          </Fragment>
        ))}
        {labels.map(({ pin, countdown }) => (
          <Fragment key={pin.key}>
            <span
              aria-hidden
              className={cn(
                SERIES_CLASS,
                "absolute top-0 -ms-px h-[25px] w-0.5 rounded-full bg-(--c)",
              )}
              style={{ ...seriesStyleByIndex(pin.series), left: `${pin.resetX * 100}%` }}
            />
            <ResetDot
              account={pin.account}
              poolWindow={pin.window}
              seriesOverride={pin.series}
              ariaLabel={gt`${{ account: pin.label }} resets in ${{ countdown }}`}
              now={now}
              trigger={trigger}
              m={m}
              className="top-4 -ms-2.25"
              style={{ left: `${pin.resetX * 100}%` }}
            />
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function BucketRow({
  bucket,
  multiAccount,
  barWidth,
  now,
  trigger,
  m,
}: {
  readonly bucket: ProviderBucket;
  readonly multiAccount: boolean;
  readonly barWidth: number;
  readonly now: number;
  readonly trigger: PoolTimelineTrigger;
  readonly m: Messages;
}) {
  const gt = useGT();
  const Trigger = trigger;
  const weekly = bucket.weekly;
  const session = bucket.session;
  const weeklyAccount = weekly?.timeline.accounts[0];
  const sessionAccount = session?.timeline.accounts[0];
  const expiring = weekly?.timeline.expiring ?? null;
  const weeklyUsed = weekly?.timeline.usedPercent ?? 0;
  const weeklyResetAt = weeklyAccount?.resetAt ?? null;
  const sessionUsed = session?.timeline.usedPercent ?? 0;
  const sessionResetAt = sessionAccount?.resetAt ?? null;
  const colorStyle = seriesStyleByIndex(bucket.series);

  return (
    <div className={cn("flex flex-col gap-2 rounded-md border border-border/60 p-3", RULER_BG)}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto_11.5rem]">
        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
          <span
            aria-hidden
            className={cn(SERIES_CLASS, "size-2.5 shrink-0 rounded-xs bg-(--c)")}
            style={colorStyle}
          />
          <span className="truncate">{bucket.label}</span>
        </span>
        {weekly ? (
          <span className="flex items-baseline justify-end gap-1.5 tabular-nums">
            <span className="text-lg leading-none font-semibold text-foreground">
              {weeklyUsed}%
            </span>
            <span className="hidden text-2xs whitespace-nowrap text-muted-foreground sm:inline">
              {weeklyResetAt === null
                ? gt`weekly · reset unknown`
                : gt({ context: "when a weekly bucket resets" })`weekly · resets ${{
                    when: resetTimeText(weeklyResetAt, now, undefined, m),
                  }}`}
            </span>
          </span>
        ) : (
          <span />
        )}
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
          {weekly ? (
            <span className="text-2xs whitespace-nowrap text-muted-foreground tabular-nums sm:hidden">
              {weeklyResetAt === null
                ? gt`weekly · reset unknown`
                : gt({ context: "when a weekly bucket resets" })`weekly · resets ${{
                    when: resetTimeText(weeklyResetAt, now, undefined, m),
                  }}`}
            </span>
          ) : null}
          {session && sessionAccount ? (
            <Trigger
              account={sessionAccount}
              window={session.window}
              hover
              render={
                <button
                  type="button"
                  aria-label={gt`${{ bucket: bucket.label }} 5-hour: ${{ used: sessionUsed }}% used`}
                  className={cn(
                    FOCUS,
                    "flex cursor-pointer items-center justify-between gap-2 rounded-full border border-border/60 bg-card px-2.5 py-0.5 text-2xs text-muted-foreground tabular-nums hover:border-border sm:w-full",
                  )}
                />
              }
            >
              <span className="flex items-center gap-1.5">
                <span>5h</span>
                <span className={cn("h-1.5 w-8 overflow-hidden rounded-full", TRACK_BG)}>
                  <span
                    className={cn(SERIES_CLASS, "block h-full rounded-full bg-(--c)")}
                    style={{
                      ...colorStyle,
                      width: sessionUsed > 0 ? `${Math.max(6, sessionUsed)}%` : "0%",
                    }}
                  />
                </span>
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-semibold text-foreground">{sessionUsed}%</strong>
                {sessionResetAt !== null ? ` · ${countdownText(sessionResetAt - now, m)}` : ""}
              </span>
            </Trigger>
          ) : null}
        </div>
      </div>

      {weekly ? (
        multiAccount ? (
          <div
            role="img"
            aria-label={gt`${{ bucket: bucket.label }}: ${{ used: weeklyUsed }}% used`}
            className="flex h-6 items-center gap-0.5"
          >
            <UsedSegments
              timeline={weekly.timeline}
              poolWindow={weekly.window}
              trigger={trigger}
              vertical={false}
              slim
              fits={(account) =>
                labelWidth(percentText(account.usedPercent)) <= (account.used * barWidth) / 100 - 2
              }
            />
            <FreeTrack
              timeline={weekly.timeline}
              poolWindow={weekly.window}
              trigger={trigger}
              vertical={false}
            />
          </div>
        ) : weeklyAccount ? (
          <Trigger
            account={weeklyAccount}
            window={weekly.window}
            hover
            render={
              <button
                type="button"
                aria-label={gt`${{ bucket: bucket.label }}: ${{ used: weeklyUsed }}% used`}
                className={cn(
                  FOCUS,
                  "relative flex h-5.5 w-full cursor-pointer items-center overflow-hidden rounded hover:brightness-110",
                  TRACK_BG,
                )}
              />
            }
          >
            {weeklyUsed > 0 ? (
              <span
                className={cn(
                  SERIES_CLASS,
                  "flex h-full items-center justify-center rounded bg-(--c) text-2xs font-semibold tabular-nums",
                )}
                style={{
                  ...colorStyle,
                  width: `${Math.min(100, weeklyUsed)}%`,
                  minWidth: 2,
                  color: POOL_SERIES_INK,
                  ...(weeklyUsed >= 100 ? { backgroundImage: HATCH } : {}),
                }}
              >
                {labelWidth(percentText(weeklyUsed)) <= (weeklyUsed * barWidth) / 100
                  ? percentText(weeklyUsed)
                  : null}
              </span>
            ) : null}
            <span
              aria-hidden
              className={cn(SERIES_CLASS, "absolute inset-x-0 bottom-0 h-0.5 bg-(--c) opacity-50")}
              style={colorStyle}
            />
          </Trigger>
        ) : null
      ) : null}

      {expiring ? (
        <span className="flex items-center gap-1.5 text-xs font-medium text-foreground tabular-nums">
          <AlertTriangleIcon className="size-3.5 shrink-0 text-warning" aria-hidden />
          {gt`Resets in ${{ countdown: countdownText(expiring.account.resetAt! - now, m) }} with ${{ left: expiring.leftPercent }}% still unused`}
        </span>
      ) : null}
    </div>
  );
}

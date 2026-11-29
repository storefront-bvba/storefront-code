// Storefront Code (fork): a pooled limit drawn as the Expiring First status page draws it (Wouter,
// 2026-11-29): a timeline from now to the end of the window with each account's reset on it, above
// one bar where each account fills its share of the pool with what it used. Always reads as used.
import type { LimitPoolWindow } from "@t3tools/shared/usageLimits";
import {
  compactAccountName,
  countdownText,
  POOL_SERIES_COLORS,
  POOL_SERIES_INK,
  poolTimeline,
  type PoolTimeline,
  type PoolTimelineAccount,
  resetTimeText,
  timelineBandLabel,
  timelineSpanText,
} from "@t3tools/shared/usageLimitsDisplay";
import { T, useGT, useMessages } from "gt-react";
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
  readonly render: ReactElement;
  readonly hover: boolean;
  readonly children?: ReactNode;
}>;

type Gt = ReturnType<typeof useGT>;
type Messages = ReturnType<typeof useMessages>;

const VERTICAL_BELOW_PX = 560;
const VERTICAL_HEIGHT_PX = 360;
const LABEL_HEIGHT_PX = 32;
const HATCH =
  "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.2) 0 5px, transparent 5px 11px)";
// `muted` is too faint in the light theme. The card is `bg-card`, so a day name on `bg-card` under
// RULER_BG matches the ruler exactly and hides the dotted line behind it.
const RULER_BG = "bg-foreground/5";
const TRACK_BG = "bg-foreground/8";
// The account's color as `--c`, the dark step under the dark theme.
const SERIES_CLASS = "[--c:var(--c-l)] dark:[--c:var(--c-d)]";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

const seriesStyle = (account: PoolTimelineAccount) =>
  ({
    "--c-l": POOL_SERIES_COLORS.light[account.series],
    "--c-d": POOL_SERIES_COLORS.dark[account.series],
  }) as CSSProperties;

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
  now,
  label,
  description,
  trigger,
}: {
  readonly pool: LimitPoolWindow;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
  readonly trigger: PoolTimelineTrigger;
}) {
  const timeline = poolTimeline(pool, now);
  const [box, setBox] = useState<HTMLElement | null>(null);
  const width = useWidth(box);
  const gt = useGT();
  const m = useMessages();
  const { afterNextReset, expiring } = timeline;
  const meter = { timeline, now, trigger, gt, m };
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/60 bg-card p-4">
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
              <T context="used usage percentage">used</T>
            </span>
          </span>
          {afterNextReset ? (
            <span className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                {afterNextReset.usedPercent}%
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {gt("in {countdown}", {
                  countdown: countdownText(afterNextReset.at - now, m),
                  $context: "how much of the pool is used once its next reset has happened",
                })}
              </span>
            </span>
          ) : null}
        </div>
        {expiring ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <AlertTriangleIcon className="size-4 shrink-0 text-warning" aria-hidden />
            {gt("{account} resets in {countdown} with {left}% still unused", {
              account: compactAccountName(accountName(expiring.account)),
              countdown: countdownText(expiring.account.resetAt! - now, m),
              left: expiring.leftPercent,
            })}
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

interface MeterProps {
  readonly timeline: PoolTimeline;
  readonly now: number;
  readonly trigger: PoolTimelineTrigger;
  readonly gt: Gt;
  readonly m: Messages;
}

function barLabel(timeline: PoolTimeline, gt: Gt) {
  return gt("Pool {used}% used: {accounts}", {
    used: timeline.usedPercent,
    accounts: timeline.accounts
      .map((account) => `${accountName(account)} ${percentText(account.usedPercent)}`)
      .join(", "),
  });
}

function UsedSegments({
  timeline,
  trigger,
  gt,
  vertical,
  fits,
}: Pick<MeterProps, "timeline" | "trigger" | "gt"> & {
  readonly vertical: boolean;
  /** Whether the account's own percentage fits inside its segment. */
  readonly fits: (account: PoolTimelineAccount) => boolean;
}) {
  const Trigger = trigger;
  return timeline.accounts.map((account) => {
    if (account.used <= 0) return null;
    const size = `calc(${account.used}% - 2px)`;
    return (
      <Trigger
        key={account.member.account.key}
        account={account}
        hover
        render={
          <button
            type="button"
            aria-label={gt("{account}: {used}% used", {
              account: accountName(account),
              used: Math.round(account.usedPercent),
            })}
            className={cn(
              SERIES_CLASS,
              FOCUS,
              "relative flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded bg-(--c) hover:brightness-110",
              vertical ? "min-h-0.5" : "min-w-0.5",
              // The account taking new sessions stands out of the bar.
              account.newSessions
                ? cn("shadow-md", vertical ? "w-[calc(100%+10px)]" : "h-[calc(100%+10px)]")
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
            className="pointer-events-none text-xs font-semibold whitespace-nowrap tabular-nums"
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
  trigger,
  gt,
  vertical,
}: Pick<MeterProps, "timeline" | "trigger" | "gt"> & { readonly vertical: boolean }) {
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
            hover
            render={
              <button
                type="button"
                aria-label={gt("{account}: {left}% left", {
                  account: accountName(account),
                  left: Math.round(100 - account.usedPercent),
                })}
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
  now,
  trigger,
  gt,
  m,
  style,
  className,
}: Pick<MeterProps, "now" | "trigger" | "gt" | "m"> & {
  readonly account: PoolTimelineAccount;
  readonly style: CSSProperties;
  readonly className: string;
}) {
  const Trigger = trigger;
  return (
    <Trigger
      account={account}
      hover
      render={
        <button
          type="button"
          aria-label={gt("{account} resets in {countdown}", {
            account: accountName(account),
            countdown: countdownText(account.resetAt! - now, m),
          })}
          className={cn(
            SERIES_CLASS,
            FOCUS,
            "absolute z-2 size-4.5 cursor-pointer rounded-full border-2 border-card bg-(--c) hover:brightness-110",
            className,
          )}
          style={{ ...seriesStyle(account), ...style }}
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
  const last = timeline.edges.length - 1;
  return timeline.edges.map((edge, index) => (
    <span
      key={edge}
      className={cn("absolute whitespace-nowrap", vertical ? "start-1.5" : "top-0.5")}
      style={
        vertical
          ? {
              top: `${100 - edge}%`,
              transform:
                index === 0 ? "translateY(-100%)" : index === last ? "none" : "translateY(-50%)",
            }
          : {
              left: `${edge}%`,
              transform:
                index === 0 ? "none" : index === last ? "translateX(-100%)" : "translateX(-50%)",
            }
      }
    >
      {percentText(edge)}
    </span>
  ));
}

function HorizontalMeter({ timeline, now, width, trigger, gt, m }: MeterProps & { width: number }) {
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
                    ? gt("now", { $context: "start of the usage timeline" })
                    : gt("today", { $context: "first day of the usage timeline" })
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
              now={now}
              trigger={trigger}
              gt={gt}
              m={m}
              className="top-4 -ms-2.25"
              style={{ left: `${account.resetX! * 100}%` }}
            />
          </Fragment>
        ))}
      </div>
      <div
        role="img"
        aria-label={barLabel(timeline, gt)}
        className="mt-[7px] mb-1 flex h-[38px] items-center gap-0.5"
      >
        <UsedSegments
          timeline={timeline}
          trigger={trigger}
          gt={gt}
          vertical={false}
          fits={(account) =>
            labelWidth(percentText(account.usedPercent)) <= (account.used * width) / 100 - 2
          }
        />
        <FreeTrack timeline={timeline} trigger={trigger} gt={gt} vertical={false} />
      </div>
      <div className="relative h-4.5 text-2xs text-muted-foreground tabular-nums" aria-hidden>
        <EdgeScale timeline={timeline} vertical={false} />
      </div>
    </div>
  );
}

/** The same meter turned a quarter, for narrow screens: now at the bottom, the bar filling up. */
function VerticalMeter({ timeline, now, trigger, gt, m }: MeterProps) {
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
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_56px_40px_42px]">
      <span className="col-start-2 row-start-1 text-center text-2xs leading-4 text-muted-foreground">
        {timelineSpanText(timeline.span, m)}
      </span>
      <div className="relative col-start-1 row-start-2" style={{ height }}>
        {placed.map(({ account, y, top }) => {
          const middle = top + LABEL_HEIGHT_PX / 2;
          return (
            <Fragment key={account.member.account.key}>
              <Trigger
                account={account}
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
                  {account.newSessions ? <NewSessionsChip gt={gt} /> : null}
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
              now={now}
              trigger={trigger}
              gt={gt}
              m={m}
              className="end-0 -mt-2.25"
              style={{ top: y }}
            />
          </Fragment>
        ))}
      </div>
      <div
        role="img"
        aria-label={barLabel(timeline, gt)}
        className="col-start-3 row-start-2 ms-[3px] flex flex-col-reverse items-center gap-0.5"
        style={{ height }}
      >
        <UsedSegments
          timeline={timeline}
          trigger={trigger}
          gt={gt}
          vertical
          fits={(account) => (account.used * height) / 100 - 2 >= 16}
        />
        <FreeTrack timeline={timeline} trigger={trigger} gt={gt} vertical />
      </div>
      <div
        className="relative col-start-4 row-start-2 text-2xs text-muted-foreground tabular-nums"
        style={{ height }}
        aria-hidden
      >
        <EdgeScale timeline={timeline} vertical />
      </div>
      <span className="col-start-2 row-start-3 text-center text-2xs leading-4 text-muted-foreground">
        {gt("now", { $context: "start of the usage timeline" })}
      </span>
    </div>
  );
}

function NewSessionsChip({ gt }: { readonly gt: Gt }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 text-2xs leading-4 whitespace-nowrap text-foreground",
        TRACK_BG,
      )}
    >
      {gt("new sessions", { $context: "the account a hub sends new sessions to" })}
    </span>
  );
}

/** Every account in a line: name, plan, use, when it resets. Collapsed, as on the status page. */
function AccountList({ timeline, now, trigger, gt, m }: MeterProps) {
  const Trigger = trigger;
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ChevronRightIcon
          className="size-4 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none"
          aria-hidden
        />
        <T>Per account</T>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="grid grid-cols-1 gap-y-1 pt-3 text-xs sm:grid-cols-[repeat(4,max-content)_minmax(0,1fr)] sm:gap-x-5">
          {timeline.accounts.map((account) => {
            const credits = account.member.account.limits.resetCredits?.availableCount ?? 0;
            return (
              <Trigger
                key={account.member.account.key}
                account={account}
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
                  {gt("{used}% used", { used: Math.round(account.usedPercent) })}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {account.resetAt === null
                    ? gt("reset unknown")
                    : gt("resets {when}", {
                        when: resetTimeText(account.resetAt, now, undefined, m),
                        $context: "when a usage window resets",
                      })}
                </span>
                <span className="flex items-center gap-2">
                  {account.newSessions ? <NewSessionsChip gt={gt} /> : null}
                  {credits ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
                      <TicketIcon className="size-3" aria-hidden />
                      {credits}
                      <span className="sr-only">
                        {gt(
                          "{count, plural, one {{count} reset credit banked} other {{count} reset credits banked}}",
                          { count: credits },
                        )}
                      </span>
                    </span>
                  ) : null}
                </span>
              </Trigger>
            );
          })}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

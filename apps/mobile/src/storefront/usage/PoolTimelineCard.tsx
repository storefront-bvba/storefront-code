// Storefront Code (fork): unified per-provider usage cards drawn with the Expiring First meter
// on mobile (Wouter, 2026-11-29 / 2026-12-09): Claude combines Weekly + scoped Fable in one card;
// Antigravity combines Gemini (first) and Claude & GPT Weekly + inline 5-hour gauges in one card.
import type { LimitAccount, LimitPoolWindow } from "@t3tools/shared/usageLimits";
import { providerClients } from "@t3tools/client-runtime/provider-clients";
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
import { T, useGT, useMessages } from "gt-react-native";
import { Fragment, useId, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Defs, Line, Path, Pattern, Rect, Svg } from "react-native-svg";
import { useResolveClassNames } from "uniwind";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";

type Messages = ReturnType<typeof useMessages>;

const RULER_WIDTH = 56;
const BAR_WIDTH = 40;
const SUB_BAR_WIDTH = 24;
const SUB_BAR_GAP = 10;
const SCALE_WIDTH = 42;
const LABEL_HEIGHT = 34;
const DOT = 14;

function accountName(account: PoolTimelineAccount): string {
  const { displayName, email, driver } = account.member.account;
  return displayName ?? email ?? providerClients.get(driver)?.label ?? String(driver);
}

const percentText = (value: number) => `${Math.round(value)}%`;

export function PoolTimelineCard({
  pool,
  colorAccounts,
  unavailableAccounts = [],
  subWindows = [],
  now,
  label,
  description,
  onOpenAccount,
}: {
  readonly pool: LimitPoolWindow;
  readonly colorAccounts?: readonly LimitAccount[] | undefined;
  readonly unavailableAccounts?: readonly PoolUnavailableAccount[] | undefined;
  readonly subWindows?: readonly ProviderSubWindow[] | undefined;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
  readonly onOpenAccount: (account: LimitAccount, window?: LimitPoolWindow) => void;
}) {
  const timeline = poolTimeline(pool, now, colorAccounts, unavailableAccounts);
  const scheme = useAppearancePreferences().themeAppearance;
  const colorBySeries = (series: number): string =>
    POOL_SERIES_COLORS[scheme][series] ?? POOL_SERIES_COLORS[scheme][0];
  const colorOf = (account: PoolTimelineAccount): string => colorBySeries(account.series);
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(timeline.unavailable.length > 0);
  const { afterNextReset, expiring, unavailable } = timeline;
  const totalPoolAccounts = timeline.accounts.length + unavailable.length;
  const subMaps = subWindows.map((sub) => ({
    sub,
    byKey: new Map(
      sub.timeline.accounts.map((entry) => [entry.member.account.key, entry] as const),
    ),
  }));
  return (
    <View className="gap-4 rounded-[24px] border-continuous bg-grouped-card p-4">
      <View className="gap-2">
        <View className="flex-row flex-wrap items-end gap-x-5 gap-y-2">
          <View className="gap-1">
            {label !== null ? (
              <Text className="text-sm font-t3-medium text-foreground">{label ?? pool.label}</Text>
            ) : null}
            <View className="flex-row flex-wrap items-baseline gap-x-5 gap-y-1">
              <View className="flex-row items-baseline gap-1.5">
                <Text className="text-5xl font-t3-bold tabular-nums text-foreground">
                  {timeline.usedPercent}%
                </Text>
                <Text className="text-sm text-foreground-muted">
                  {unavailable.length > 0 ? (
                    gt({
                      context: "used usage percentage with active account count",
                    })`used (${{ active: timeline.accounts.length }} of ${{ total: totalPoolAccounts }} active)`
                  ) : (
                    <T context="used usage percentage">used</T>
                  )}
                </Text>
              </View>
              {afterNextReset ? (
                <View className="flex-row items-baseline gap-1.5">
                  <Text className="text-3xl font-t3-bold tabular-nums text-foreground">
                    {afterNextReset.usedPercent}%
                  </Text>
                  <Text className="text-sm tabular-nums text-foreground-muted">
                    {gt({
                      context: "how much of the pool is used once its next reset has happened",
                    })`in ${{ countdown: countdownText(afterNextReset.at - now, m) }}`}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          {subWindows.map((sub) => (
            <View
              key={`${sub.window.kind}:${sub.window.id}`}
              className="gap-0.5 border-l border-border pl-4"
            >
              <Text className="text-xs font-t3-medium text-foreground-muted">{sub.shortLabel}</Text>
              <View className="flex-row items-baseline gap-3">
                <View className="flex-row items-baseline gap-1">
                  <Text className="text-2xl font-t3-bold tabular-nums text-foreground">
                    {sub.timeline.usedPercent}%
                  </Text>
                  <Text className="text-xs text-foreground-muted">
                    <T context="used usage percentage">used</T>
                  </Text>
                </View>
                {sub.timeline.afterNextReset ? (
                  <View className="flex-row items-baseline gap-1">
                    <Text className="text-lg font-t3-bold tabular-nums text-foreground">
                      {sub.timeline.afterNextReset.usedPercent}%
                    </Text>
                    <Text className="text-xs tabular-nums text-foreground-muted">
                      {gt({
                        context: "how much of the pool is used once its next reset has happened",
                      })`in ${{ countdown: countdownText(sub.timeline.afterNextReset.at - now, m) }}`}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          ))}
        </View>
        {unavailable.length > 0 ? (
          <UnavailableAlert accounts={unavailable} colorBySeries={colorBySeries} />
        ) : null}
        {expiring ? (
          <View className="flex-row items-center gap-1.5">
            <SymbolView
              name="exclamationmark.triangle"
              size={14}
              tintColorClassName="accent-warning-foreground"
            />
            <Text className="min-w-0 flex-1 text-sm font-t3-medium text-foreground">
              {gt`${{ account: compactAccountName(accountName(expiring.account)) }} resets in ${{ countdown: countdownText(expiring.account.resetAt! - now, m) }} with ${{ left: expiring.leftPercent }}% still unused`}
            </Text>
          </View>
        ) : null}
        {description ? <Text className="text-xs text-foreground-muted">{description}</Text> : null}
      </View>
      <Meter
        timeline={timeline}
        poolWindow={pool}
        subWindows={subWindows}
        now={now}
        colorOf={colorOf}
        colorBySeries={colorBySeries}
        onOpenAccount={onOpenAccount}
        m={m}
      />
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          className="min-h-11 flex-row items-center gap-1.5 active:opacity-60"
        >
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}
          >
            <SymbolView
              name="chevron.right"
              size={12}
              tintColorClassName="accent-foreground-muted"
            />
          </View>
          <Text className="text-sm text-foreground-muted">
            <T>Per account</T>
          </Text>
        </Pressable>
        {open ? (
          <>
            {timeline.accounts.map((account) => (
              <AccountRow
                key={account.member.account.key}
                account={account}
                poolWindow={pool}
                subReadings={subMaps.map(({ sub, byKey }) => ({
                  label: sub.shortLabel,
                  usedPercent: byKey.get(account.member.account.key)?.usedPercent ?? null,
                }))}
                color={colorOf(account)}
                now={now}
                onOpenAccount={onOpenAccount}
                m={m}
              />
            ))}
            {unavailable.map((account) => (
              <UnavailableAccountRow
                key={account.key}
                account={account}
                color={colorBySeries(account.series)}
              />
            ))}
          </>
        ) : null}
      </View>
    </View>
  );
}

/** Storefront Code (fork): shown when every hub account of a driver is unavailable (no active bars). */
export function UnavailablePoolCard({
  accounts,
}: {
  readonly accounts: readonly PoolUnavailableAccount[];
}) {
  const scheme = useAppearancePreferences().themeAppearance;
  const colorBySeries = (series: number): string =>
    POOL_SERIES_COLORS[scheme][series] ?? POOL_SERIES_COLORS[scheme][0];
  const gt = useGT();
  return (
    <View className="gap-3 rounded-[24px] border-continuous border border-danger-border bg-grouped-card p-4">
      <View className="flex-row items-baseline gap-2">
        <Text className="text-4xl font-t3-bold text-foreground">–</Text>
        <Text className="text-sm text-foreground-muted">{gt`no usable accounts`}</Text>
      </View>
      <UnavailableAlert accounts={accounts} colorBySeries={colorBySeries} />
    </View>
  );
}

function UnavailableAlert({
  accounts,
  colorBySeries,
}: {
  readonly accounts: readonly PoolUnavailableAccount[];
  readonly colorBySeries: (series: number) => string;
}) {
  const gt = useGT();
  return (
    <View
      accessible
      accessibilityRole="alert"
      className="gap-1.5 rounded-xl border border-danger-border bg-danger px-3 py-2.5"
    >
      {accounts.map((account) => {
        const statusText = account.kind === "loginExpired" ? gt`login expired` : gt`unavailable`;
        const hint =
          account.kind === "loginExpired"
            ? gt`excluded from pool, sign in again on ${{ source: account.sourceLabel }}`
            : gt`excluded from pool`;
        return (
          <View key={account.key} className="flex-row items-start gap-2">
            <View className="mt-0.5">
              <SymbolView
                name="exclamationmark.triangle"
                size={14}
                tintColorClassName="accent-danger-foreground"
              />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <View className="flex-row flex-wrap items-center gap-1.5">
                <View
                  className="size-2.5 rounded-[3px]"
                  style={{ backgroundColor: colorBySeries(account.series) }}
                />
                <Text className="text-xs font-t3-bold text-foreground">
                  {compactAccountName(account.name)}
                </Text>
                <Text className="text-xs font-t3-medium text-danger-foreground">{statusText}</Text>
              </View>
              <Text className="text-xs text-foreground-muted">{hint}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function UnavailableAccountRow({
  account,
  color,
}: {
  readonly account: PoolUnavailableAccount;
  readonly color: string;
}) {
  const gt = useGT();
  const statusText = account.kind === "loginExpired" ? gt`login expired` : gt`unavailable`;
  const details = [
    account.plan,
    account.kind === "loginExpired"
      ? gt`sign in again on ${{ source: account.sourceLabel }}`
      : account.sourceLabel,
  ].filter(Boolean);
  return (
    <View className="min-h-[44px] justify-center gap-0.5 py-1">
      <View className="flex-row items-center gap-2">
        <View className="size-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
        <Text numberOfLines={1} className="min-w-0 shrink text-sm font-t3-bold text-foreground">
          {account.name}
        </Text>
        <View className="flex-row items-center gap-1 rounded-full bg-danger px-2 py-0.5">
          <SymbolView
            name="exclamationmark.triangle"
            size={11}
            tintColorClassName="accent-danger-foreground"
          />
          <Text numberOfLines={1} className="text-[11px] font-t3-medium text-danger-foreground">
            {statusText}
          </Text>
        </View>
      </View>
      {details.length > 0 ? (
        <Text className="pl-[18px] text-xs text-foreground-muted">{details.join(" · ")}</Text>
      ) : null}
    </View>
  );
}

function UnavailableSegment({
  account,
  barWidth,
  slim = false,
  color,
  dangerColor,
  size,
}: {
  readonly account: PoolUnavailableAccount;
  readonly barWidth: number;
  readonly slim?: boolean;
  readonly color: string;
  readonly dangerColor: string;
  readonly size: number;
}) {
  const gt = useGT();
  const patternId = useId().replace(/:/g, "");
  const label =
    account.kind === "loginExpired"
      ? gt`${{ account: account.name }}: login expired`
      : gt`${{ account: account.name }}: unavailable`;
  return (
    <View
      accessible
      accessibilityLabel={label}
      className="items-center justify-center overflow-hidden rounded border border-dashed border-danger-border bg-danger"
      style={{
        height: size,
        width: barWidth,
        borderRightWidth: 4,
        borderRightColor: color,
      }}
    >
      <Svg
        width={barWidth}
        height={size}
        accessible={false}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <Pattern id={patternId} width={11} height={11} patternUnits="userSpaceOnUse">
            <Path
              d="M-2 2L2 -2M0 11L11 0M9 13L13 9"
              stroke={dangerColor}
              strokeWidth={4}
              opacity={0.22}
            />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </Svg>
      {!slim && size >= 20 ? (
        <SymbolView
          name="exclamationmark.triangle"
          size={13}
          tintColorClassName="accent-danger-foreground"
        />
      ) : null}
    </View>
  );
}

interface MeterProps {
  readonly timeline: PoolTimeline;
  readonly poolWindow: LimitPoolWindow;
  readonly subWindows: readonly ProviderSubWindow[];
  readonly now: number;
  readonly colorOf: (account: PoolTimelineAccount) => string;
  readonly colorBySeries: (series: number) => string;
  readonly onOpenAccount: (account: LimitAccount, window?: LimitPoolWindow) => void;
  readonly m: Messages;
}

function Meter({
  timeline,
  poolWindow,
  subWindows,
  now,
  colorOf,
  colorBySeries,
  onOpenAccount,
  m,
}: MeterProps) {
  const gt = useGT();
  const { height: windowHeight } = useWindowDimensions();
  const height = Math.round(Math.min(440, Math.max(260, windowHeight * 0.55)));
  const yOf = (x: number) => (1 - x) * height;
  const card = StyleSheet.flatten(useResolveClassNames("bg-grouped-card"))?.backgroundColor;
  const muted = StyleSheet.flatten(useResolveClassNames("text-foreground-muted"))?.color;
  const danger = StyleSheet.flatten(useResolveClassNames("text-danger-foreground"))?.color;
  const dangerColor = typeof danger === "string" ? danger : "#ef4444";
  const hasUnavailable = timeline.unavailable.length > 0;
  const errGap = hasUnavailable ? 6 : 0;
  const activeHeight = hasUnavailable
    ? Math.round((height - errGap) * timeline.activeFraction)
    : height;
  const errHeightTotal = Math.max(0, height - activeHeight - errGap);
  const errSlotSize = hasUnavailable
    ? Math.max(
        20,
        (errHeightTotal - Math.max(0, timeline.unavailable.length - 1) * 2) /
          timeline.unavailable.length,
      )
    : 0;
  // Labels sit beside their reset; ones that would overlap move apart and keep a line to it.
  const placed = timeline.accounts
    .filter((account) => account.resetX !== null)
    .map((account) => ({ account, y: yOf(account.resetX!), top: 0 }))
    .sort((left, right) => left.y - right.y);
  let bottom = Number.NEGATIVE_INFINITY;
  for (const entry of placed) {
    entry.top = Math.max(entry.y - LABEL_HEIGHT / 2, bottom + 6, 0);
    bottom = entry.top + LABEL_HEIGHT;
  }
  let limit = height;
  for (const entry of [...placed].reverse()) {
    if (entry.top + LABEL_HEIGHT > limit) entry.top = Math.max(0, limit - LABEL_HEIGHT);
    limit = entry.top - 6;
  }
  const open = (account: PoolTimelineAccount, win: LimitPoolWindow = poolWindow) =>
    onOpenAccount(account.member.account, win);
  const filled = timeline.accounts.reduce((sum, account) => sum + account.used, 0);
  const totalBarsWidth = BAR_WIDTH + subWindows.length * (SUB_BAR_WIDTH + SUB_BAR_GAP);
  return (
    <View>
      <View className="flex-row items-end">
        <View className="flex-1" />
        <Text className="text-center text-xs text-foreground-muted" style={{ width: RULER_WIDTH }}>
          {timelineSpanText(timeline.span, m)}
        </Text>
        <View
          className="flex-row items-end"
          style={{ width: totalBarsWidth + 3 + SCALE_WIDTH, paddingLeft: 3 }}
        >
          {subWindows.length > 0 ? (
            <>
              <Text
                numberOfLines={1}
                className="text-center text-[10px] text-foreground-muted"
                style={{ width: BAR_WIDTH }}
              >
                {poolWindow.label}
              </Text>
              {subWindows.map((sub) => (
                <Text
                  key={`${sub.window.kind}:${sub.window.id}`}
                  numberOfLines={1}
                  className="text-center text-[10px] text-foreground-muted"
                  style={{ width: SUB_BAR_WIDTH, marginLeft: SUB_BAR_GAP }}
                >
                  {sub.shortLabel}
                </Text>
              ))}
            </>
          ) : null}
        </View>
      </View>
      <View className="flex-row" style={{ height }}>
        <View className="min-w-0 flex-1">
          {placed.map(({ account, y, top }) => {
            const middle = top + LABEL_HEIGHT / 2;
            return (
              <Fragment key={account.member.account.key}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={gt`${{ account: accountName(account) }} resets in ${{ countdown: countdownText(account.resetAt! - now, m) }}`}
                  accessibilityHint={gt`Show account details`}
                  onPress={() => open(account)}
                  className="absolute right-2.5 left-0 items-end justify-center active:opacity-60"
                  style={{ top, height: LABEL_HEIGHT }}
                >
                  <Text numberOfLines={1} className="text-xs font-t3-bold text-foreground">
                    {compactAccountName(accountName(account))}
                  </Text>
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-xs tabular-nums text-foreground-muted">
                      {countdownText(account.resetAt! - now, m)}
                    </Text>
                    {account.newSessions ? <NewSessionsChip /> : null}
                  </View>
                </Pressable>
                <View
                  pointerEvents="none"
                  className="absolute right-0 w-[3px] rounded-full"
                  style={{
                    top: Math.min(middle, y) - 1,
                    height: Math.abs(middle - y) + 2,
                    backgroundColor: colorOf(account),
                  }}
                />
              </Fragment>
            );
          })}
        </View>
        <View className="rounded-l bg-subtle" style={{ width: RULER_WIDTH, height }}>
          {timeline.bands.map((band) =>
            band.first ? null : (
              <View
                key={band.from}
                className="absolute right-0 left-0 h-px bg-border"
                style={{ top: yOf(band.from) }}
              />
            ),
          )}
          <Svg
            width={RULER_WIDTH}
            height={height}
            accessible={false}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          >
            {placed.map(({ account, y }) => (
              <Line
                key={account.member.account.key}
                x1={0}
                x2={RULER_WIDTH - 16}
                y1={y}
                y2={y}
                stroke={typeof muted === "string" ? muted : "#888"}
                strokeWidth={1}
                strokeDasharray="1 2"
                opacity={0.6}
              />
            ))}
          </Svg>
          {timeline.bands.map((band) => {
            const bandHeight = (band.to - band.from) * height;
            return bandHeight < 16 ? null : (
              <View
                key={band.from}
                pointerEvents="none"
                className="absolute left-0 items-center justify-center"
                style={{ top: yOf(band.to), height: bandHeight, right: DOT + 2 }}
              >
                <Text numberOfLines={1} className="bg-subtle text-[10px] text-foreground-muted">
                  {timelineBandLabel(band, timeline.unit)}
                </Text>
              </View>
            );
          })}
          {placed.map(({ account, y }) => (
            <Pressable
              key={account.member.account.key}
              accessibilityElementsHidden
              importantForAccessibility="no"
              hitSlop={8}
              onPress={() => open(account)}
              className="absolute"
              style={{
                right: 2,
                top: y - DOT / 2,
                width: DOT,
                height: DOT,
                borderRadius: DOT / 2,
                backgroundColor: colorOf(account),
                borderWidth: 2,
                borderColor: typeof card === "string" ? card : "transparent",
              }}
            />
          ))}
        </View>
        <View
          accessibilityRole="image"
          accessibilityLabel={gt`Pool ${{ used: timeline.usedPercent }}% used: ${{
            accounts: timeline.accounts
              .map((account) => `${accountName(account)} ${percentText(account.usedPercent)}`)
              .join(", "),
          }}`}
          className="flex-col-reverse items-center gap-0.5"
          style={{ width: BAR_WIDTH, marginLeft: 3, height }}
        >
          <View
            className="w-full flex-col-reverse items-center gap-0.5"
            style={{ height: activeHeight }}
          >
            {timeline.accounts.map((account) =>
              account.used <= 0 ? null : (
                <UsedSegment
                  key={account.member.account.key}
                  account={account}
                  barWidth={BAR_WIDTH}
                  color={colorOf(account)}
                  size={Math.max(2, (account.used * activeHeight) / 100 - 2)}
                  onPress={() => open(account)}
                />
              ),
            )}
            {filled < 99.95 ? (
              <View className="min-h-0 w-full flex-1 flex-col-reverse gap-0.5 overflow-hidden rounded bg-subtle">
                {timeline.accounts.map((account) =>
                  account.free <= 0 ? null : (
                    <Pressable
                      key={account.member.account.key}
                      accessibilityRole="button"
                      accessibilityLabel={gt`${{ account: accountName(account) }}: ${{ left: Math.round(100 - account.usedPercent) }}% left`}
                      onPress={() => open(account)}
                      className="min-h-0 w-full"
                      style={{
                        flexGrow: account.free,
                        flexBasis: 0,
                        borderRightWidth: 4,
                        borderRightColor: `${colorOf(account)}80`,
                      }}
                    />
                  ),
                )}
              </View>
            ) : null}
          </View>
          {hasUnavailable ? (
            <View
              className="w-full flex-col-reverse items-center gap-0.5"
              style={{ marginBottom: errGap - 2 }}
            >
              {timeline.unavailable.map((account) => (
                <UnavailableSegment
                  key={account.key}
                  account={account}
                  barWidth={BAR_WIDTH}
                  color={colorBySeries(account.series)}
                  dangerColor={dangerColor}
                  size={errSlotSize}
                />
              ))}
            </View>
          ) : null}
        </View>
        {subWindows.map((sub) => {
          const subFilled = sub.timeline.accounts.reduce((sum, account) => sum + account.used, 0);
          return (
            <View
              key={`${sub.window.kind}:${sub.window.id}`}
              accessibilityRole="image"
              accessibilityLabel={`${sub.shortLabel} · ${gt`Pool ${{ used: sub.timeline.usedPercent }}% used: ${{
                accounts: sub.timeline.accounts
                  .map((account) => `${accountName(account)} ${percentText(account.usedPercent)}`)
                  .join(", "),
              }}`}`}
              className="flex-col-reverse items-center gap-0.5"
              style={{ width: SUB_BAR_WIDTH, marginLeft: SUB_BAR_GAP, height }}
            >
              <View
                className="w-full flex-col-reverse items-center gap-0.5"
                style={{ height: activeHeight }}
              >
                {sub.timeline.accounts.map((account) =>
                  account.used <= 0 ? null : (
                    <UsedSegment
                      key={account.member.account.key}
                      account={account}
                      barWidth={SUB_BAR_WIDTH}
                      slim
                      color={colorOf(account)}
                      size={Math.max(2, (account.used * activeHeight) / 100 - 2)}
                      onPress={() => open(account, sub.window)}
                    />
                  ),
                )}
                {subFilled < 99.95 ? (
                  <View className="min-h-0 w-full flex-1 flex-col-reverse gap-0.5 overflow-hidden rounded bg-subtle">
                    {sub.timeline.accounts.map((account) =>
                      account.free <= 0 ? null : (
                        <Pressable
                          key={account.member.account.key}
                          accessibilityRole="button"
                          accessibilityLabel={gt`${{ account: accountName(account) }}: ${{ left: Math.round(100 - account.usedPercent) }}% left`}
                          onPress={() => open(account, sub.window)}
                          className="min-h-0 w-full"
                          style={{
                            flexGrow: account.free,
                            flexBasis: 0,
                            borderRightWidth: 3,
                            borderRightColor: `${colorOf(account)}80`,
                          }}
                        />
                      ),
                    )}
                  </View>
                ) : null}
              </View>
              {hasUnavailable ? (
                <View
                  className="w-full flex-col-reverse items-center gap-0.5"
                  style={{ marginBottom: errGap - 2 }}
                >
                  {timeline.unavailable.map((account) => (
                    <UnavailableSegment
                      key={account.key}
                      account={account}
                      barWidth={SUB_BAR_WIDTH}
                      slim
                      color={colorBySeries(account.series)}
                      dangerColor={dangerColor}
                      size={errSlotSize}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
        <View style={{ width: SCALE_WIDTH, height }} pointerEvents="none">
          {timeline.edges.map((edge, index) => {
            const y = height - (edge / 100) * activeHeight;
            const top = index === 0 ? y - 14 : index === timeline.edges.length - 1 ? y : y - 7;
            return (
              <Text
                key={edge}
                className="absolute left-1.5 text-[11px] leading-[14px] tabular-nums text-foreground-muted"
                style={{ top }}
              >
                {percentText(edge)}
              </Text>
            );
          })}
          {hasUnavailable ? (
            <Text
              className="absolute left-1.5 text-[11px] font-t3-medium leading-[14px] text-danger-foreground"
              style={{ top: Math.max(0, errHeightTotal / 2 - 7) }}
            >
              {gt`off`}
            </Text>
          ) : null}
        </View>
      </View>
      <View className="flex-row">
        <View className="flex-1" />
        <Text
          className="text-center text-xs text-foreground-muted"
          style={{ width: RULER_WIDTH, marginRight: totalBarsWidth + 3 + SCALE_WIDTH }}
        >
          {gt({ context: "start of the usage timeline" })`now`}
        </Text>
      </View>
    </View>
  );
}

function UsedSegment({
  account,
  barWidth,
  slim = false,
  color,
  size,
  onPress,
}: {
  readonly account: PoolTimelineAccount;
  readonly barWidth: number;
  readonly slim?: boolean;
  readonly color: string;
  readonly size: number;
  readonly onPress: () => void;
}) {
  const gt = useGT();
  const patternId = useId().replace(/:/g, "");
  const width = account.newSessions ? barWidth + (slim ? 4 : 10) : barWidth;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`${{ account: accountName(account) }}: ${{ used: Math.round(account.usedPercent) }}% used`}
      accessibilityHint={gt`Show account details`}
      onPress={onPress}
      className="items-center justify-center rounded active:opacity-80"
      style={{
        height: size,
        width,
        backgroundColor: color,
        ...(account.newSessions
          ? {
              shadowColor: "#000",
              shadowOpacity: 0.28,
              shadowRadius: 6,
              shadowOffset: { width: 0, height: 2 },
              elevation: 4,
            }
          : {}),
      }}
    >
      {account.full ? (
        // Used up: hatched, as on the status page.
        <Svg
          width={width}
          height={size}
          accessible={false}
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: 4, overflow: "hidden" }]}
        >
          <Defs>
            <Pattern id={patternId} width={11} height={11} patternUnits="userSpaceOnUse">
              <Path
                d="M-2 2L2 -2M0 11L11 0M9 13L13 9"
                stroke="#ffffff"
                strokeWidth={4}
                opacity={0.2}
              />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </Svg>
      ) : null}
      {size >= 16 && !slim ? (
        <Text
          numberOfLines={1}
          className="text-xs font-t3-bold tabular-nums"
          style={{ color: POOL_SERIES_INK }}
        >
          {percentText(account.usedPercent)}
        </Text>
      ) : null}
    </Pressable>
  );
}

function NewSessionsChip() {
  const gt = useGT();
  return (
    <View className="rounded-full bg-subtle px-2">
      <Text numberOfLines={1} className="text-[11px] leading-4 text-foreground">
        {gt({ context: "the account a hub sends new sessions to" })`new sessions`}
      </Text>
    </View>
  );
}

function AccountRow({
  account,
  poolWindow,
  subReadings,
  color,
  now,
  onOpenAccount,
  m,
}: {
  readonly account: PoolTimelineAccount;
  readonly poolWindow: LimitPoolWindow;
  readonly subReadings: ReadonlyArray<{
    readonly label: string;
    readonly usedPercent: number | null;
  }>;
  readonly color: string;
  readonly now: number;
  readonly onOpenAccount: (account: LimitAccount, window?: LimitPoolWindow) => void;
  readonly m: Messages;
}) {
  const gt = useGT();
  const { plan, limits } = account.member.account;
  const credits = limits.resetCredits?.availableCount ?? 0;
  const details = [
    plan,
    subReadings.length > 0
      ? `${poolWindow.label} ${percentText(account.usedPercent)}`
      : gt`${{ used: Math.round(account.usedPercent) }}% used`,
    ...subReadings.map((reading) =>
      reading.usedPercent === null
        ? `${reading.label} -`
        : `${reading.label} ${percentText(reading.usedPercent)}`,
    ),
    account.resetAt === null
      ? gt`reset unknown`
      : gt({ context: "when a usage window resets" })`resets ${{
          when: resetTimeText(account.resetAt, now, undefined, m),
        }}`,
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={gt`Show account details`}
      onPress={() => onOpenAccount(account.member.account, poolWindow)}
      className="min-h-[44px] justify-center gap-0.5 py-1 active:opacity-60"
    >
      <View className="flex-row items-center gap-2">
        <View className="size-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
        <Text numberOfLines={1} className="min-w-0 shrink text-sm font-t3-bold text-foreground">
          {accountName(account)}
        </Text>
        {account.newSessions ? <NewSessionsChip /> : null}
        {credits ? (
          <View className="flex-row items-center gap-0.5">
            <SymbolView name="ticket" size={13} tintColorClassName="accent-icon" />
            <Text className="text-xs font-t3-medium tabular-nums text-foreground">{credits}</Text>
          </View>
        ) : null}
      </View>
      <Text className="pl-[18px] text-xs tabular-nums text-foreground-muted">
        {details.join(" · ")}
      </Text>
    </Pressable>
  );
}

/**
 * Storefront Code (fork): one mobile card for a provider with multiple model-group buckets
 * (e.g. Antigravity Gemini + Claude & GPT): one shared weekly timeline above compact bucket rows
 * with inline 5-hour gauges.
 */
export function BucketedUsageCard({
  layout,
  now,
  onOpenAccount,
}: {
  readonly layout: Extract<ProviderUsageLayout, { readonly kind: "buckets" }>;
  readonly now: number;
  readonly onOpenAccount: (account: LimitAccount, window: LimitPoolWindow) => void;
}) {
  const scheme = useAppearancePreferences().themeAppearance;
  const colorBySeries = (series: number): string =>
    POOL_SERIES_COLORS[scheme][series] ?? POOL_SERIES_COLORS[scheme][0];
  const card = StyleSheet.flatten(useResolveClassNames("bg-grouped-card"))?.backgroundColor;
  const m = useMessages();
  const [rulerWidth, setRulerWidth] = useState(0);
  return (
    <View className="gap-3 rounded-[24px] border-continuous bg-grouped-card p-4">
      <View onLayout={(event) => setRulerWidth(event.nativeEvent.layout.width)} className="gap-1">
        {layout.pins.length > 0 ? (
          <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
            {layout.pins.map((pin) => (
              <Pressable
                key={pin.key}
                accessibilityRole="button"
                onPress={() => onOpenAccount(pin.account.member.account, pin.window)}
                className="flex-row items-center gap-1.5 active:opacity-60"
              >
                <View
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: colorBySeries(pin.series) }}
                />
                <Text className="text-xs font-t3-medium tabular-nums text-foreground">
                  {countdownText(pin.resetAt - now, m)}
                </Text>
                <Text className="text-xs text-foreground-muted">{pin.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View className="relative h-8 rounded bg-subtle">
          {rulerWidth > 0
            ? layout.bands.map((band) => (
                <Fragment key={band.from}>
                  {band.first ? null : (
                    <View
                      className="absolute top-0 bottom-0 w-px bg-border"
                      style={{ left: band.from * rulerWidth }}
                    />
                  )}
                  {(band.to - band.from) * rulerWidth >= 34 ? (
                    <Text
                      numberOfLines={1}
                      className="absolute top-0.5 text-center text-[10px] text-foreground-muted"
                      style={{
                        left: band.from * rulerWidth,
                        width: (band.to - band.from) * rulerWidth,
                      }}
                    >
                      {timelineBandLabel(band, layout.unit)}
                    </Text>
                  ) : null}
                </Fragment>
              ))
            : null}
          {rulerWidth > 0
            ? layout.pins.map((pin) => (
                <Pressable
                  key={pin.key}
                  hitSlop={8}
                  onPress={() => onOpenAccount(pin.account.member.account, pin.window)}
                  className="absolute"
                  style={{
                    left: Math.max(
                      0,
                      Math.min(rulerWidth - DOT, pin.resetX * rulerWidth - DOT / 2),
                    ),
                    top: 14,
                    width: DOT,
                    height: DOT,
                    borderRadius: DOT / 2,
                    backgroundColor: colorBySeries(pin.series),
                    borderWidth: 2,
                    borderColor: typeof card === "string" ? card : "transparent",
                  }}
                />
              ))
            : null}
        </View>
      </View>
      {layout.buckets.map((bucket) => (
        <MobileBucketRow
          key={bucket.id}
          bucket={bucket}
          color={colorBySeries(bucket.series)}
          now={now}
          onOpenAccount={onOpenAccount}
          m={m}
        />
      ))}
    </View>
  );
}

function MobileBucketRow({
  bucket,
  color,
  now,
  onOpenAccount,
  m,
}: {
  readonly bucket: ProviderBucket;
  readonly color: string;
  readonly now: number;
  readonly onOpenAccount: (account: LimitAccount, window: LimitPoolWindow) => void;
  readonly m: Messages;
}) {
  const gt = useGT();
  const weekly = bucket.weekly;
  const session = bucket.session;
  const weeklyAccount = weekly?.timeline.accounts[0];
  const sessionAccount = session?.timeline.accounts[0];
  const expiring = weekly?.timeline.expiring ?? null;
  const weeklyUsed = weekly?.timeline.usedPercent ?? 0;
  const weeklyResetAt = weeklyAccount?.resetAt ?? null;
  const sessionUsed = session?.timeline.usedPercent ?? 0;
  const sessionResetAt = sessionAccount?.resetAt ?? null;
  return (
    <View className="gap-2 rounded-2xl bg-subtle p-3">
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <View className="size-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
          <Text numberOfLines={1} className="min-w-0 shrink text-sm font-t3-bold text-foreground">
            {bucket.label}
          </Text>
        </View>
        {weekly ? (
          <Text className="text-lg font-t3-bold tabular-nums text-foreground">{weeklyUsed}%</Text>
        ) : null}
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        {weekly ? (
          <Text className="text-xs tabular-nums text-foreground-muted">
            {weeklyResetAt === null
              ? gt`weekly · reset unknown`
              : gt({ context: "when a weekly bucket resets" })`weekly · resets ${{
                  when: resetTimeText(weeklyResetAt, now, undefined, m),
                }}`}
          </Text>
        ) : null}
        {session && sessionAccount ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenAccount(sessionAccount.member.account, session.window)}
            className="flex-row items-center gap-1.5 rounded-full bg-grouped-card px-2.5 py-1 active:opacity-60"
          >
            <Text className="text-xs text-foreground-muted">5h</Text>
            <View className="h-1.5 w-7 overflow-hidden rounded-full bg-subtle">
              <View
                className="h-full rounded-full"
                style={{
                  backgroundColor: color,
                  width: sessionUsed > 0 ? `${Math.max(8, sessionUsed)}%` : "0%",
                }}
              />
            </View>
            <Text className="text-xs font-t3-bold tabular-nums text-foreground">
              {sessionUsed}%
            </Text>
            {sessionResetAt !== null ? (
              <Text className="text-xs tabular-nums text-foreground-muted">
                · {countdownText(sessionResetAt - now, m)}
              </Text>
            ) : null}
          </Pressable>
        ) : null}
      </View>
      {weekly && weeklyAccount ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpenAccount(weeklyAccount.member.account, weekly.window)}
          className="h-5 w-full overflow-hidden rounded bg-grouped-card active:opacity-80"
        >
          {weeklyUsed > 0 ? (
            <View
              className="h-full items-center justify-center rounded"
              style={{
                width: `${Math.min(100, weeklyUsed)}%`,
                minWidth: 2,
                backgroundColor: color,
              }}
            />
          ) : null}
        </Pressable>
      ) : null}
      {expiring ? (
        <View className="flex-row items-center gap-1.5">
          <SymbolView
            name="exclamationmark.triangle"
            size={13}
            tintColorClassName="accent-warning-foreground"
          />
          <Text className="min-w-0 flex-1 text-xs font-t3-medium tabular-nums text-foreground">
            {gt`Resets in ${{ countdown: countdownText(expiring.account.resetAt! - now, m) }} with ${{ left: expiring.leftPercent }}% still unused`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

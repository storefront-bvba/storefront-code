// Storefront Code (fork): a pooled limit drawn as the Expiring First status page draws it on a
// phone (Wouter, 2026-11-29): a timeline from now (bottom) to the end of the window with each
// account's reset on it, beside one bar where each account fills its share of the pool with what it
// used. Always reads as used.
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

type Gt = ReturnType<typeof useGT>;
type Messages = ReturnType<typeof useMessages>;

const RULER_WIDTH = 56;
const BAR_WIDTH = 40;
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
  now,
  label,
  description,
  onOpenAccount,
}: {
  readonly pool: LimitPoolWindow;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
  readonly onOpenAccount: (account: LimitAccount) => void;
}) {
  const timeline = poolTimeline(pool, now);
  const scheme = useAppearancePreferences().themeAppearance;
  const colorOf = (account: PoolTimelineAccount): string =>
    POOL_SERIES_COLORS[scheme][account.series] ?? POOL_SERIES_COLORS[scheme][0];
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const { afterNextReset, expiring } = timeline;
  return (
    <View className="gap-4 rounded-[24px] border-continuous bg-grouped-card p-4">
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
              <T context="used usage percentage">used</T>
            </Text>
          </View>
          {afterNextReset ? (
            <View className="flex-row items-baseline gap-1.5">
              <Text className="text-3xl font-t3-bold tabular-nums text-foreground">
                {afterNextReset.usedPercent}%
              </Text>
              <Text className="text-sm tabular-nums text-foreground-muted">
                {gt("in {countdown}", {
                  countdown: countdownText(afterNextReset.at - now, m),
                  $context: "how much of the pool is used once its next reset has happened",
                })}
              </Text>
            </View>
          ) : null}
        </View>
        {expiring ? (
          <View className="flex-row items-center gap-1.5">
            <SymbolView
              name="exclamationmark.triangle"
              size={14}
              tintColorClassName="accent-warning-foreground"
            />
            <Text className="min-w-0 flex-1 text-sm font-t3-medium text-foreground">
              {gt("{account} resets in {countdown} with {left}% still unused", {
                account: compactAccountName(accountName(expiring.account)),
                countdown: countdownText(expiring.account.resetAt! - now, m),
                left: expiring.leftPercent,
              })}
            </Text>
          </View>
        ) : null}
        {description ? <Text className="text-xs text-foreground-muted">{description}</Text> : null}
      </View>
      <Meter
        timeline={timeline}
        now={now}
        colorOf={colorOf}
        onOpenAccount={onOpenAccount}
        gt={gt}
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
        {open
          ? timeline.accounts.map((account) => (
              <AccountRow
                key={account.member.account.key}
                account={account}
                color={colorOf(account)}
                now={now}
                onOpenAccount={onOpenAccount}
                gt={gt}
                m={m}
              />
            ))
          : null}
      </View>
    </View>
  );
}

interface MeterProps {
  readonly timeline: PoolTimeline;
  readonly now: number;
  readonly colorOf: (account: PoolTimelineAccount) => string;
  readonly onOpenAccount: (account: LimitAccount) => void;
  readonly gt: Gt;
  readonly m: Messages;
}

function Meter({ timeline, now, colorOf, onOpenAccount, gt, m }: MeterProps) {
  const { height: windowHeight } = useWindowDimensions();
  const height = Math.round(Math.min(440, Math.max(260, windowHeight * 0.55)));
  const yOf = (x: number) => (1 - x) * height;
  const card = StyleSheet.flatten(useResolveClassNames("bg-grouped-card"))?.backgroundColor;
  const muted = StyleSheet.flatten(useResolveClassNames("text-foreground-muted"))?.color;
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
  const open = (account: PoolTimelineAccount) => onOpenAccount(account.member.account);
  const filled = timeline.accounts.reduce((sum, account) => sum + account.used, 0);
  return (
    <View>
      <View className="flex-row">
        <View className="flex-1" />
        <Text
          className="text-center text-xs text-foreground-muted"
          style={{ width: RULER_WIDTH, marginRight: BAR_WIDTH + 3 + SCALE_WIDTH }}
        >
          {timelineSpanText(timeline.span, m)}
        </Text>
      </View>
      <View className="flex-row" style={{ height }}>
        <View className="min-w-0 flex-1">
          {placed.map(({ account, y, top }) => {
            const middle = top + LABEL_HEIGHT / 2;
            return (
              <Fragment key={account.member.account.key}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={gt("{account} resets in {countdown}", {
                    account: accountName(account),
                    countdown: countdownText(account.resetAt! - now, m),
                  })}
                  accessibilityHint={gt("Show account details")}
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
                    {account.newSessions ? <NewSessionsChip gt={gt} /> : null}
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
          accessibilityLabel={gt("Pool {used}% used: {accounts}", {
            used: timeline.usedPercent,
            accounts: timeline.accounts
              .map((account) => `${accountName(account)} ${percentText(account.usedPercent)}`)
              .join(", "),
          })}
          className="flex-col-reverse items-center gap-0.5"
          style={{ width: BAR_WIDTH, marginLeft: 3, height }}
        >
          {timeline.accounts.map((account) =>
            account.used <= 0 ? null : (
              <UsedSegment
                key={account.member.account.key}
                account={account}
                color={colorOf(account)}
                size={Math.max(2, (account.used * height) / 100 - 2)}
                onPress={() => open(account)}
                gt={gt}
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
                    accessibilityLabel={gt("{account}: {left}% left", {
                      account: accountName(account),
                      left: Math.round(100 - account.usedPercent),
                    })}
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
        <View style={{ width: SCALE_WIDTH, height }} pointerEvents="none">
          {timeline.edges.map((edge, index) => {
            const y = yOf(edge / 100);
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
        </View>
      </View>
      <View className="flex-row">
        <View className="flex-1" />
        <Text
          className="text-center text-xs text-foreground-muted"
          style={{ width: RULER_WIDTH, marginRight: BAR_WIDTH + 3 + SCALE_WIDTH }}
        >
          {gt("now", { $context: "start of the usage timeline" })}
        </Text>
      </View>
    </View>
  );
}

function UsedSegment({
  account,
  color,
  size,
  onPress,
  gt,
}: {
  readonly account: PoolTimelineAccount;
  readonly color: string;
  readonly size: number;
  readonly onPress: () => void;
  readonly gt: Gt;
}) {
  const patternId = useId().replace(/:/g, "");
  const width = account.newSessions ? BAR_WIDTH + 10 : BAR_WIDTH;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt("{account}: {used}% used", {
        account: accountName(account),
        used: Math.round(account.usedPercent),
      })}
      accessibilityHint={gt("Show account details")}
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
      {size >= 16 ? (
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

function NewSessionsChip({ gt }: { readonly gt: Gt }) {
  return (
    <View className="rounded-full bg-subtle px-2">
      <Text numberOfLines={1} className="text-[11px] leading-4 text-foreground">
        {gt("new sessions", { $context: "the account a hub sends new sessions to" })}
      </Text>
    </View>
  );
}

function AccountRow({
  account,
  color,
  now,
  onOpenAccount,
  gt,
  m,
}: {
  readonly account: PoolTimelineAccount;
  readonly color: string;
  readonly now: number;
  readonly onOpenAccount: (account: LimitAccount) => void;
  readonly gt: Gt;
  readonly m: Messages;
}) {
  const { plan, limits } = account.member.account;
  const credits = limits.resetCredits?.availableCount ?? 0;
  const details = [
    plan,
    gt("{used}% used", { used: Math.round(account.usedPercent) }),
    account.resetAt === null
      ? gt("reset unknown")
      : gt("resets {when}", {
          when: resetTimeText(account.resetAt, now, undefined, m),
          $context: "when a usage window resets",
        }),
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={gt("Show account details")}
      onPress={() => onOpenAccount(account.member.account)}
      className="min-h-[44px] justify-center gap-0.5 py-1 active:opacity-60"
    >
      <View className="flex-row items-center gap-2">
        <View className="size-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
        <Text numberOfLines={1} className="min-w-0 shrink text-sm font-t3-bold text-foreground">
          {accountName(account)}
        </Text>
        {account.newSessions ? <NewSessionsChip gt={gt} /> : null}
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

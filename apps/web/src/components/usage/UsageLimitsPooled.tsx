import {
  CHATGPT_USAGE_URL,
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolMember,
  type LimitPoolWindow,
  paceRemainingPercent,
  remainingPercent,
  type ResetCreditChoice,
} from "@t3tools/shared/usageLimits";
import { T, useGT, useMessages } from "gt-react";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { AlertTriangleIcon, ExternalLinkIcon } from "lucide-react";
import {
  createContext,
  Fragment,
  type ReactNode,
  type RefObject,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ensureLocalApi } from "../../localApi";
import { useClientSettings, usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { RedactedSensitiveText } from "../settings/RedactedSensitiveText";
import { Button } from "../ui/button";
import { OpenAI } from "../Icons";
import { Alert, AlertTitle } from "../ui/alert";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ResetCreditDialog, useResetCredit } from "./UsageLimits";
import {
  BucketedUsageCard,
  PoolTimelineCard,
  type PoolTimelineTrigger,
} from "../storefrontUsage/PoolTimelineCard";
import {
  collectExternalUsageLinks,
  collectLimitNotices,
  cursorUsageWindowDetails,
  formatResetsIn,
  resetCreditChoices,
} from "@t3tools/shared/usageLimitsCopy";
import {
  limitEvenPaceText,
  limitPercentText,
  providerUsageLayout,
  type ProviderSubWindow,
  type ProviderUsageLayout,
  shownPercent,
} from "@t3tools/shared/usageLimitsDisplay";

function accountInitials(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local[0] ?? ""}${domain[0] ?? ""}`.toUpperCase() || "?";
}

function accountHue(email: string): number {
  let hash = 0;
  for (let index = 0; index < email.length; index += 1) {
    hash = (hash * 31 + email.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

function AccountChip({ email }: { readonly email: string }) {
  const hue = accountHue(email);
  const gt = useGT();
  return (
    <span
      role="img"
      aria-label={gt`Account ${{ initials: accountInitials(email) }}`}
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-3xs leading-none font-semibold"
      style={{ backgroundColor: `oklch(0.85 0.08 ${hue})`, color: `oklch(0.35 0.1 ${hue})` }}
    >
      {accountInitials(email)}
    </span>
  );
}

function AccountAvatar({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.redeem) {
    return (
      <ProviderInstanceIcon
        driverKind={account.driver}
        displayName={
          account.displayName ??
          providerClients.get(account.driver)?.label ??
          String(account.driver)
        }
        accentColor={account.accentColor}
        showBadge={Boolean(account.displayName)}
        indicatorBackground="var(--popover)"
        className={cn("size-5", className)}
        iconClassName="size-4 text-foreground/80"
      />
    );
  }
  return account.email ? <AccountChip email={account.email} /> : null;
}

function AccountName({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.displayName) return <span className={className}>{account.displayName}</span>;
  if (account.email) {
    // Storefront Code (fork): the whole account beside its chip, not only initials (Wouter, 2026-11-27).
    return (
      <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
        <AccountChip email={account.email} />
        <span className="min-w-0 truncate">{account.email}</span>
      </span>
    );
  }
  return (
    <span className={className}>
      {providerClients.get(account.driver)?.label ?? String(account.driver)}
    </span>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 text-foreground tabular-nums">{children}</span>
    </div>
  );
}

function SegmentPopover({
  account,
  window,
  reset,
  now,
  redeem,
  onRedeem,
}: {
  readonly account: LimitAccount;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly now: number;
  readonly redeem: ReturnType<typeof useResetCredit> | null;
  readonly onRedeem: (choice: ResetCreditChoice) => void;
}) {
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const display = useClientSettings((settings) => settings.usageLimitDisplay);
  const gt = useGT();
  const m = useMessages();
  const remaining = remainingPercent(window);
  const timeLeft = paceRemainingPercent(window, now);
  const resetsIn = formatResetsIn(window, now, m, "in");
  const where =
    account.environments.length > 0
      ? account.environments.map((environment) => environment.label).join(", ")
      : account.sourceLabel;
  const choices =
    redeem && account.redeem && account.limits.resetCredits?.availableCount
      ? resetCreditChoices(account.limits.resetCredits, account.redeem.input, now, true, m)
      : [];
  return (
    <div className="flex w-72 max-w-[calc(100vw-3rem)] flex-col gap-2.5 text-xs">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <AccountAvatar account={account} />
          <span className="truncate">
            {account.displayName ?? providerClients.get(account.driver)?.label ?? account.driver}
          </span>
        </span>
        {account.email ? (
          <RedactedSensitiveText
            value={account.email}
            ariaLabel={gt`Toggle account email visibility`}
            revealTooltip={gt`Click to reveal email`}
            hideTooltip={gt`Click to hide email`}
            className="w-fit"
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1 border-t border-border/60 pt-2.5">
        {account.plan ? (
          <Row label={gt({ context: "subscription plan" })`Plan`}>{account.plan}</Row>
        ) : null}
        {where ? (
          <Row
            label={
              account.environments.length > 0
                ? gt`Signed in`
                : gt({ context: "signed in through a source" })`Via`
            }
          >
            {where}
          </Row>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 border-t border-border/60 pt-2.5">
        <Row
          label={
            display === "used"
              ? gt({ context: "used share of a usage limit" })`Used`
              : gt({ context: "remaining usage" })`Left`
          }
        >
          {shownPercent(remaining, display)}%
        </Row>
        {window.resetsAt ? (
          <Row label={gt({ context: "when the usage window resets" })`Resets`}>
            {formatUpcomingTimestamp(window.resetsAt, timestampFormat, now, undefined, m)}
            {resetsIn ? ` · ${resetsIn}` : ""}
          </Row>
        ) : null}
        {timeLeft !== null ? (
          <Row label={gt`Even pace`}>{limitEvenPaceText(timeLeft, display, m)}</Row>
        ) : null}
        {reset && reset.restoresPercent > 0 ? (
          <Row label={gt({ context: "a reset credit restores part of the pool" })`Restores`}>
            {gt`+${{ percent: reset.restoresPercent }}% of pool`}
          </Row>
        ) : null}
      </div>
      {choices.length > 0 && redeem ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5 text-muted-foreground">
          {choices.map((choice) => (
            <span key={choice.key} className="flex items-center gap-3">
              <span className="tabular-nums">{choice.summary}</span>
              {choice.availableCount > 0 ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={redeem.busy || !redeem.canManageProviders}
                  className="ms-auto"
                  onClick={() => onRedeem(choice)}
                >
                  {redeem.busy ? gt`Using…` : choice.actionLabel}
                </Button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Every segment on the page shares one popover, so hovering or clicking another
 * segment moves it instead of opening a second one. The payload is the segment
 * it currently describes.
 */
type SegmentPayload = Omit<Parameters<typeof SegmentPopover>[0], "now" | "onRedeem">;
const SegmentPopoverContext = createContext<ReturnType<
  typeof PopoverCreateHandle<SegmentPayload>
> | null>(null);

function ActiveSegmentPopover({
  handle,
  actions,
  payload,
  pools,
  now,
}: {
  readonly handle: ReturnType<typeof PopoverCreateHandle<SegmentPayload>>;
  readonly actions: RefObject<PopoverPrimitive.Root.Actions | null>;
  readonly payload: SegmentPayload;
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  const available = pools.some((pool) =>
    displayLimitWindows(pool).some((window) =>
      window.members.some(
        (member) =>
          member.account.key === payload.account.key &&
          member.window.id === payload.window.id &&
          member.window.kind === payload.window.kind &&
          Boolean(member.account.redeem) === Boolean(payload.redeem),
      ),
    ),
  );
  // The trigger is gone, so the popup has nothing to anchor to: an exit transition would
  // slide it to the viewport origin. Unmount it outright, which also clears Base UI's
  // active-trigger bookkeeping so the segment can open again when it comes back.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes the popover handle and unmounts the Base UI popup before paint when its trigger is gone
  useLayoutEffect(() => {
    if (available) return;
    handle.close();
    actions.current?.unmount();
  }, [available, handle, actions]);
  return (
    <PopoverPopup side="top" sideOffset={6}>
      <SegmentPopover
        {...payload}
        now={now}
        onRedeem={(choice) => {
          handle.close();
          payload.redeem?.confirm(choice);
        }}
      />
    </PopoverPopup>
  );
}

/**
 * Each redeemable account needs its own reset-credit state, so each gets its own level here; the
 * confirm is a sibling of the popover, not a child: dialogs stack under popovers, and the popover
 * closes as the confirm opens.
 */
function RedeemScope({
  accounts,
  redeems = new Map(),
  children,
}: {
  readonly accounts: readonly LimitAccount[];
  readonly redeems?: ReadonlyMap<string, ReturnType<typeof useResetCredit>>;
  readonly children: (redeems: ReadonlyMap<string, ReturnType<typeof useResetCredit>>) => ReactNode;
}) {
  const [account, ...rest] = accounts;
  if (!account) return children(redeems);
  const next = (
    <RedeemScope accounts={rest} redeems={redeems}>
      {children}
    </RedeemScope>
  );
  return account.redeem ? (
    <RedeemLevel
      key={account.key}
      account={account}
      redeemAt={account.redeem}
      rest={rest}
      redeems={redeems}
    >
      {children}
    </RedeemLevel>
  ) : (
    next
  );
}

function RedeemLevel({
  account,
  redeemAt,
  rest,
  redeems,
  children,
}: {
  readonly account: LimitAccount;
  readonly redeemAt: NonNullable<LimitAccount["redeem"]>;
  readonly rest: readonly LimitAccount[];
  readonly redeems: ReadonlyMap<string, ReturnType<typeof useResetCredit>>;
  readonly children: (redeems: ReadonlyMap<string, ReturnType<typeof useResetCredit>>) => ReactNode;
}) {
  const redeem = useResetCredit(redeemAt.environmentId);
  const gt = useGT();
  return (
    <>
      <RedeemScope accounts={rest} redeems={new Map([...redeems, [account.key, redeem]])}>
        {children}
      </RedeemScope>
      <ResetCreditDialog
        open={redeem.confirming}
        onOpenChange={redeem.setConfirming}
        choice={redeem.choice}
        onConfirm={() => void redeem.redeem()}
        disabled={!redeem.canManageProviders}
      />
      {/* The popover closed before the confirm, so progress and the outcome need a home outside it. */}
      {redeem.busy || redeem.status ? (
        <span role="status" className="text-xs text-muted-foreground">
          <AccountName account={account} className="font-medium text-foreground" />{" "}
          {redeem.busy ? gt`Using reset credit…` : redeem.status}
        </span>
      ) : null}
    </>
  );
}

const restoreKey = (window: Pick<LimitPoolWindow, "kind" | "id">, accountKey: string) =>
  `${window.kind}:${window.id}:${accountKey}`;

const PoolTriggerContext = createContext<{
  readonly restores: ReadonlyMap<string, LimitPoolWindow["resets"][number]>;
  readonly redeems: ReadonlyMap<string, ReturnType<typeof useResetCredit>>;
}>({ restores: new Map(), redeems: new Map() });

/** Every part of an account on the pool timeline opens the same popover as before. */
const PoolAccountTrigger: PoolTimelineTrigger = ({
  account: { member },
  window,
  render,
  hover,
  children,
}) => {
  const popover = use(SegmentPopoverContext) ?? undefined;
  const { restores, redeems } = use(PoolTriggerContext);
  const reset = window
    ? restores.get(restoreKey(window, member.account.key))
    : restores.get(restoreKey(member.window, member.account.key));
  return (
    <PopoverTrigger
      handle={popover}
      payload={{
        account: member.account,
        window: member.window,
        reset,
        redeem: redeems.get(member.account.key) ?? null,
      }}
      openOnHover={hover}
      render={render}
    >
      {children}
    </PopoverTrigger>
  );
};

// Storefront Code (fork): the pool drawn as Expiring First draws it (PoolTimelineCard).
function PoolWindowCard({
  pool,
  colorAccounts,
  subWindows,
  now,
  label,
  description,
}: {
  readonly pool: LimitPoolWindow;
  readonly colorAccounts?: readonly LimitAccount[] | undefined;
  readonly subWindows?: readonly ProviderSubWindow[] | undefined;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
}) {
  const allWindows = [pool, ...(subWindows?.map((sub) => sub.window) ?? [])];
  const restores = new Map(
    allWindows.flatMap((win) =>
      win.resets.map((reset) => [restoreKey(win, reset.member.account.key), reset] as const),
    ),
  );
  const accounts = colorAccounts ?? pool.members.map((member) => member.account);
  return (
    <div className="flex flex-col gap-2">
      <RedeemScope accounts={accounts}>
        {(redeems) => (
          <PoolTriggerContext value={{ restores, redeems }}>
            <PoolTimelineCard
              pool={pool}
              colorAccounts={colorAccounts}
              subWindows={subWindows}
              now={now}
              label={label}
              description={description}
              trigger={PoolAccountTrigger}
            />
          </PoolTriggerContext>
        )}
      </RedeemScope>
    </div>
  );
}

function BucketedPoolCard({
  pool,
  layout,
  now,
}: {
  readonly pool: LimitPool;
  readonly layout: Extract<ProviderUsageLayout, { readonly kind: "buckets" }>;
  readonly now: number;
}) {
  const bucketWindows = layout.buckets.flatMap((bucket) => [
    ...(bucket.weekly ? [bucket.weekly.window] : []),
    ...(bucket.session ? [bucket.session.window] : []),
  ]);
  const restores = new Map(
    bucketWindows.flatMap((win) =>
      win.resets.map((reset) => [restoreKey(win, reset.member.account.key), reset] as const),
    ),
  );
  return (
    <div className="flex flex-col gap-2">
      <RedeemScope accounts={pool.accounts}>
        {(redeems) => (
          <PoolTriggerContext value={{ restores, redeems }}>
            <BucketedUsageCard layout={layout} now={now} trigger={PoolAccountTrigger} />
          </PoolTriggerContext>
        )}
      </RedeemScope>
    </div>
  );
}

function PoolSection({ pool, now }: { readonly pool: LimitPool; readonly now: number }) {
  const label = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const windows = displayLimitWindows(pool);
  const layout = providerUsageLayout(pool, windows, now);
  const m = useMessages();
  const renderWindow = (window: LimitPoolWindow) => {
    const details =
      pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool, m) : undefined;
    return (
      <PoolWindowCard
        key={`${window.kind}:${window.id}`}
        pool={window}
        colorAccounts={pool.accounts}
        now={now}
        label={details?.label}
        description={details?.description}
      />
    );
  };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ProviderInstanceIcon
          driverKind={pool.driver}
          displayName={label}
          indicatorBackground="var(--background)"
          className="size-5"
          iconClassName="size-4 text-foreground/80"
        />
        {label}
      </h2>
      {layout.kind === "paired" ? (
        <>
          <PoolWindowCard
            key={`${layout.primary.kind}:${layout.primary.id}`}
            pool={layout.primary}
            colorAccounts={pool.accounts}
            subWindows={layout.subWindows}
            now={now}
          />
          {layout.extras.map(renderWindow)}
        </>
      ) : layout.kind === "buckets" ? (
        <>
          <BucketedPoolCard pool={pool} layout={layout} now={now} />
          {layout.extras.map(renderWindow)}
        </>
      ) : (
        layout.windows.map(renderWindow)
      )}
    </section>
  );
}

export function UsageLimitsPooled({
  presentations,
  now,
}: {
  readonly presentations: Parameters<typeof collectLimitAccounts>[0];
  readonly now: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const display = useClientSettings((settings) => settings.usageLimitDisplay);
  const [segmentPopover] = useState(() => PopoverCreateHandle<SegmentPayload>());
  const segmentPopoverActions = useRef<PopoverPrimitive.Root.Actions | null>(null);
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  const quotaSources = collectHttpQuotaSources(presentations);
  const notices = collectLimitNotices(presentations, m);
  const externalLinks = collectExternalUsageLinks(presentations, m);
  return (
    <div className="flex flex-col gap-8">
      {pools.length === 0 &&
      notices.length === 0 &&
      externalLinks.length === 0 &&
      quotaSources.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <T>No provider on the selected environments reports subscription limits.</T>
        </p>
      ) : null}
      <SegmentPopoverContext value={segmentPopover}>
        {pools.map((pool) => (
          <Fragment key={pool.driver}>
            <PoolSection pool={pool} now={now} />
          </Fragment>
        ))}
      </SegmentPopoverContext>
      <Popover handle={segmentPopover} actionsRef={segmentPopoverActions}>
        {({ payload }) =>
          payload ? (
            <ActiveSegmentPopover
              handle={segmentPopover}
              actions={segmentPopoverActions}
              payload={payload}
              pools={pools}
              now={now}
            />
          ) : null
        }
      </Popover>
      {quotaSources.map((source) => (
        <section key={source.key} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-sm font-medium">{source.label}</h2>
          {source.quotaAccounts?.map((account) => (
            <div key={account.id} className="space-y-1">
              <h3 className="text-sm font-medium">{account.label}</h3>
              {account.windows.map((window) => {
                const reset = formatResetsIn(window, now, m);
                return (
                  <div
                    key={window.id}
                    className="flex justify-between gap-3 text-sm text-muted-foreground"
                  >
                    <span>{window.label}</span>
                    <span>
                      {limitPercentText(remainingPercent(window), display, m)}
                      {reset ? ` · ${reset}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
      {externalLinks.map((link) => (
        <section
          key={link.url}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {link.url === CHATGPT_USAGE_URL ? (
              <OpenAI className="size-5 shrink-0" aria-hidden="true" />
            ) : null}
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{link.label}</h2>
              <p className="text-xs break-words text-muted-foreground">
                {link.accounts.join(", ")}
              </p>
              {link.url === CHATGPT_USAGE_URL ? (
                <p className="text-xs text-muted-foreground">
                  <T>View usage in ChatGPT with your connected account.</T>
                </p>
              ) : link.message ? (
                <p className="max-w-xl text-xs text-muted-foreground">{link.message}</p>
              ) : null}
            </div>
          </div>
          <Button
            variant="ghost-muted"
            size="xs"
            onClick={() => void ensureLocalApi().shell.openExternal(link.url)}
          >
            {gt`Manage usage`}
            <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </section>
      ))}
      <LimitNotices notices={notices} />
    </div>
  );
}

function LimitNotices({ notices }: { readonly notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <Alert variant="warning" controlAlignment="first-line">
      <AlertTriangleIcon />
      {notices.map((notice) => (
        <AlertTitle key={notice} className="break-words">
          {notice}
        </AlertTitle>
      ))}
    </Alert>
  );
}

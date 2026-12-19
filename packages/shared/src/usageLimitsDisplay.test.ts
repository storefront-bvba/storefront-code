import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import * as DateTime from "effect/DateTime";
import "./testing/i18n.ts";
import { describe, expect, it } from "vite-plus/test";

import { formatResetsIn } from "./usageLimitsCopy.ts";

import { collectLimitPools, displayLimitWindows, type LimitAccount } from "./usageLimits.ts";
import {
  collectPoolUnavailableAccounts,
  limitPercentText,
  limitPercentWithTimeText,
  limitWindowSummary,
  limitWindowTimeText,
  poolTimeline,
  providerUsageLayout,
  shownPercent,
  resetTimeText,
  threadLimitWindows,
} from "./usageLimitsDisplay.ts";

const now = Date.parse("2026-09-03T12:00:00.000Z");

const session = {
  id: "five_hour",
  kind: "session",
  label: "Session",
  usedPercent: 40,
  windowDurationMins: 300,
  resetsAt: "2026-09-03T14:00:00.000Z",
} as const;
const weekly = {
  id: "seven_day",
  kind: "weekly",
  label: "Weekly",
  usedPercent: 10,
  windowDurationMins: 7 * 24 * 60,
  resetsAt: "2026-09-08T12:00:00.000Z",
} as const;

const account = (
  key: string,
  plan: string | undefined,
  windows: LimitAccount["limits"]["windows"],
): LimitAccount => ({
  key,
  driver: ProviderDriverKind.make("claudeAgent"),
  displayName: key,
  email: undefined,
  plan,
  accentColor: undefined,
  environments: [],
  sourceLabel: "Hub",
  redeem: null,
  limits: { checkedAt: "2026-09-03T11:00:00.000Z", windows },
});

const sessionPool = (accounts: readonly LimitAccount[]) =>
  collectLimitPools(accounts, now)[0]!.windows.find((window) => window.kind === "session")!;

describe("poolTimeline", () => {
  const weeklyPool = (accounts: readonly LimitAccount[]) =>
    collectLimitPools(accounts, now)[0]!.windows.find((window) => window.kind === "weekly")!;
  const at = (iso: string) => ({ ...weekly, resetsAt: iso });

  it("orders the bar by reset and fills each account's room with what it used", () => {
    const timeline = poolTimeline(
      weeklyPool([
        account("late", undefined, [{ ...at("2026-09-09T12:00:00.000Z"), usedPercent: 3 }]),
        account("soon", undefined, [{ ...at("2026-09-05T16:00:00.000Z"), usedPercent: 100 }]),
        account("mid", undefined, [{ ...at("2026-09-08T19:00:00.000Z"), usedPercent: 97 }]),
      ]),
      now,
    );

    expect(timeline.accounts.map((entry) => entry.member.account.key)).toEqual([
      "soon",
      "mid",
      "late",
    ]);
    expect(timeline.accounts.map((entry) => Math.round(entry.used * 100) / 100)).toEqual([
      33.33, 32.33, 1,
    ]);
    expect(timeline.accounts.map((entry) => entry.full)).toEqual([true, false, false]);
    expect(timeline.edges.map(Math.round)).toEqual([0, 33, 67, 100]);
    expect(timeline.usedPercent).toBe(67);
    // Two days and four hours of a seven-day window.
    expect(timeline.accounts[0]!.resetX).toBeCloseTo(52 / 168);
    // Right after the first reset, that account's third of the pool is free again.
    expect(timeline.afterNextReset).toEqual({
      at: Date.parse("2026-09-05T16:00:00.000Z"),
      usedPercent: 34,
    });
  });

  it("raises the account the hub sends new sessions to", () => {
    const timeline = poolTimeline(
      weeklyPool([
        { ...account("a", undefined, [weekly]), newSessions: true },
        account("b", undefined, [weekly]),
      ]),
      now,
    );

    expect(timeline.accounts.map((entry) => entry.newSessions)).toEqual([true, false]);
  });

  it("keeps an account's color when the reset order changes", () => {
    const colors = (soonFirst: boolean) =>
      Object.fromEntries(
        poolTimeline(
          weeklyPool([
            account("a", undefined, [at(soonFirst ? "2026-09-04T12:00:00.000Z" : weekly.resetsAt)]),
            account("b", undefined, [at(soonFirst ? weekly.resetsAt : "2026-09-04T12:00:00.000Z")]),
          ]),
          now,
        ).accounts.map((entry) => [entry.member.account.key, entry.series]),
      );

    expect(colors(true)).toEqual(colors(false));
  });

  it("splits a week into local days and a session into hours", () => {
    const week = poolTimeline(weeklyPool([account("a", undefined, [weekly])]), now);
    const hours = poolTimeline(sessionPool([account("a", undefined, [session])]), now);

    expect(week.unit).toBe("day");
    expect(week.bands.length).toBeGreaterThanOrEqual(7);
    expect(week.bands.length).toBeLessThanOrEqual(8);
    expect(week.bands[0]).toMatchObject({ from: 0, first: true, at: now });
    expect(week.bands[week.bands.length - 1]!.to).toBe(1);
    expect(hours.unit).toBe("hour");
    expect(hours.bands.length).toBeLessThanOrEqual(6);
  });

  it("warns when the first account resets within a day with a tenth or more unused", () => {
    const pool = (used: number) =>
      weeklyPool([
        account("a", undefined, [{ ...at("2026-09-04T06:00:00.000Z"), usedPercent: used }]),
        account("b", undefined, [weekly]),
      ]);

    expect(poolTimeline(pool(80), now).expiring?.leftPercent).toBe(20);
    expect(poolTimeline(pool(12.4355137348175), now).expiring?.leftPercent).toBe(88);
    expect(poolTimeline(pool(95), now).expiring).toBeNull();
    expect(
      poolTimeline(sessionPool([account("a", undefined, [session])]), now).expiring,
    ).toBeNull();
  });

  it("keeps account colors consistent across windows when a sub-window misses an account", () => {
    const accounts = [
      account("a@example.com", "Ultra", [
        weekly,
        { ...weekly, id: "seven_day_fable", label: "Weekly · Fable", usedPercent: 36 },
      ]),
      account("b@example.com", "Ultra", [weekly]),
      account("c@example.com", "Ultra", [
        weekly,
        { ...weekly, id: "seven_day_fable", label: "Weekly · Fable", usedPercent: 36 },
      ]),
    ];
    const [pool] = collectLimitPools(accounts, now);
    const layout = providerUsageLayout(pool!, displayLimitWindows(pool!), now);
    expect(layout.kind).toBe("paired");
    if (layout.kind !== "paired") return;
    const weeklySeries = new Map(
      layout.timeline.accounts.map((entry) => [entry.member.account.key, entry.series]),
    );
    const fableSeries = new Map(
      layout.subWindows[0]!.timeline.accounts.map((entry) => [
        entry.member.account.key,
        entry.series,
      ]),
    );
    expect(fableSeries.get("a@example.com")).toBe(weeklySeries.get("a@example.com"));
    expect(fableSeries.get("c@example.com")).toBe(weeklySeries.get("c@example.com"));
  });
});

describe("providerUsageLayout", () => {
  it("pairs Claude weekly and scoped Fable into one card", () => {
    const fable = { ...weekly, id: "seven_day_fable", label: "Weekly · Fable", usedPercent: 36 };
    const accounts = [
      account("a@example.com", "Ultra", [{ ...weekly, usedPercent: 100 }, fable]),
      account("b@example.com", "Ultra", [{ ...weekly, usedPercent: 76 }, fable]),
      account("c@example.com", "Ultra", [
        { ...weekly, usedPercent: 0 },
        { ...fable, usedPercent: 0 },
      ]),
    ];
    const [pool] = collectLimitPools(accounts, now);
    const layout = providerUsageLayout(pool!, displayLimitWindows(pool!), now);
    expect(layout.kind).toBe("paired");
    if (layout.kind !== "paired") return;
    expect(layout.primary.id).toBe("seven_day");
    expect(layout.subWindows).toHaveLength(1);
    expect(layout.subWindows[0]!.shortLabel).toBe("Fable");
    // a@ is 100% weekly -> 100% fable; b@ is 76% weekly -> 52% fable (24% weekly = 48% fable left).
    expect(layout.subWindows[0]!.timeline.usedPercent).toBe(51);
    expect(layout.subWindows[0]!.timeline.accounts.map((entry) => entry.usedPercent)).toEqual([
      100, 52, 0,
    ]);
    expect(layout.subWindows[0]!.timeline.accounts.map((entry) => entry.full)).toEqual([
      true,
      false,
      false,
    ]);
    expect(layout.extras).toEqual([]);
  });

  it("groups Antigravity into one card with Gemini first and Claude & GPT second", () => {
    const agyAccount: LimitAccount = {
      ...account("antigravity", "Google account", [
        {
          id: "3p-5h",
          kind: "session",
          label: "Claude and GPT models · 5-hour",
          usedPercent: 0,
          windowDurationMins: 300,
        },
        {
          id: "gemini-5h",
          kind: "session",
          label: "Gemini Models · 5-hour",
          usedPercent: 1,
          windowDurationMins: 300,
          resetsAt: "2026-09-03T15:56:00.000Z",
        },
        {
          id: "3p-weekly",
          kind: "weekly",
          label: "Claude and GPT models · Weekly",
          usedPercent: 12.4355137348175,
          windowDurationMins: 7 * 24 * 60,
          resetsAt: "2026-09-04T09:19:00.000Z",
        },
        {
          id: "gemini-weekly",
          kind: "weekly",
          label: "Gemini Models · Weekly",
          usedPercent: 13,
          windowDurationMins: 7 * 24 * 60,
          resetsAt: "2026-09-07T07:02:00.000Z",
        },
      ]),
      driver: ProviderDriverKind.make("antigravity"),
    };
    const [pool] = collectLimitPools([agyAccount], now);
    const layout = providerUsageLayout(pool!, displayLimitWindows(pool!), now);
    expect(layout.kind).toBe("buckets");
    if (layout.kind !== "buckets") return;
    expect(layout.buckets.map((bucket) => bucket.id)).toEqual(["gemini", "3p"]);
    expect(layout.buckets.map((bucket) => bucket.shortLabel)).toEqual(["Gemini", "Claude & GPT"]);
    expect(layout.buckets[0]!.weekly?.timeline.usedPercent).toBe(13);
    expect(layout.buckets[0]!.session?.timeline.usedPercent).toBe(1);
    expect(layout.buckets[1]!.weekly?.timeline.usedPercent).toBe(12);
    expect(layout.buckets[1]!.weekly?.timeline.expiring?.leftPercent).toBe(88);
    expect(layout.buckets[1]!.session?.timeline.usedPercent).toBe(0);
    // Pins follow chronological reset order even though Gemini renders first below.
    expect(layout.pins.map((pin) => pin.key)).toEqual(["3p", "gemini"]);
  });
});

describe("usage limit display", () => {
  it("flips quota and time to the share used", () => {
    expect(shownPercent(40, "remaining")).toBe(40);
    expect(shownPercent(40, "used")).toBe(60);
    expect(limitPercentText(40, "remaining")).toBe("40% left");
    expect(limitPercentText(40, "used")).toBe("60% used");
    expect(limitWindowTimeText(25, "remaining")).toBe("25% of the window left");
    expect(limitWindowTimeText(25, "used")).toBe("75% of the window passed");
    expect(limitPercentWithTimeText(40, 25, "used")).toBe("60% used · 75% of the window passed");
    expect(limitPercentWithTimeText(40, null, "used")).toBe("60% used");
  });

  it.each([
    ["remaining", null, null, "Session: 40% left"],
    ["remaining", 25, "resets in 2h", "Session: 40% left, 25% of the window left, resets in 2h"],
    ["used", null, "resets in 2h", "Session: 60% used, resets in 2h"],
    ["used", 25, null, "Session: 60% used, 75% of the window passed"],
  ] as const)("reads a %s window aloud", (display, timeLeft, resetsIn, expected) => {
    expect(
      limitWindowSummary({ label: "Session", remaining: 40, timeLeft, resetsIn }, display),
    ).toBe(expected);
  });
});

describe("threadLimitWindows", () => {
  const fable = {
    ...weekly,
    id: "seven_day_fable",
    label: "Weekly · Fable",
    usedPercent: 95,
    modelIds: ["claude-fable"],
  };

  it("keeps an instance's windows that count the thread's model", () => {
    const limits = { checkedAt: "2026-09-03T11:00:00.000Z", windows: [session, weekly, fable] };

    expect(
      threadLimitWindows({ kind: "instance", limits }, "claude-opus", now).map((window) => [
        window.label,
        window.remainingPercent,
      ]),
    ).toEqual([
      ["Session", 60],
      ["Weekly", 90],
    ]);
    expect(threadLimitWindows({ kind: "instance", limits }, "claude-fable", now)).toHaveLength(3);

    // Exhausted Weekly caps an instance's Fable remaining to 0%.
    const cappedLimits = {
      checkedAt: "2026-09-03T11:00:00.000Z",
      windows: [session, { ...weekly, usedPercent: 100 }, { ...fable, usedPercent: 36 }],
    };
    expect(
      threadLimitWindows({ kind: "instance", limits: cappedLimits }, "claude-fable", now).find(
        (entry) => entry.key === "weekly:seven_day_fable",
      ),
    ).toMatchObject({
      remainingPercent: 0,
      nextReset: { at: Date.parse(weekly.resetsAt), remainingPercent: 100 },
    });
  });

  it("reads pooled windows as the pool's remaining share", () => {
    const pool = collectLimitPools(
      [
        account("a", undefined, [session]),
        account("b", undefined, [{ ...session, usedPercent: 0 }]),
      ],
      now,
    )[0]!;

    expect(threadLimitWindows({ kind: "pool", windows: pool.windows }, null, now)).toEqual([
      {
        key: "session:five_hour",
        label: "Session",
        remainingPercent: 80,
        // Account a resets at 14:00 and gives back its 40% of half the pool.
        nextReset: { at: Date.parse("2026-09-03T14:00:00.000Z"), remainingPercent: 100 },
      },
    ]);
  });

  it("shows nothing for an account without readable limits", () => {
    const unavailable = {
      checkedAt: "2026-09-03T11:00:00.000Z",
      windows: [],
      unavailable: { reason: "probeFailed" as const },
    };

    expect(threadLimitWindows({ kind: "instance", limits: unavailable }, null, now)).toEqual([]);
    expect(threadLimitWindows(null, null, now)).toEqual([]);
  });

  it("knows each window's next reset, and a full window after it", () => {
    const limits = { checkedAt: "2026-09-03T11:00:00.000Z", windows: [session, weekly] };
    expect(
      threadLimitWindows({ kind: "instance", limits }, null, now).map((window) => window.nextReset),
    ).toEqual([
      { at: Date.parse("2026-09-03T14:00:00.000Z"), remainingPercent: 100 },
      { at: Date.parse("2026-09-08T12:00:00.000Z"), remainingPercent: 100 },
    ]);
    expect(
      threadLimitWindows({ kind: "instance", limits }, null, Date.parse("2026-09-04T00:00:00Z"))[0]
        ?.nextReset,
    ).toBeNull();
  });
});

describe("resetTimeText", () => {
  // Local wall-clock times: "today" is the reader's own calendar day. 7 Sept 2026 is a Monday.
  const pad = (value: number) => String(value).padStart(2, "0");
  // An ISO date-time without an offset parses as local time.
  const local = (day: number, hour: number, minute = 0) =>
    Date.parse(`2026-09-${pad(day)}T${pad(hour)}:${pad(minute)}:00`);
  const now = local(7, 11, 39);

  it("says the clock time of a reset later today, to the minute, never a countdown", () => {
    expect(resetTimeText(local(7, 20), now, "en")).toBe("at 20:00");
    expect(resetTimeText(local(7, 11, 47), now, "en")).toBe("at 11:47");
    expect(resetTimeText(local(7, 23, 59), now, "en")).toBe("at 23:59");
  });

  it("is what every reset text on the Usage page says", () => {
    const window = { resetsAt: DateTime.formatIso(DateTime.makeUnsafe(local(7, 20))) } as never;
    expect(formatResetsIn(window, now)).toBe("resets at 20:00");
    expect(formatResetsIn(window, now, undefined, "in")).toBe("at 20:00");
    expect(formatResetsIn(window, now, undefined, "refill")).toBe("↻ at 20:00");
  });

  it("names the weekday and time from tomorrow on, and the date from six days on", () => {
    expect(resetTimeText(local(8, 1), now, "en")).toBe("Tuesday 01:00");
    expect(resetTimeText(local(10, 18), now, "en")).toBe("Thursday 18:00");
    expect(resetTimeText(local(14, 18), now, "en")).toMatch(/Mon.*14.*18:00/);
  });
});

describe("threadLimitWindows for Antigravity", () => {
  const limits = {
    kind: "instance" as const,
    limits: {
      checkedAt: "2026-09-03T12:00:00.000Z",
      windows: [
        { id: "gemini-5h", kind: "session", label: "Gemini · 5-hour", usedPercent: 30 },
        { id: "gemini-weekly", kind: "weekly", label: "Gemini · Weekly", usedPercent: 10 },
        { id: "3p-5h", kind: "session", label: "Claude / GPT · 5-hour", usedPercent: 80 },
        { id: "3p-weekly", kind: "weekly", label: "Claude / GPT · Weekly", usedPercent: 50 },
      ],
    },
  } as const;

  it("shows only Gemini windows for Gemini models and 3p windows for Claude/GPT models", () => {
    expect(threadLimitWindows(limits, "gemini-4-neon", now).map((w) => w.key)).toEqual([
      "session:gemini-5h",
      "weekly:gemini-weekly",
    ]);
    expect(threadLimitWindows(limits, "claude-opus-5-5", now).map((w) => w.key)).toEqual([
      "session:3p-5h",
      "weekly:3p-weekly",
    ]);
  });
});

describe("collectPoolUnavailableAccounts and poolTimeline", () => {
  it("classifies HTTP 401 as loginExpired, keeps stable series colors, and computes activeFraction", () => {
    const presentations = new Map([
      [
        EnvironmentId.make("env-1"),
        {
          entry: { target: { label: "omarchy" } },
          serverConfig: {
            providers: [],
            usageLimitSources: [
              {
                id: UsageLimitSourceId.make("cpa"),
                kind: "cliproxy" as const,
                label: "CPA",
                checkedAt: "2026-09-03T12:00:00.000Z",
                accounts: [
                  {
                    id: "a.json",
                    driver: ProviderDriverKind.make("claudeAgent"),
                    email: "a@example.com",
                    plan: "Claude Ultra Subscription",
                    usageLimits: {
                      checkedAt: "2026-09-03T12:00:00.000Z",
                      windows: [{ ...weekly, usedPercent: 100 }],
                    },
                  },
                  {
                    id: "b.json",
                    driver: ProviderDriverKind.make("claudeAgent"),
                    email: "b@example.com",
                    plan: "Claude Ultra Subscription",
                    usageLimits: {
                      checkedAt: "2026-09-03T12:00:00.000Z",
                      windows: [{ ...weekly, usedPercent: 100 }],
                    },
                  },
                  {
                    id: "c.json",
                    driver: ProviderDriverKind.make("claudeAgent"),
                    email: "c@example.com",
                    plan: "Claude Ultra Subscription",
                    usageLimits: {
                      checkedAt: "2026-09-03T12:00:00.000Z",
                      windows: [],
                      unavailable: {
                        reason: "probeFailed" as const,
                        message: "The provider refused the hub request (HTTP 401).",
                      },
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    ]);

    const byDriver = collectPoolUnavailableAccounts(presentations);
    const claudeUnavailable = byDriver.get(ProviderDriverKind.make("claudeAgent")) ?? [];
    expect(claudeUnavailable).toHaveLength(1);
    expect(claudeUnavailable[0]).toMatchObject({
      name: "c@example.com",
      plan: "Claude Ultra Subscription",
      sourceLabel: "CPA",
      kind: "loginExpired",
    });

    const pool = collectLimitPools(
      [
        {
          ...account("a", undefined, [{ ...weekly, usedPercent: 100 }]),
          email: "a@example.com",
          driver: ProviderDriverKind.make("claudeAgent"),
        },
        {
          ...account("b", undefined, [{ ...weekly, usedPercent: 100 }]),
          email: "b@example.com",
          driver: ProviderDriverKind.make("claudeAgent"),
        },
      ],
      now,
    )[0]!;
    const timeline = poolTimeline(pool.windows[0]!, now, pool.accounts, claudeUnavailable);
    expect(timeline.usedPercent).toBe(100);
    expect(timeline.activeFraction).toBeCloseTo(2 / 3);
    expect(timeline.unavailable).toHaveLength(1);
    // Alphabetical palette: a=0, b=1, c=2.
    expect(timeline.accounts.map((entry) => entry.series)).toEqual([0, 1]);
    expect(timeline.unavailable[0]?.series).toBe(2);
  });
});

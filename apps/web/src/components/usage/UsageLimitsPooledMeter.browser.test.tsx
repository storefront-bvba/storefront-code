import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { UsageLimitsPooled } from "./UsageLimitsPooled";

// Storefront Code (fork): the pool timeline drawn as on the Expiring First status page.
const now = Date.parse("2026-11-29T13:00:00.000Z");
const hours = (count: number) => new Date(now + count * 3_600_000).toISOString();

function hubAccount(
  email: string,
  usedPercent: number,
  resetsAt: string,
  newSessions = false,
  fableUsedPercent?: number,
) {
  return {
    id: `${email}.json`,
    driver: ProviderDriverKind.make("claudeAgent"),
    email,
    plan: "Claude Ultra Subscription",
    ...(newSessions ? { newSessions: true } : {}),
    usageLimits: {
      checkedAt: hours(-1),
      windows: [
        {
          id: "seven_day",
          kind: "weekly" as const,
          label: "Weekly",
          usedPercent,
          resetsAt,
          windowDurationMins: 7 * 24 * 60,
        },
        ...(fableUsedPercent !== undefined
          ? [
              {
                id: "seven_day_fable",
                kind: "weekly" as const,
                label: "Weekly · Fable",
                usedPercent: fableUsedPercent,
                resetsAt,
                windowDurationMins: 7 * 24 * 60,
              },
            ]
          : []),
      ],
    },
  };
}

const presentations = new Map([
  [
    EnvironmentId.make("desk"),
    {
      entry: { target: { label: "Desk" } },
      serverConfig: {
        providers: [],
        usageLimitSources: [
          {
            id: UsageLimitSourceId.make("hub"),
            kind: "cliproxy" as const,
            label: "Hub",
            checkedAt: hours(-1),
            accounts: [
              hubAccount("late@example.com", 3, hours(153)),
              hubAccount("soon@example.com", 100, hours(52)),
              hubAccount("mid@example.com", 97, hours(127), true),
            ],
          },
        ],
      },
    },
  ],
]);

function sized(width: number): HTMLElement {
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  document.body.append(container);
  return container;
}

describe("UsageLimitsPooled pool timeline", () => {
  it("shows the pool used, the pool after its next reset, and each account in reset order", async () => {
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={now} />,
      {
        container: sized(1000),
      },
    );

    // The first 67% is the headline; the scale under the bar has one too, at the second edge.
    await expect.element(screen.getByText("67%", { exact: true }).first()).toBeVisible();
    await expect.element(screen.getByText("used", { exact: true })).toBeVisible();
    // Right after soon@ resets in 2d 4h its third of the pool is free again.
    await expect.element(screen.getByText("34%", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("in 2d 4h", { exact: true })).toBeVisible();

    const bar = screen.getByRole("img", { name: /^Pool 67% used/ });
    await expect
      .element(bar)
      .toHaveAccessibleName(
        "Pool 67% used: soon@example.com 100%, mid@example.com 97%, late@example.com 3%",
      );
    await expect
      .element(screen.getByRole("button", { name: "soon@example.com: 100% used" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "late@example.com resets in 6d 9h" }))
      .toBeVisible();
    await expect.element(screen.getByText("6d 9h", { exact: true })).toBeVisible();
  });

  it("lists each account and the one taking new sessions under Per account", async () => {
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={now} />,
      {
        container: sized(1000),
      },
    );

    await screen.getByRole("button", { name: "Per account" }).click();
    await expect
      .element(
        screen.getByRole("button", {
          name: /^mid@example\.com Claude Ultra Subscription 97% used resets .+ new sessions$/,
        }),
      )
      .toBeVisible();
  });

  it("turns the meter upright on a narrow screen, with names beside the resets", async () => {
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={now} />,
      {
        container: sized(380),
      },
    );

    await expect.element(screen.getByText("+7d", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("soon@example", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("new sessions", { exact: true })).toBeVisible();
  });

  it("opens an account's details from its part of the bar", async () => {
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={now} />,
      {
        container: sized(1000),
      },
    );

    await screen.getByRole("button", { name: "mid@example.com: 97% used" }).click();
    await expect.element(page.getByText("Claude Ultra Subscription").first()).toBeVisible();
  });

  it("combines Claude Weekly and Fable into one card with a paired Fable sub-bar", async () => {
    const pairedPresentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [],
            usageLimitSources: [
              {
                id: UsageLimitSourceId.make("hub"),
                kind: "cliproxy" as const,
                label: "Hub",
                checkedAt: hours(-1),
                accounts: [
                  hubAccount("soon@example.com", 100, hours(57), false, 36),
                  hubAccount("mid@example.com", 76, hours(83), true, 36),
                  hubAccount("late@example.com", 0, hours(150), false, 0),
                ],
              },
            ],
          },
        },
      ],
    ]);

    await using screen = await render(
      <UsageLimitsPooled presentations={pairedPresentations} now={now} />,
      { container: sized(900) },
    );

    await expect.element(screen.getByText("59%", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("51%", { exact: true })).toBeVisible();
    await expect
      .element(
        screen.getByRole("img", {
          name: "Fable · Pool 51% used: soon@example.com 100%, mid@example.com 52%, late@example.com 0%",
        }),
      )
      .toBeVisible();

    // Only one Per account collapsible for the combined Claude card.
    const toggles = screen.getByRole("button", { name: "Per account" });
    expect(toggles.elements()).toHaveLength(1);
    await toggles.click();
    await expect.element(screen.getByText("late@example.com", { exact: true })).toBeVisible();
  });

  it("marks Fable segments as 100% when Weekly is exhausted and projects reset refill", async () => {
    const cappedPresentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [],
            usageLimitSources: [
              {
                id: UsageLimitSourceId.make("hub"),
                kind: "cliproxy" as const,
                label: "Hub",
                checkedAt: hours(-1),
                accounts: [
                  hubAccount("soon@example.com", 100, hours(32), false, 36),
                  hubAccount("mid@example.com", 100, hours(58), false, 51),
                  hubAccount("late@example.com", 48, hours(125), true, 70),
                ],
              },
            ],
          },
        },
      ],
    ]);

    await using screen = await render(
      <UsageLimitsPooled presentations={cappedPresentations} now={now} />,
      { container: sized(900) },
    );

    // Weekly: (100 + 100 + 48) / 3 = 83%, after first reset 50%.
    await expect.element(screen.getByText("83%", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("50%", { exact: true })).toBeVisible();
    // Fable: (100 + 100 + 70) / 3 = 90%, after first reset 57%.
    await expect.element(screen.getByText("90%", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("57%", { exact: true })).toBeVisible();
    await expect
      .element(
        screen.getByRole("img", {
          name: "Fable · Pool 90% used: soon@example.com 100%, mid@example.com 100%, late@example.com 70%",
        }),
      )
      .toBeVisible();
    // Only late@ has Fable room left; exhausted accounts must not appear in Fable's free track.
    await expect
      .element(screen.getByRole("button", { name: "late@example.com: 30% left" }))
      .toBeVisible();
    expect(screen.getByRole("button", { name: "soon@example.com: 64% left" }).elements()).toEqual(
      [],
    );
    expect(screen.getByRole("button", { name: "mid@example.com: 49% left" }).elements()).toEqual(
      [],
    );
  });

  it("combines Antigravity into one card with Gemini first, Claude & GPT second, and rounded warning", async () => {
    const antigravityProvider: ServerProvider = {
      instanceId: ProviderInstanceId.make("antigravity"),
      driver: ProviderDriverKind.make("antigravity"),
      displayName: "Antigravity",
      enabled: true,
      installed: true,
      version: "1.5.22",
      status: "ready",
      auth: { status: "authenticated", label: "Google account" },
      checkedAt: hours(-1),
      models: [],
      slashCommands: [],
      skills: [],
      usageLimits: {
        checkedAt: hours(-1),
        windows: [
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
            resetsAt: hours(4),
            windowDurationMins: 300,
          },
          {
            id: "3p-weekly",
            kind: "weekly",
            label: "Claude and GPT models · Weekly",
            usedPercent: 12.4355137348175,
            resetsAt: hours(21.65),
            windowDurationMins: 7 * 24 * 60,
          },
          {
            id: "gemini-weekly",
            kind: "weekly",
            label: "Gemini Models · Weekly",
            usedPercent: 13,
            resetsAt: hours(91),
            windowDurationMins: 7 * 24 * 60,
          },
        ],
      },
    };
    const agyPresentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [antigravityProvider],
            usageLimitSources: [],
          },
        },
      ],
    ]);

    await using screen = await render(
      <UsageLimitsPooled presentations={agyPresentations} now={now} />,
      { container: sized(900) },
    );

    const geminiEl = screen.getByText("Gemini Models", { exact: true }).element();
    const claudeGptEl = screen.getByText("Claude and GPT models", { exact: true }).element();
    expect(geminiEl.compareDocumentPosition(claudeGptEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await expect
      .element(screen.getByText("Resets in 21h 39m with 88% still unused", { exact: true }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Gemini Models 5-hour: 1% used" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Claude and GPT models 5-hour: 0% used" }))
      .toBeVisible();
  });

  it("shows expired-login hub accounts clearly instead of 0% and excludes them from the active pool", async () => {
    const expiredPresentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [],
            usageLimitSources: [
              {
                id: UsageLimitSourceId.make("cpa"),
                kind: "cliproxy" as const,
                label: "CPA",
                checkedAt: hours(-1),
                accounts: [
                  hubAccount("soon@example.com", 100, hours(5), false, 100),
                  hubAccount("mid@example.com", 100, hours(31), false, 84),
                  {
                    id: "expired@example.com",
                    driver: ProviderDriverKind.make("claudeAgent"),
                    email: "expired@example.com",
                    plan: "Claude Ultra Subscription",
                    usageLimits: {
                      checkedAt: hours(-1),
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

    await using screen = await render(
      <UsageLimitsPooled presentations={expiredPresentations} now={now} />,
      { container: sized(900) },
    );

    // Active pool is 100% used (2 of 3 active), dropping to 50% after the first reset.
    await expect.element(screen.getByText("used (2 of 3 active)", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("50%", { exact: true }).first()).toBeVisible();
    // Red alert banner + unavailable bar segment + auto-opened Per account row.
    await expect.element(screen.getByRole("alert")).toBeVisible();
    await expect.element(screen.getByText("expired@example.com", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("unavailable", { exact: true })).toBeVisible();
  });

  it("renders vertical expired-login layout cleanly on narrow screens", async () => {
    const expiredPresentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [],
            usageLimitSources: [
              {
                id: UsageLimitSourceId.make("cpa"),
                kind: "cliproxy" as const,
                label: "CPA",
                checkedAt: hours(-1),
                accounts: [
                  hubAccount("soon@example.com", 100, hours(5), false, 100),
                  hubAccount("mid@example.com", 100, hours(31), false, 84),
                  {
                    id: "expired@example.com",
                    driver: ProviderDriverKind.make("claudeAgent"),
                    email: "expired@example.com",
                    plan: "Claude Ultra Subscription",
                    usageLimits: {
                      checkedAt: hours(-1),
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
    await using screen = await render(
      <UsageLimitsPooled presentations={expiredPresentations} now={now} />,
      { container: sized(390) },
    );
    await expect.element(screen.getByText("off", { exact: true })).toBeVisible();
  });
});

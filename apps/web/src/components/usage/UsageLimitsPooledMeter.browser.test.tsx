import { EnvironmentId, ProviderDriverKind, UsageLimitSourceId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { UsageLimitsPooled } from "./UsageLimitsPooled";

// Storefront Code (fork): the pool timeline drawn as on the Expiring First status page.
const now = Date.parse("2026-11-29T13:00:00.000Z");
const hours = (count: number) => new Date(now + count * 3_600_000).toISOString();

function hubAccount(email: string, usedPercent: number, resetsAt: string, newSessions = false) {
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
});

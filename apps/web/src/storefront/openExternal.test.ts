import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  openExternalViaLocalHost,
  shouldInterceptExternalAnchorClick,
  shouldOpenExternalViaLocalHost,
} from "./openExternal";

const localhostWin = {
  location: { hostname: "localhost", origin: "http://localhost:3773" },
};

const remoteWin = {
  location: {
    hostname: "omarchy.taila38105.ts.net",
    origin: "http://omarchy.taila38105.ts.net:3773",
  },
};

const electronWin = {
  desktopBridge: {},
  location: { hostname: "localhost", origin: "http://localhost:3773" },
};

function makeAnchor(href: string, target = "_blank", download = false) {
  return {
    href,
    target,
    hasAttribute: (name: string) => name === "download" && download,
  };
}

function makeEvent(
  overrides: Partial<Parameters<typeof shouldInterceptExternalAnchorClick>[0]> = {},
) {
  return {
    type: "click",
    button: 0,
    defaultPrevented: false,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides,
  };
}

describe("shouldOpenExternalViaLocalHost", () => {
  it("is true only for a non-Electron browser on loopback", () => {
    expect(shouldOpenExternalViaLocalHost(localhostWin)).toBe(true);
    expect(shouldOpenExternalViaLocalHost({ location: { hostname: "127.0.0.1" } })).toBe(true);
    expect(shouldOpenExternalViaLocalHost(remoteWin)).toBe(false);
    expect(shouldOpenExternalViaLocalHost(electronWin)).toBe(false);
    expect(shouldOpenExternalViaLocalHost(undefined)).toBe(false);
  });
});

describe("shouldInterceptExternalAnchorClick", () => {
  it("intercepts external _blank and cross-origin clicks on localhost", () => {
    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent(),
        makeAnchor("https://appstoreconnect.apple.com/apps", "_blank"),
        localhostWin,
      ),
    ).toBe("https://appstoreconnect.apple.com/apps");

    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent(),
        makeAnchor("https://developer.apple.com/", ""),
        localhostWin,
      ),
    ).toBe("https://developer.apple.com/");
  });

  it("ignores already-prevented clicks, in-app routes, downloads, and remote clients", () => {
    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent({ defaultPrevented: true }),
        makeAnchor("https://example.com/", "_blank"),
        localhostWin,
      ),
    ).toBeNull();

    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent(),
        makeAnchor("http://localhost:3773/settings", ""),
        localhostWin,
      ),
    ).toBeNull();

    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent(),
        makeAnchor("https://example.com/file.zip", "_blank", true),
        localhostWin,
      ),
    ).toBeNull();

    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent(),
        makeAnchor("https://example.com/", "_blank"),
        remoteWin,
      ),
    ).toBeNull();
  });

  it("intercepts middle-clicks via auxclick", () => {
    expect(
      shouldInterceptExternalAnchorClick(
        makeEvent({ type: "auxclick", button: 1 }),
        makeAnchor("https://example.com/", ""),
        localhostWin,
      ),
    ).toBe("https://example.com/");
  });
});

describe("openExternalViaLocalHost", () => {
  it("dispatches to the primary environment on localhost and falls back on non-localhost", async () => {
    const dispatch = vi.fn(async () => true);
    const envId = "env-local" as EnvironmentId;

    await expect(
      openExternalViaLocalHost("https://example.com/", {
        win: localhostWin,
        getPrimaryEnvironmentId: () => envId,
        dispatch,
      }),
    ).resolves.toBe(true);
    expect(dispatch).toHaveBeenCalledWith({
      environmentId: envId,
      url: "https://example.com/",
    });

    dispatch.mockClear();
    await expect(
      openExternalViaLocalHost("https://example.com/", {
        win: remoteWin,
        getPrimaryEnvironmentId: () => envId,
        dispatch,
      }),
    ).resolves.toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

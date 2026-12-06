import type * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  externalBrowserCommand,
  launchExternalUrl,
  normalizeExternalWebUrl,
} from "./openExternal.ts";

describe("normalizeExternalWebUrl", () => {
  it("accepts http and https URLs", () => {
    expect(normalizeExternalWebUrl("https://appstoreconnect.apple.com/apps")).toBe(
      "https://appstoreconnect.apple.com/apps",
    );
    expect(normalizeExternalWebUrl("  http://localhost:8080/foo?a=1#bar  ")).toBe(
      "http://localhost:8080/foo?a=1#bar",
    );
  });

  it("rejects non-web protocols, control characters and invalid URLs", () => {
    expect(normalizeExternalWebUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeExternalWebUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeExternalWebUrl("vscode://file/tmp/a.ts")).toBeNull();
    expect(normalizeExternalWebUrl("https://example.com/\nfoo")).toBeNull();
    expect(normalizeExternalWebUrl("")).toBeNull();
    expect(normalizeExternalWebUrl("not a url")).toBeNull();
  });
});

describe("externalBrowserCommand", () => {
  it("uses xdg-open on Linux only when a graphical session is present", () => {
    expect(
      externalBrowserCommand("linux", "https://example.com/", { WAYLAND_DISPLAY: "wayland-1" }),
    ).toEqual({ command: "xdg-open", args: ["https://example.com/"] });
    expect(externalBrowserCommand("linux", "https://example.com/", { DISPLAY: ":0" })).toEqual({
      command: "xdg-open",
      args: ["https://example.com/"],
    });
    expect(externalBrowserCommand("linux", "https://example.com/", {})).toBeNull();
  });

  it("picks open on macOS and rundll32 on Windows", () => {
    expect(externalBrowserCommand("darwin", "https://example.com/", {})).toEqual({
      command: "open",
      args: ["https://example.com/"],
    });
    expect(externalBrowserCommand("win32", "https://example.com/", {})).toEqual({
      command: "rundll32.exe",
      args: ["url.dll,FileProtocolHandler", "https://example.com/"],
    });
  });
});

describe("launchExternalUrl", () => {
  it("resolves true when the launcher exits with status 0", async () => {
    const child = Object.assign(new NodeEvents.EventEmitter(), {
      pid: 1234,
      unref: vi.fn(),
    }) as unknown as NodeChildProcess.ChildProcess;
    const spawnFn = vi.fn(() => {
      queueMicrotask(() => child.emit("exit", 0));
      return child;
    });

    await expect(
      launchExternalUrl("https://example.com/", {
        platform: "linux",
        env: { WAYLAND_DISPLAY: "wayland-1" },
        spawnFn,
      }),
    ).resolves.toBe(true);
    expect(spawnFn).toHaveBeenCalledWith(
      "xdg-open",
      ["https://example.com/"],
      expect.objectContaining({ WAYLAND_DISPLAY: "wayland-1" }),
    );
  });

  it("resolves false when the launcher exits non-zero or errors", async () => {
    const failing = Object.assign(new NodeEvents.EventEmitter(), {
      pid: 1235,
      unref: vi.fn(),
    }) as unknown as NodeChildProcess.ChildProcess;
    await expect(
      launchExternalUrl("https://example.com/", {
        platform: "linux",
        env: { DISPLAY: ":0" },
        spawnFn: () => {
          queueMicrotask(() => failing.emit("exit", 4));
          return failing;
        },
      }),
    ).resolves.toBe(false);

    const errored = Object.assign(new NodeEvents.EventEmitter(), {
      pid: undefined,
      unref: vi.fn(),
    }) as unknown as NodeChildProcess.ChildProcess;
    await expect(
      launchExternalUrl("https://example.com/", {
        platform: "linux",
        env: { DISPLAY: ":0" },
        spawnFn: () => {
          queueMicrotask(() => errored.emit("error", new Error("ENOENT")));
          return errored;
        },
      }),
    ).resolves.toBe(false);
  });

  it("unrefs and resolves true if the launcher stays running past the settle window", async () => {
    const unref = vi.fn();
    const staying = Object.assign(new NodeEvents.EventEmitter(), {
      pid: 9999,
      unref,
    }) as unknown as NodeChildProcess.ChildProcess;

    await expect(
      launchExternalUrl("https://example.com/", {
        platform: "linux",
        env: { WAYLAND_DISPLAY: "wayland-1" },
        spawnFn: () => staying,
        settleMs: 10,
      }),
    ).resolves.toBe(true);
    expect(unref).toHaveBeenCalledOnce();
  });
});

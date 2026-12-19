import { describe, expect, it } from "vite-plus/test";

import { externalBrowserCommand, normalizeExternalWebUrl } from "./openExternal.ts";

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

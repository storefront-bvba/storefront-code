// Storefront Code (fork): launch an http(s) URL in the host's default browser so a local
// standalone/isolated webapp window hands links off to the user's real browser profile.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const MAX_EXTERNAL_URL_LENGTH = 8_192;
const LAUNCH_SETTLE_MS = 1_500;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export interface ExternalBrowserCommand {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
}

/** Accepts strictly http(s) URLs with no control characters; returns the canonical href. */
export function normalizeExternalWebUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_EXTERNAL_URL_LENGTH) return null;
  if (CONTROL_CHAR_RE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/** Platform command to open an http(s) URL in the user's default system browser. */
export function externalBrowserCommand(
  platform: NodeJS.Platform,
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): ExternalBrowserCommand | null {
  switch (platform) {
    case "linux": {
      const hasGraphicalSession = Boolean(env.WAYLAND_DISPLAY?.trim() || env.DISPLAY?.trim());
      if (!hasGraphicalSession) return null;
      return { command: "xdg-open", args: [url] };
    }
    case "darwin":
      return { command: "open", args: [url] };
    case "win32":
      return { command: "rundll32.exe", args: ["url.dll,FileProtocolHandler", url] };
    default:
      return null;
  }
}

/**
 * Hyprland restarts leave the service's inherited HYPRLAND_INSTANCE_SIGNATURE stale, which stops
 * Omarchy's browser launcher from focusing Chrome. Pick the newest live directory when stale.
 */
function withLiveHyprlandSignature(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): NodeJS.ProcessEnv {
  if (platform !== "linux") return env;
  const runtimeDir = env.XDG_RUNTIME_DIR?.trim();
  if (!runtimeDir) return env;
  const hyprDir = NodePath.join(runtimeDir, "hypr");
  const current = env.HYPRLAND_INSTANCE_SIGNATURE?.trim();
  if (current && NodeFS.existsSync(NodePath.join(hyprDir, current))) {
    return env;
  }
  try {
    const candidates = NodeFS.readdirSync(hyprDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const full = NodePath.join(hyprDir, entry.name);
        return { name: entry.name, mtimeMs: NodeFS.statSync(full).mtimeMs };
      })
      .toSorted((a, b) => b.mtimeMs - a.mtimeMs);
    const live = candidates[0]?.name;
    if (!live) return env;
    return { ...env, HYPRLAND_INSTANCE_SIGNATURE: live };
  } catch {
    return env;
  }
}

export type SpawnExternal = (
  command: string,
  args: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv,
) => NodeChildProcess.ChildProcess;

const defaultSpawnExternal: SpawnExternal = (command, args, env) =>
  NodeChildProcess.spawn(command, args, {
    detached: true,
    stdio: "ignore",
    shell: false,
    env,
  });

/**
 * Spawns the host's default browser for `url`. Resolves `false` on headless hosts or immediate
 * launch errors so the caller can fall back to `window.open`.
 */
export function launchExternalUrl(
  rawUrl: string,
  options: {
    readonly platform: NodeJS.Platform;
    readonly env?: NodeJS.ProcessEnv;
    readonly spawnFn?: SpawnExternal;
    readonly settleMs?: number;
  },
): Promise<boolean> {
  const url = normalizeExternalWebUrl(rawUrl);
  if (url === null) return Promise.resolve(false);
  const env = withLiveHyprlandSignature(options.env ?? process.env, options.platform);
  const spec = externalBrowserCommand(options.platform, url, env);
  if (spec === null) return Promise.resolve(false);

  const spawnFn = options.spawnFn ?? defaultSpawnExternal;
  const settleMs = options.settleMs ?? LAUNCH_SETTLE_MS;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (opened: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(opened);
    };

    let child: NodeChildProcess.ChildProcess;
    try {
      child = spawnFn(spec.command, spec.args, env);
    } catch {
      resolve(false);
      return;
    }

    const timer = setTimeout(() => {
      child.unref?.();
      finish(child.pid !== undefined);
    }, settleMs);
    timer.unref?.();

    child.once("error", () => finish(false));
    child.once("exit", (code) => {
      finish(code === 0);
    });
  });
}

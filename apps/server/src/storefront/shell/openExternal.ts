// Storefront Code (fork): launch an http(s) URL in the host's default browser so a local
// standalone/isolated webapp window hands links off to the user's real browser profile.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

const MAX_EXTERNAL_URL_LENGTH = 8_192;
const LAUNCH_SETTLE_DURATION = "5 seconds";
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
const withLiveHyprlandSignature = Effect.fn("storefrontShell.withLiveHyprlandSignature")(function* (
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
) {
  if (platform !== "linux") return env;
  const runtimeDir = env.XDG_RUNTIME_DIR?.trim();
  if (!runtimeDir) return env;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const hyprDir = path.join(runtimeDir, "hypr");
  const current = env.HYPRLAND_INSTANCE_SIGNATURE?.trim();
  if (current) {
    const currentExists = yield* fs
      .exists(path.join(hyprDir, current))
      .pipe(Effect.orElseSucceed(() => false));
    if (currentExists) return env;
  }
  const entries = yield* fs.readDirectory(hyprDir).pipe(Effect.orElseSucceed(() => []));
  const stats = yield* Effect.forEach(entries, (name) =>
    fs.stat(path.join(hyprDir, name)).pipe(
      Effect.map((info) =>
        info.type === "Directory"
          ? {
              name,
              mtimeMs: Option.match(info.mtime, { onNone: () => 0, onSome: (d) => d.getTime() }),
            }
          : null,
      ),
      Effect.orElseSucceed(() => null),
    ),
  );
  const live = stats
    .filter((entry): entry is { readonly name: string; readonly mtimeMs: number } => entry !== null)
    .toSorted((a, b) => b.mtimeMs - a.mtimeMs)[0]?.name;
  return live ? { ...env, HYPRLAND_INSTANCE_SIGNATURE: live } : env;
});

/**
 * Spawns the host's default browser for `url`. Resolves `false` on headless hosts or immediate
 * launch errors so the caller can fall back to `window.open`.
 */
export const launchExternalUrl = Effect.fn("storefrontShell.launchExternalUrl")(function* (
  rawUrl: string,
  options: {
    readonly platform: NodeJS.Platform;
    readonly env?: NodeJS.ProcessEnv;
  },
) {
  const url = normalizeExternalWebUrl(rawUrl);
  if (url === null) return false;
  const env = yield* withLiveHyprlandSignature(options.env ?? process.env, options.platform);
  const spec = externalBrowserCommand(options.platform, url, env);
  if (spec === null) return false;

  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const child = yield* spawner.spawn(
        ChildProcess.make(spec.command, spec.args, {
          detached: true,
          shell: false,
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
          env,
          extendEnv: false,
        }),
      );
      const exited = yield* child.exitCode.pipe(Effect.timeoutOption(LAUNCH_SETTLE_DURATION));
      return Option.match(exited, {
        onNone: () => true,
        onSome: (code) => Number(code) === 0,
      });
    }),
  ).pipe(Effect.orElseSucceed(() => false));
});

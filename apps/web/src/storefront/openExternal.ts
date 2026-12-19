// Storefront Code (fork): when running the web UI on localhost (e.g. an isolated Chrome --app
// window), hand external http(s) links to the local host so they open in the user's real browser
// with their profile and extensions, while remote clients keep normal browser link handling.
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import { executeConnectedEnvironmentHttpRequest } from "@t3tools/client-runtime/state/environmentHttpAuth";
import { createRuntimeCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { StorefrontOpenExternalResult } from "@t3tools/contracts/storefrontShell";
import { isLoopbackHost } from "@t3tools/shared/preview";
import { isWebUrl } from "@t3tools/shared/url";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";

import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readPrimaryEnvironmentId } from "../state/environments";

const REQUEST_TIMEOUT_MS = 5_000;
const decodeResult = Schema.decodeUnknownEffect(StorefrontOpenExternalResult);

const decodeResponse = Effect.fnUntraced(function* (
  response: HttpClientResponse.HttpClientResponse,
) {
  if (response.status !== 200) return false;
  const decoded = yield* decodeResult(yield* response.json);
  return decoded.opened;
});

const openExternalOnEnvironment = createRuntimeCommand(connectionAtomRuntime, {
  label: "storefront:open-external",
  execute: (input: { readonly environmentId: EnvironmentId; readonly url: string }) =>
    Effect.flatMap(EnvironmentRegistry.EnvironmentRegistry, (registry) =>
      registry.run(
        input.environmentId,
        executeConnectedEnvironmentHttpRequest({
          group: "storefrontShell",
          method: "POST",
          url: (urls) => urls.openExternal(),
          request: ({ client, headers }) =>
            client.openExternal({
              headers,
              payload: { url: input.url },
              responseMode: "response-only",
            }),
          timeoutMs: REQUEST_TIMEOUT_MS,
          requestInit: { redirect: "error" },
          isUnauthorizedResponse: (response) => response.status === 401,
        }),
      ),
    ).pipe(
      Effect.flatMap(decodeResponse),
      Effect.orElseSucceed(() => false),
    ),
});

export interface WindowLocationLike {
  readonly hostname: string;
  readonly origin?: string;
}

export interface BrowserWindowLike {
  readonly desktopBridge?: unknown;
  readonly location?: WindowLocationLike;
}

/** True only in a non-Electron browser loaded directly from this machine's loopback server. */
export function shouldOpenExternalViaLocalHost(
  win: BrowserWindowLike | undefined = typeof window === "undefined" ? undefined : window,
): boolean {
  if (!win || win.desktopBridge) return false;
  const hostname = win.location?.hostname;
  return typeof hostname === "string" && hostname.length > 0 && isLoopbackHost(hostname);
}

/**
 * Asks the local host server to open `url` in the system default browser.
 * Returns `false` when not on localhost, unsupported (404), or headless, so the caller can fall
 * back to `window.open`.
 */
export async function openExternalViaLocalHost(
  url: string,
  options?: {
    readonly win?: BrowserWindowLike | undefined;
    readonly getPrimaryEnvironmentId?: () => EnvironmentId | null;
    readonly dispatch?: (input: {
      readonly environmentId: EnvironmentId;
      readonly url: string;
    }) => Promise<boolean>;
  },
): Promise<boolean> {
  if (!shouldOpenExternalViaLocalHost(options?.win) || !isWebUrl(url)) return false;
  const environmentId = (options?.getPrimaryEnvironmentId ?? readPrimaryEnvironmentId)();
  if (environmentId === null) return false;
  try {
    if (options?.dispatch) {
      return await options.dispatch({ environmentId, url });
    }
    return await Effect.runPromise(
      openExternalOnEnvironment
        .run(appAtomRegistry, { environmentId, url })
        .pipe(Effect.orElseSucceed(() => false)),
    );
  } catch {
    return false;
  }
}

export interface AnchorClickEventLike {
  readonly type: string;
  readonly button: number;
  readonly defaultPrevented: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export interface AnchorElementLike {
  readonly href: string;
  readonly target: string;
  hasAttribute(name: string): boolean;
}

/**
 * Decides whether a native `<a href>` click in a localhost web window should be routed to the host
 * system browser instead of opening inside the isolated Chrome `--app` profile.
 */
export function shouldInterceptExternalAnchorClick(
  event: AnchorClickEventLike,
  anchor: AnchorElementLike | null,
  win: BrowserWindowLike | undefined = typeof window === "undefined" ? undefined : window,
): string | null {
  if (event.defaultPrevented || !anchor || !shouldOpenExternalViaLocalHost(win)) return null;
  if (event.type === "click" && event.button !== 0) return null;
  if (event.type === "auxclick" && event.button !== 1) return null;
  if (anchor.hasAttribute("download")) return null;

  const href = anchor.href;
  if (!href || !isWebUrl(href)) return null;

  const target = anchor.target.trim().toLowerCase();
  const isNewWindowTarget = target === "_blank";
  const hasNewTabModifier =
    event.type === "auxclick" || event.metaKey || event.ctrlKey || event.shiftKey;

  let isCrossOrigin = false;
  try {
    const origin = win?.location?.origin;
    if (origin) {
      isCrossOrigin = new URL(href).origin !== origin;
    }
  } catch {
    return null;
  }

  if (!isNewWindowTarget && !isCrossOrigin && !hasNewTabModifier) return null;
  return href;
}

/**
 * Installs bubble-phase click/auxclick listeners on `document` so any external `<a href>` that was
 * not already handled by React (in-app preview, PR/issue panels, file links) opens in the host's
 * real default browser.
 */
export function installLocalHostExternalLinkInterceptor(options?: {
  readonly doc?: Document;
  readonly win?: BrowserWindowLike;
  readonly getPrimaryEnvironmentId?: () => EnvironmentId | null;
  readonly openExternal?: (url: string) => Promise<void>;
}): () => void {
  const doc = options?.doc ?? (typeof document === "undefined" ? undefined : document);
  const win = options?.win ?? (typeof window === "undefined" ? undefined : window);
  if (!doc || typeof doc.addEventListener !== "function" || !shouldOpenExternalViaLocalHost(win)) {
    return () => {};
  }

  const getPrimaryEnvironmentId = options?.getPrimaryEnvironmentId ?? readPrimaryEnvironmentId;
  const openExternal =
    options?.openExternal ??
    (async (url: string) => {
      const opened = await openExternalViaLocalHost(url, { win, getPrimaryEnvironmentId });
      if (!opened && typeof window !== "undefined") {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    });

  const handle = (event: MouseEvent) => {
    const target = event.target;
    const anchor = target instanceof Element ? target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement)) return;
    if (getPrimaryEnvironmentId() === null) return;
    const href = shouldInterceptExternalAnchorClick(event, anchor, win);
    if (href === null) return;
    event.preventDefault();
    void openExternal(href);
  };

  doc.addEventListener("click", handle);
  doc.addEventListener("auxclick", handle);
  return () => {
    doc.removeEventListener("click", handle);
    doc.removeEventListener("auxclick", handle);
  };
}

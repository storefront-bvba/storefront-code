// Storefront Code (fork): the storefrontShell open-external endpoint. Launches the host's default
// browser for http(s) links from a local standalone webapp; requires the operate scope.
import { AuthOrchestrationOperateScope, EnvironmentHttpApi } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import {
  annotateEnvironmentRequest,
  failEnvironmentInvalidRequest,
  requireEnvironmentScope,
} from "../../auth/http.ts";
import { launchExternalUrl, normalizeExternalWebUrl } from "./openExternal.ts";

export const layer = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "storefrontShell",
  Effect.fnUntraced(function* (handlers) {
    const platform = yield* HostProcess.Platform;
    return handlers.handle(
      "openExternal",
      Effect.fn("environment.storefrontShell.openExternal")(function* (args) {
        yield* annotateEnvironmentRequest(args.endpoint.name);
        yield* requireEnvironmentScope(AuthOrchestrationOperateScope);
        const normalized = normalizeExternalWebUrl(args.payload.url);
        if (normalized === null) {
          return yield* failEnvironmentInvalidRequest("invalid_url");
        }
        const opened = yield* Effect.promise(() => launchExternalUrl(normalized, { platform }));
        return { opened };
      }),
    );
  }),
);

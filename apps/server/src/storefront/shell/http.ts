// Storefront Code (fork): the storefrontShell open-external endpoint. Launches the host's default
// browser for http(s) links from a local standalone webapp; requires the operate scope.
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { EnvironmentHttpApi } from "@t3tools/contracts/environmentHttp";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import { annotateEnvironmentRequest, requireEnvironmentScope } from "../../auth/http.ts";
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
          return { opened: false };
        }
        const opened = yield* launchExternalUrl(normalized, { platform });
        return { opened };
      }),
    );
  }),
);

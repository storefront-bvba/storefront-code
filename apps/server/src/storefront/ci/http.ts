// Storefront Code (fork): the storefrontCi read-only endpoint returning per-project default-branch
// GitHub Actions CI status so the sidebar can show running and failed badges.
import { AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import { EnvironmentHttpApi } from "@t3tools/contracts/environmentHttp";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import { annotateEnvironmentRequest, requireEnvironmentScope } from "../../auth/http.ts";
import * as HostCiStatus from "./HostCiStatus.ts";

const layerGroup = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "storefrontCi",
  Effect.fnUntraced(function* (handlers) {
    const ci = yield* HostCiStatus.HostCiStatus;
    return handlers.handle(
      "status",
      Effect.fn("environment.storefrontCi.status")(function* (args) {
        yield* annotateEnvironmentRequest(args.endpoint.name);
        yield* requireEnvironmentScope(AuthOrchestrationReadScope);
        return yield* ci.status;
      }),
    );
  }),
);

export const layer = layerGroup.pipe(Layer.provide(HostCiStatus.layer));

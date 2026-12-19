// Storefront Code (fork): fetch per-project default-branch CI status over the phone's authenticated
// connection to each host. An upstream host without `/api/storefront/ci` answers 404 (Unsupported).
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { StorefrontCiStatusResponse } from "@t3tools/contracts/storefrontCi";
import { executeConnectedEnvironmentHttpRequest } from "@t3tools/client-runtime/state/environmentHttpAuth";
import { createEnvironmentCommand } from "@t3tools/client-runtime/state/runtime";
import * as Effect from "effect/Effect";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";

import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { answer, type HostAnswer, type RequestError, settle } from "../push/hostPushClient";

const REQUEST_TIMEOUT_MS = 20_000;

const statusCommand = createEnvironmentCommand(connectionAtomRuntime, {
  label: "storefrontCiStatus",
  execute: () =>
    executeConnectedEnvironmentHttpRequest<
      "storefrontCi",
      HttpClientResponse.HttpClientResponse,
      RequestError,
      never
    >({
      group: "storefrontCi",
      method: "GET",
      url: (urls) => urls.status(),
      timeoutMs: REQUEST_TIMEOUT_MS,
      requestInit: { redirect: "error" },
      isUnauthorizedResponse: (response) => response.status === 401,
      request: ({ client, headers }) => client.status({ headers, responseMode: "response-only" }),
    }).pipe(Effect.flatMap(answer(StorefrontCiStatusResponse))),
});

export function readHostCiStatus(
  environmentId: EnvironmentId,
): Promise<HostAnswer<StorefrontCiStatusResponse>> {
  return Effect.runPromise(
    settle(statusCommand.run(appAtomRegistry, { environmentId, input: undefined })),
  );
}

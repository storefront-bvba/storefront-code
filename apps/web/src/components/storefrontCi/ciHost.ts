// Storefront Code (fork): read per-project default-branch CI status from one host over the
// client's authenticated connection. An upstream host without `/api/storefront/ci` answers 404.
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import { executeConnectedEnvironmentHttpRequest } from "@t3tools/client-runtime/state/environmentHttpAuth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { StorefrontCiStatusResponse } from "@t3tools/contracts/storefrontCi";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";

const REQUEST_TIMEOUT_MS = 20_000;

export type CiStatusRead =
  | { readonly _tag: "Ok"; readonly status: StorefrontCiStatusResponse }
  | { readonly _tag: "Unsupported" };

export class CiHostRefused extends Schema.TaggedError<CiHostRefused>()("CiHostRefused", {
  status: Schema.Number,
}) {}

const decodeStatus = Schema.decodeUnknownEffect(StorefrontCiStatusResponse);

const answer = Effect.fnUntraced(function* (response: HttpClientResponse.HttpClientResponse) {
  if (response.status === 404)
    return { _tag: "Unsupported" } satisfies CiStatusRead as CiStatusRead;
  if (response.status !== 200) return yield* new CiHostRefused({ status: response.status });
  const status = yield* decodeStatus(yield* response.json);
  return { _tag: "Ok", status } satisfies CiStatusRead as CiStatusRead;
});

type CiRequest<E> = Parameters<
  typeof executeConnectedEnvironmentHttpRequest<
    "storefrontCi",
    HttpClientResponse.HttpClientResponse,
    E,
    never
  >
>[0];

const send = <E>(
  environmentId: EnvironmentId,
  input: Pick<CiRequest<E>, "method" | "url" | "request">,
) =>
  Effect.flatMap(EnvironmentRegistry.EnvironmentRegistry, (registry) =>
    registry.run(
      environmentId,
      executeConnectedEnvironmentHttpRequest({
        ...input,
        group: "storefrontCi",
        timeoutMs: REQUEST_TIMEOUT_MS,
        requestInit: { redirect: "error" },
        isUnauthorizedResponse: (response) => response.status === 401,
      }),
    ),
  ).pipe(Effect.flatMap(answer));

export const readCiStatus = (environmentId: EnvironmentId) =>
  send(environmentId, {
    method: "GET",
    url: (urls) => urls.status(),
    request: ({ client, headers }) => client.status({ headers, responseMode: "response-only" }),
  });

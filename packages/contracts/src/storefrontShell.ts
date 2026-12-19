// Storefront Code (fork): open an external http(s) URL in the host's default system browser,
// so a local standalone/isolated webapp window opens links in the user's real browser profile.
import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";

// Types only: environmentHttp.ts adds this group, so a value import would be a cycle.
import type * as EnvironmentConnectHttp from "./environmentConnectHttp.ts";
import type * as EnvironmentHttp from "./environmentHttp.ts";

const OptionalBearerHeaders = Schema.Struct({
  authorization: Schema.optionalKey(Schema.String),
  dpop: Schema.optionalKey(Schema.String),
});

export const StorefrontOpenExternalRequest = Schema.Struct({
  url: Schema.String,
});
export type StorefrontOpenExternalRequest = typeof StorefrontOpenExternalRequest.Type;

export const StorefrontOpenExternalResult = Schema.Struct({
  opened: Schema.Boolean,
});
export type StorefrontOpenExternalResult = typeof StorefrontOpenExternalResult.Type;

export interface StorefrontShellHttpApiDependencies {
  readonly auth: typeof EnvironmentHttp.EnvironmentAuthenticatedAuth;
  readonly requestInvalid: typeof EnvironmentHttp.EnvironmentRequestInvalidError;
  readonly scopeRequired: typeof EnvironmentConnectHttp.EnvironmentScopeRequiredError;
  readonly internal: typeof EnvironmentHttp.EnvironmentInternalError;
}

/** Built by environmentHttp.ts with its own middleware and errors, so both sides share them. */
export const makeStorefrontShellHttpApi = (deps: StorefrontShellHttpApiDependencies) => {
  const errors = [deps.requestInvalid, deps.scopeRequired, deps.internal] as const;
  return HttpApiGroup.make("storefrontShell").add(
    HttpApiEndpoint.post("openExternal", "/api/storefront/shell/open-external", {
      headers: OptionalBearerHeaders,
      payload: StorefrontOpenExternalRequest,
      success: StorefrontOpenExternalResult,
      error: errors,
    }).middleware(deps.auth),
  );
};

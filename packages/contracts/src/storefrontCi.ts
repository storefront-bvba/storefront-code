// Storefront Code (fork): per-project default-branch GitHub Actions CI status, polled by clients
// so the sidebar can surface running/deploying and failed CI badges without noise when green.
import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";

import { ProjectId } from "./baseSchemas.ts";
// Types only: environmentHttp.ts adds this group, so a value import would be a cycle.
import type * as EnvironmentConnectHttp from "./environmentConnectHttp.ts";
import type * as EnvironmentHttp from "./environmentHttp.ts";

const OptionalBearerHeaders = Schema.Struct({
  authorization: Schema.optionalKey(Schema.String),
  dpop: Schema.optionalKey(Schema.String),
});

export const StorefrontProjectCiState = Schema.Literals(["running", "failed", "green"]);
export type StorefrontProjectCiState = typeof StorefrontProjectCiState.Type;

export const StorefrontProjectCiStatus = Schema.Struct({
  projectId: ProjectId,
  repo: Schema.String,
  branch: Schema.String,
  state: StorefrontProjectCiState,
  runId: Schema.Number,
  workflowName: Schema.String,
  displayTitle: Schema.String,
  headSha: Schema.String,
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  queuedCount: Schema.Number,
  startedAt: Schema.String,
  updatedAt: Schema.String,
  url: Schema.String,
});
export type StorefrontProjectCiStatus = typeof StorefrontProjectCiStatus.Type;

export const StorefrontCiStatusResponse = Schema.Struct({
  checkedAt: Schema.String,
  projects: Schema.Array(StorefrontProjectCiStatus),
});
export type StorefrontCiStatusResponse = typeof StorefrontCiStatusResponse.Type;

export interface StorefrontCiHttpApiDependencies {
  readonly auth: typeof EnvironmentHttp.EnvironmentAuthenticatedAuth;
  readonly requestInvalid: typeof EnvironmentHttp.EnvironmentRequestInvalidError;
  readonly scopeRequired: typeof EnvironmentConnectHttp.EnvironmentScopeRequiredError;
  readonly internal: typeof EnvironmentHttp.EnvironmentInternalError;
}

/** Built by environmentHttp.ts with its own middleware and errors, so both sides share them. */
export const makeStorefrontCiHttpApi = (deps: StorefrontCiHttpApiDependencies) => {
  const errors = [deps.requestInvalid, deps.scopeRequired, deps.internal] as const;
  return HttpApiGroup.make("storefrontCi").add(
    HttpApiEndpoint.get("status", "/api/storefront/ci", {
      headers: OptionalBearerHeaders,
      success: StorefrontCiStatusResponse,
      error: errors,
    }).middleware(deps.auth),
  );
};

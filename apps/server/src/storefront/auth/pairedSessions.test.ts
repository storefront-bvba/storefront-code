import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";

import * as EnvironmentAuth from "../../auth/EnvironmentAuth.ts";
import * as ServerSecretStore from "../../auth/ServerSecretStore.ts";
import * as SessionStore from "../../auth/SessionStore.ts";
import * as ServerConfig from "../../config.ts";
import * as ServerEnvironment from "../../environment/ServerEnvironment.ts";
import * as SqlitePersistence from "../../persistence/Sqlite.ts";
import * as ManagedPolicy from "../../policy/ManagedPolicy.ts";
import { applyPairedSessionWindow } from "./pairedSessions.ts";

const layerAuth = Layer.mergeAll(EnvironmentAuth.layer, SessionStore.layer).pipe(
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provideMerge(SqlitePersistence.layerMemory),
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ServerEnvironment.layerIdentity),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-paired-sessions-test-" })),
  Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  Layer.provideMerge(TestClock.layer()),
);

const pairBrowser = Effect.gen(function* () {
  const auth = yield* EnvironmentAuth.EnvironmentAuth;
  const { cookieName } = yield* SessionStore.SessionStore;
  const pairing = yield* auth.issuePairingCredential();
  const { sessionToken } = yield* auth.createBrowserSession(pairing.credential, {
    deviceType: "desktop",
  });
  const open = auth.getSessionState({
    headers: {},
    cookies: { [cookieName]: sessionToken },
  } as unknown as HttpServerRequest.HttpServerRequest);
  return { open, sessionToken };
});

const DAY = 24 * 60 * 60 * 1000;

it.effect("keeps a paired browser signed in while it is used, until it is idle or revoked", () =>
  Effect.gen(function* () {
    const sessions = yield* SessionStore.SessionStore;
    const used = yield* pairBrowser;
    const idle = yield* pairBrowser;
    for (let use = 0; use < 4; use++) {
      yield* TestClock.adjust("300 days");
      const state = yield* used.open;
      expect(state.authenticated).toBe(true);
      expect(state.expiresAt?.epochMilliseconds).toBe(((use + 1) * 300 + 365) * DAY);
    }
    expect((yield* idle.open).authenticated).toBe(false);

    const { sessionId } = yield* sessions.verify(used.sessionToken);
    yield* sessions.revoke(sessionId);
    expect((yield* used.open).authenticated).toBe(false);
  }).pipe(Effect.provide(layerAuth)),
);

it.effect("restores sessions that ended under the old 30 days, but not revoked or idle ones", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sessions = yield* SessionStore.SessionStore;
    const paired = yield* pairBrowser;
    const revoked = yield* pairBrowser;
    yield* sessions.revoke((yield* sessions.verify(revoked.sessionToken)).sessionId);
    const mcp = yield* sessions.issue({ subject: "mcp-client", method: "bearer-access-token" });
    yield* sql`UPDATE auth_sessions SET expires_at = '1970-01-31T00:00:00.000Z'`;
    yield* TestClock.adjust("31 days");
    expect((yield* paired.open).authenticated).toBe(false);

    yield* applyPairedSessionWindow(sql);
    const state = yield* paired.open;
    expect(state.authenticated).toBe(true);
    expect((yield* revoked.open).authenticated).toBe(false);
    expect((yield* Effect.flip(sessions.verify(mcp.token)))._tag).toBe("SessionTokenExpiredError");

    yield* TestClock.adjust("400 days");
    yield* applyPairedSessionWindow(sql);
    expect((yield* paired.open).authenticated).toBe(false);
  }).pipe(Effect.provide(layerAuth)),
);

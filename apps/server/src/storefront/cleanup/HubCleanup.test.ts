/* oxlint-disable t3code/no-mock-soup-in-tests -- pre-existing fork test */
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import { TextGenerationError } from "@t3tools/contracts/git";
import {
  DEFAULT_SPEECH_POST_PROCESSING_PROMPT,
  type EnvironmentSpeechPostProcessingRequest,
} from "@t3tools/contracts/speech";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type * as NetAddress from "effect/net/NetAddress";
import { expect } from "vite-plus/test";

import { SpeechPostProcessing } from "../../speech/postProcessing.ts";
import { SpeechOperationError } from "../../speech/SpeechService.ts";
import * as HubCleanup from "./HubCleanup.ts";

const TOKEN = "test-hub-token-0123456789";
const isTextGenerationError = Schema.is(TextGenerationError);
const request: EnvironmentSpeechPostProcessingRequest = {
  transcript: "euh check de readme op de staging server, nee ik bedoel op productie",
  draft: { text: "", selection: { start: 0, end: 0 } },
  options: {
    speechCustomWords: [{ term: "README", aliases: ["readme"] }],
    speechPostProcessingPrompt: { mode: "default", customInstructions: "" },
  },
};

const testServices = Layer.merge(NodeHttpServer.layerTest, NodeServices.layer);

const agentCleanup = Layer.mock(SpeechPostProcessing)({
  process: () => Effect.succeed({ text: "from the coding agent" }),
});

type Seen = { authorization?: string | undefined; path?: string; body?: Record<string, unknown> };

/** A stand-in for the hub's /v1/messages: records the request and answers like the Messages API. */
const fakeHub = (
  seen: Seen,
  status: number,
  replyText = JSON.stringify({ transcription: "Check de readme op productie." }),
) =>
  HttpRouter.add(
    "POST",
    "/v1/messages",
    Effect.gen(function* () {
      const incoming = yield* HttpServerRequest.HttpServerRequest;
      seen.authorization = incoming.headers.authorization;
      seen.path = new URL(incoming.url, "http://hub.test").pathname;
      seen.body = (yield* incoming.json) as Record<string, unknown>;
      if (status !== 200) return HttpServerResponse.jsonUnsafe({ error: {} }, { status });
      return HttpServerResponse.jsonUnsafe({
        stop_reason: "end_turn",
        content: [{ type: "text", text: replyText }],
      });
    }),
  );

const hubCleanup = Effect.fn("test.hubCleanup")(function* (
  env: Record<string, string>,
  seen: Seen,
  status = 200,
  replyText?: string,
) {
  yield* Layer.build(
    HttpRouter.serve(fakeHub(seen, status, replyText), {
      disableLogger: true,
      disableListenLog: true,
    }),
  );
  const address = (yield* HttpServer.HttpServer).address as NetAddress.InetAddress;
  const services = yield* Layer.build(
    HubCleanup.override(agentCleanup).pipe(
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: {
              ANTHROPIC_BASE_URL: `http://127.0.0.1:${address.port}/`,
              ANTHROPIC_AUTH_TOKEN: TOKEN,
              ...env,
            },
          }),
        ),
      ),
    ),
  );
  return Context.get(services, SpeechPostProcessing);
});

it.live("asks the configured model directly, at low effort and for a JSON reply", () =>
  Effect.gen(function* () {
    const seen: Seen = {};
    const cleanup = yield* hubCleanup({ STOREFRONT_CLEANUP_MODEL: "claude-sonnet-5-6" }, seen);
    expect(yield* cleanup.process(request)).toEqual({ text: "Check de README op productie." });

    expect(seen.path).toBe("/v1/messages");
    expect(seen.authorization).toBe(`Bearer ${TOKEN}`);
    expect(seen.body).toMatchObject({
      model: "claude-sonnet-5-6",
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: { required: ["transcription"], additionalProperties: false },
        },
      },
    });
    expect(seen.body).not.toHaveProperty("thinking");
    const prompt = (seen.body!.messages as Array<{ content: string }>)[0]!.content;
    expect(prompt).toContain(DEFAULT_SPEECH_POST_PROCESSING_PROMPT);
    expect(prompt).toContain(HubCleanup.FLEMISH_HINT);
    expect(prompt).toContain(request.transcript);
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it.live("tells the user why when the hub refuses, without the token", () =>
  Effect.gen(function* () {
    const cleanup = yield* hubCleanup({ STOREFRONT_CLEANUP_MODEL: "claude-haiku-5-5" }, {}, 429);
    const error = yield* Effect.flip(cleanup.process(request));
    expect(error).toBeInstanceOf(SpeechOperationError);
    expect(isTextGenerationError(error.cause)).toBe(true);
    expect((error.cause as TextGenerationError).detail).toBe(
      "Cleanup model claude-haiku-5-5 answered HTTP 429.",
    );
    expect(JSON.stringify(error)).not.toContain(TOKEN);
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it.live("leaves cleanup to the coding agent without a cleanup model", () =>
  Effect.gen(function* () {
    const seen: Seen = {};
    const cleanup = yield* hubCleanup({}, seen);
    expect(yield* cleanup.process(request)).toEqual({ text: "from the coding agent" });
    expect(seen.body).toBeUndefined();
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

const logFile = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return `${yield* fileSystem.makeTempDirectoryScoped()}/cleanup.ndjson`;
});
const readLog = (file: string) =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fileSystem) => fileSystem.readFileString(file)),
    Effect.map((text) =>
      text
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>),
    ),
  );

it.live("records raw and cleaned text while STOREFRONT_CLEANUP_LOG is set", () =>
  Effect.gen(function* () {
    const log = yield* logFile;
    const cleanup = yield* hubCleanup(
      { STOREFRONT_CLEANUP_MODEL: "claude-sonnet-5-5", STOREFRONT_CLEANUP_LOG: log },
      {},
    );
    yield* cleanup.process(request);
    yield* cleanup.process({ ...request, transcript: "  " });

    const lines = yield* readLog(log);
    expect(lines).toEqual([
      expect.objectContaining({
        model: "claude-sonnet-5-5",
        raw: request.transcript,
        cleaned: "Check de README op productie.",
        draft: "",
      }),
    ]);
    expect(typeof lines[0]!.ms).toBe("number");
    const stat = yield* (yield* FileSystem.FileSystem).stat(log);
    expect((stat.mode & 0o777).toString(8)).toBe("600");
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it.live("records a failed cleanup with its reason and still fails it", () =>
  Effect.gen(function* () {
    const log = yield* logFile;
    const cleanup = yield* hubCleanup(
      { STOREFRONT_CLEANUP_MODEL: "claude-haiku-5-5", STOREFRONT_CLEANUP_LOG: log },
      {},
      429,
    );
    yield* Effect.flip(cleanup.process(request));
    expect(yield* readLog(log)).toEqual([
      expect.objectContaining({
        raw: request.transcript,
        error: expect.stringContaining("HTTP 429"),
      }),
    ]);
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it.live("extracts JSON wrapped in Markdown fences", () =>
  Effect.gen(function* () {
    const fenced = yield* hubCleanup(
      { STOREFRONT_CLEANUP_MODEL: "claude-sonnet-5-5" },
      {},
      200,
      '```json\n{"transcription": "Check de readme op productie."}\n```',
    );
    expect(yield* fenced.process(request)).toEqual({ text: "Check de README op productie." });
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it.live("falls back to the raw transcript when transcription is blank", () =>
  Effect.gen(function* () {
    const blank = yield* hubCleanup(
      { STOREFRONT_CLEANUP_MODEL: "claude-sonnet-5-5" },
      {},
      200,
      '{"transcription": "   "}',
    );
    expect(yield* blank.process(request)).toEqual({ text: request.transcript });
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it.live("fails with invalid structured output when the model ignores the JSON format", () =>
  Effect.gen(function* () {
    const cleanup = yield* hubCleanup(
      { STOREFRONT_CLEANUP_MODEL: "claude-sonnet-5-5" },
      {},
      200,
      "Check de readme op productie.",
    );
    const error = yield* Effect.flip(cleanup.process(request));
    expect(error).toBeInstanceOf(SpeechOperationError);
    expect(isTextGenerationError(error.cause)).toBe(true);
    expect((error.cause as TextGenerationError).detail).toBe(
      "Cleanup model claude-sonnet-5-5 returned invalid structured output.",
    );
  }).pipe(Effect.scoped, Effect.provide(testServices)),
);

it("turns thinking off the way each model accepts", () => {
  expect(HubCleanup.thinkingOff("claude-sonnet-5-5")).toEqual({ type: "between_tools" });
  expect(HubCleanup.thinkingOff("claude-haiku-5-5")).toEqual({ type: "disabled" });
  expect(HubCleanup.thinkingOff("claude-opus-5-5")).toBeUndefined();
  expect(HubCleanup.thinkingOff("claude-sonnet-5-6")).toBeUndefined();
});

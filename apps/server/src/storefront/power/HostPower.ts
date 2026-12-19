// Storefront Code (fork): Stay awake and Sleep when done for this host, and its heartbeat to our
// wake relay (fork/design/F8-sleep-and-wake.md). State lives in `<stateDir>/storefront/power.json`.
import {
  SLEEP_WHEN_DONE_UNDO_SECONDS,
  type StorefrontPowerBusy,
  type StorefrontPowerStatus,
  type StorefrontPowerWaitingFor,
  type StorefrontWakeRelay,
} from "@t3tools/contracts/storefrontPower";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as SqlClient from "effect/sql/SqlClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { holdWhileWanted } from "../../background/KeepAwake.ts";
import * as ServerConfig from "../../config.ts";
import * as ServerEnvironment from "../../environment/ServerEnvironment.ts";
import { forkParked } from "../../serverActivation.ts";
import * as ServerSettings from "../../serverSettings.ts";
import * as HostAgentActivity from "../push/HostAgentActivity.ts";
import * as HostPush from "../push/HostPush.ts";
import {
  busyBetween,
  hasAlwaysBusyProcess,
  type LoadSample,
  QUIET_WINDOW_MS,
  SAMPLE_EVERY_MS,
  sampleLinuxLoad,
} from "./hostLoad.ts";
import {
  backgroundWorkInhibitorCommand,
  CAN_SUSPEND_COMMAND,
  LOGIND_LOCKED_COMMAND,
  MAC_SESSION_COMMAND,
  macScreenLocked,
  OMARCHY_LOCKED_COMMAND,
  parseCanSuspend,
  type PowerCommand,
  stayAwakeCommand,
  suspendCommand,
} from "./powerCommands.ts";
import { watchSleepSignals } from "./sleepSignals.ts";

const UNDO_MS = SLEEP_WHEN_DONE_UNDO_SECONDS * 1000;
const CHECK_INTERVAL = "5 seconds";
const BACKGROUND_CHECK_INTERVAL = "15 seconds";
const HEARTBEAT_INTERVAL = "20 seconds";
const BACKGROUND_INHIBITOR_GRACE = "60 seconds";
// Sleep when done announces before it suspends; logind's signal for that suspend follows.
const ANNOUNCED_FOR_MS = 60_000;
// The network can take a while to return after a resume.
const AWAKE_AGAIN_AFTER = "30 seconds";
const STORE_RELATIVE_PATH = ["storefront", "power.json"] as const;

/** Keep the host awake when an enabled scheduled task is due within this window (later ones use relay wakeAt). */
const SCHEDULED_TASK_HOLD_WINDOW_MS = 5 * 60_000;
/** Ask the wake relay to wake the host this long before the next scheduled task. */
export const SCHEDULED_TASK_WAKE_LEAD_MS = 2 * 60_000;
/** Ignore overdue scheduled rows older than the fixed-time missed-run grace window. */
const SCHEDULED_TASK_PAST_WINDOW_MS = 10 * 60_000;
const MIN_RELAY_WAKE_DELAY_MS = 60_000;

const PowerFile = Schema.Struct({
  version: Schema.Literal(1),
  stayAwake: Schema.Boolean,
  sleepWhenDoneArmedAt: Schema.NullOr(Schema.Number),
});
const decodePowerFile = Schema.decodeUnknownEffect(Schema.fromJsonString(PowerFile));
const encodePowerFile = Schema.encodeEffect(Schema.fromJsonString(PowerFile));

const RelayConfig = Config.all({
  url: Config.String("STOREFRONT_WAKE_RELAY_URL").pipe(Config.option),
  hostTokenFile: Config.String("STOREFRONT_WAKE_RELAY_HOST_TOKEN_FILE").pipe(Config.option),
  clientTokenFile: Config.String("STOREFRONT_WAKE_RELAY_CLIENT_TOKEN_FILE").pipe(Config.option),
});

export interface PowerState {
  readonly stayAwake: boolean;
  /** When Sleep when done was armed (epoch ms); it goes off once the host suspends. */
  readonly armedAt: number | null;
  readonly waitingFor: ReadonlyArray<StorefrontPowerWaitingFor>;
  readonly busyWith: StorefrontPowerBusy | null;
  readonly lastError: string | null;
}

const powerStatus = (
  state: PowerState,
  now: number,
  supported: boolean,
  relay: StorefrontWakeRelay | null,
): StorefrontPowerStatus => ({
  supported,
  stayAwake: state.stayAwake,
  sleepWhenDone:
    state.armedAt === null
      ? { state: "off", pendingUntil: null }
      : now < state.armedAt + UNDO_MS
        ? {
            state: "pending",
            pendingUntil: DateTime.formatIso(DateTime.makeUnsafe(state.armedAt + UNDO_MS)),
          }
        : { state: "armed", pendingUntil: null },
  waitingFor: state.armedAt === null ? [] : state.waitingFor,
  busyWith: state.armedAt === null ? null : state.busyWith,
  lastError: state.lastError,
  relay,
});

/** Stay awake and Sleep when done exclude each other: turning one on turns the other off. */
const withStayAwake = (state: PowerState, on: boolean): PowerState => ({
  ...state,
  stayAwake: on,
  armedAt: on ? null : state.armedAt,
  lastError: null,
});

const withSleepWhenDone = (state: PowerState, on: boolean, now: number): PowerState => ({
  stayAwake: on ? false : state.stayAwake,
  armedAt: on ? now : null,
  waitingFor: [],
  busyWith: null,
  lastError: null,
});

export class HostPower extends Context.Service<
  HostPower,
  {
    readonly status: Effect.Effect<StorefrontPowerStatus>;
    readonly setStayAwake: (on: boolean) => Effect.Effect<StorefrontPowerStatus>;
    readonly setSleepWhenDone: (on: boolean) => Effect.Effect<StorefrontPowerStatus>;
  }
>()("t3/storefront/power/HostPower") {}

export const makeHostPower = Effect.fn("HostPower.make")(function* (input: {
  readonly filePath: string;
  readonly environmentId: string;
  readonly hasActiveRun: Effect.Effect<boolean>;
  /** Work outside an active run (subagents, pendingBackgroundTasks, near scheduled tasks) that needs a sleep inhibitor. */
  readonly hasBackgroundWork?: Effect.Effect<boolean>;
  /** Mirrors upstream `keepAwakeWhileAgentsWork`; defaults to true when omitted. */
  readonly keepAwakeWhileAgentsWork?: Effect.Effect<boolean>;
  /** Epoch ms of the earliest enabled scheduled task at or after `minAtMs`, for relay wakeAt. */
  readonly nextScheduledTaskAt?: (minAtMs: number) => Effect.Effect<number | null>;
  /** One measurement of how busy the host is; null where that is not measured (not Linux). */
  readonly sampleLoad?: Effect.Effect<LoadSample | null>;
  /** Tells the phones' Live Activities that the host goes to sleep (true) or woke up (false). */
  readonly announceSleep?: (asleep: boolean) => Effect.Effect<void>;
  /** Follows logind, so a suspend started elsewhere is announced too (Linux). */
  readonly sleepSignals?: boolean;
}) {
  const { filePath, environmentId, hasActiveRun } = input;
  const platform = yield* HostProcess.Platform;
  const supported = platform === "linux" || platform === "darwin";
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const http = yield* HttpClient.HttpClient;
  const relayConfig = yield* RelayConfig;
  const relayUrl = Option.map(relayConfig.url, (url) => url.trim().replace(/\/+$/, ""));

  const stored = yield* fs.readFileString(filePath).pipe(
    Effect.flatMap(decodePowerFile),
    Effect.orElseSucceed(() => null),
  );
  const ref = yield* SubscriptionRef.make<PowerState>({
    stayAwake: stored?.stayAwake ?? false,
    armedAt: stored?.sleepWhenDoneArmedAt ?? null,
    waitingFor: [],
    busyWith: null,
    lastError: null,
  });
  const lock = yield* Semaphore.make(1);

  const persist = (state: PowerState) =>
    encodePowerFile({
      version: 1,
      stayAwake: state.stayAwake,
      sleepWhenDoneArmedAt: state.armedAt,
    }).pipe(
      Effect.flatMap((contents) =>
        fs
          .makeDirectory(path.dirname(filePath), { recursive: true, mode: 0o700 })
          .pipe(Effect.andThen(writeFileStringAtomically({ filePath, contents }))),
      ),
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
      Effect.catchCause((cause) => Effect.logWarning("power state not saved", { filePath, cause })),
    );

  const update = (transition: (state: PowerState) => PowerState) =>
    lock.withPermit(
      Effect.gen(function* () {
        const before = yield* SubscriptionRef.get(ref);
        const next = transition(before);
        if (next === before) return next;
        yield* SubscriptionRef.set(ref, next);
        if (next.stayAwake !== before.stayAwake || next.armedAt !== before.armedAt) {
          yield* persist(next);
        }
        return next;
      }),
    );

  const run = Effect.fn("HostPower.run")(
    function* (command: PowerCommand) {
      const child = yield* spawner.spawn(
        ChildProcess.make(command.command, command.args, {
          stdin: "ignore",
          stdout: "pipe",
          stderr: "pipe",
        }),
      );
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          child.stdout.pipe(Stream.decodeText(), Stream.mkString),
          child.stderr.pipe(Stream.decodeText(), Stream.mkString),
          child.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      return { exitCode: Number(exitCode), output: `${stdout}${stderr}`.trim() };
    },
    Effect.scoped,
    Effect.timeout("10 seconds"),
    Effect.orElseSucceed(() => ({ exitCode: -1, output: "" })),
  );

  // Read once: a new token takes a server restart.
  const readToken = (file: Option.Option<string>) =>
    Option.isNone(file)
      ? Effect.succeed(null)
      : fs.readFileString(file.value).pipe(
          Effect.map((contents) => contents.trim() || null),
          Effect.orElseSucceed(() => null),
        );
  const hostToken = yield* readToken(relayConfig.hostTokenFile);
  const clientToken = yield* readToken(relayConfig.clientTokenFile);
  const relay: StorefrontWakeRelay | null =
    Option.isSome(relayUrl) && clientToken !== null
      ? { url: relayUrl.value, token: clientToken }
      : null;

  const postRelay = Effect.fn("HostPower.postRelay")(function* (
    action: "heartbeat" | "sleeping",
    body: unknown,
  ) {
    if (Option.isNone(relayUrl) || hostToken === null) return;
    const request = HttpClientRequest.post(
      `${relayUrl.value}/v1/hosts/${encodeURIComponent(environmentId)}/${action}`,
    ).pipe(HttpClientRequest.bearerToken(hostToken), HttpClientRequest.bodyJsonUnsafe(body));
    yield* http.execute(request).pipe(
      Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      Effect.flatMap((response) =>
        response.status >= 300
          ? Effect.logDebug("wake relay refused", { action, status: response.status })
          : Effect.void,
      ),
      Effect.timeout("5 seconds"),
      // The request error carries the request, and with it the token.
      Effect.catchCause(() => Effect.logDebug("wake relay unreachable", { action })),
    );
  });

  const announceToDevices = input.announceSleep ?? (() => Effect.void);
  const sleepAnnouncedAt = yield* Ref.make<number | null>(null);
  const heartbeat = Effect.gen(function* () {
    const announced = yield* Ref.get(sleepAnnouncedAt);
    if (announced !== null && (yield* Clock.currentTimeMillis) - announced < ANNOUNCED_FOR_MS) {
      return;
    }
    const state = yield* SubscriptionRef.get(ref);
    yield* postRelay("heartbeat", {
      stayAwake: state.stayAwake,
      sleepWhenDone: state.armedAt !== null,
    });
  });

  const resolveRelayWakeAt = (now: number) => {
    const nextTaskAfter = input.nextScheduledTaskAt;
    if (nextTaskAfter === undefined) return Effect.succeed<string | null>(null);
    const minTaskAt = now + SCHEDULED_TASK_WAKE_LEAD_MS + MIN_RELAY_WAKE_DELAY_MS;
    return nextTaskAfter(minTaskAt).pipe(
      Effect.map((nextTaskAt) =>
        nextTaskAt === null || nextTaskAt < minTaskAt
          ? null
          : DateTime.formatIso(DateTime.makeUnsafe(nextTaskAt - SCHEDULED_TASK_WAKE_LEAD_MS)),
      ),
      Effect.orElseSucceed(() => null),
    );
  };
  const announceSleeping = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const last = yield* Ref.getAndSet(sleepAnnouncedAt, now);
    if (last !== null && now - last < ANNOUNCED_FOR_MS) return null;
    const wakeAt = yield* resolveRelayWakeAt(now);
    yield* Effect.all(
      [postRelay("sleeping", wakeAt === null ? {} : { wakeAt }), announceToDevices(true)],
      {
        concurrency: "unbounded",
        discard: true,
      },
    );
    return wakeAt;
  });
  const announceAwake = Ref.set(sleepAnnouncedAt, null).pipe(
    Effect.andThen(
      Effect.all([heartbeat, announceToDevices(false)], {
        concurrency: "unbounded",
        discard: true,
      }),
    ),
  );

  const screenLocked = Effect.gen(function* () {
    if (platform === "darwin") return macScreenLocked((yield* run(MAC_SESSION_COMMAND)).output);
    const omarchy = (yield* run(OMARCHY_LOCKED_COMMAND)).exitCode;
    if (omarchy === 0 || omarchy === 1) return omarchy === 0;
    return (yield* run(LOGIND_LOCKED_COMMAND)).output.trim() === "yes";
  });

  const suspend = suspendCommand(platform);

  // Measured only while Sleep when done is on: the host must have been quiet for the whole window.
  const sampleLoad =
    input.sampleLoad ??
    (platform === "linux"
      ? sampleLinuxLoad().pipe(Effect.provideService(FileSystem.FileSystem, fs))
      : Effect.succeed(null));
  const samples = yield* Ref.make<ReadonlyArray<LoadSample>>([]);
  const quietCheck = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const kept = yield* Ref.get(samples);
    const last = kept.at(-1);
    let next = kept;
    if (last === undefined || now - last.at >= SAMPLE_EVERY_MS) {
      const sample = yield* sampleLoad;
      if (sample === null) return { measured: false, busy: null } as const;
      next = [...kept, sample];
    }
    // Keep one sample from before the window, the start it is measured from.
    while (next.length > 1 && next[1]!.at <= now - QUIET_WINDOW_MS) next = next.slice(1);
    yield* Ref.set(samples, next);
    const first = next[0]!;
    const busy = next.length > 1 ? busyBetween(first, next.at(-1)!) : null;
    const recentAlwaysBusy = next.some(
      (sample) => sample.at > now - QUIET_WINDOW_MS && hasAlwaysBusyProcess(sample),
    );
    return {
      measured: true,
      busy,
      filled: first.at <= now - QUIET_WINDOW_MS && !recentAlwaysBusy,
    } as const;
  });

  const checkSleep = Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const armedAt = state.armedAt;
    if (armedAt === null || suspend === undefined) {
      yield* Ref.set(samples, []);
      return;
    }
    const quiet = yield* quietCheck;
    if ((yield* Clock.currentTimeMillis) < armedAt + UNDO_MS) return;
    const waitingFor: Array<StorefrontPowerWaitingFor> = [];
    let lastError: string | null = null;
    if (yield* hasActiveRun) waitingFor.push("activeRun");
    if (!(yield* screenLocked)) waitingFor.push("screenUnlocked");
    if (quiet.measured && (quiet.busy !== null || !quiet.filled)) waitingFor.push("busy");
    const busyWith = quiet.busy;
    if (platform === "linux") {
      const answer = parseCanSuspend((yield* run(CAN_SUSPEND_COMMAND)).output);
      if (answer === "inhibited") waitingFor.push("inhibitor");
      else if (answer !== "yes") lastError = `logind does not let this host suspend (${answer}).`;
    }
    if (waitingFor.length > 0 || lastError !== null) {
      const busyIdentity = (busy: StorefrontPowerBusy | null) =>
        busy === null ? "" : busy.kind === "process" ? `process:${busy.name}` : busy.kind;
      let logTransition = false;
      yield* update((current) => {
        if (
          current.armedAt !== armedAt ||
          (current.lastError === lastError &&
            current.waitingFor.join() === waitingFor.join() &&
            JSON.stringify(current.busyWith) === JSON.stringify(busyWith))
        ) {
          return current;
        }
        logTransition =
          current.lastError !== lastError ||
          current.waitingFor.join() !== waitingFor.join() ||
          busyIdentity(current.busyWith) !== busyIdentity(busyWith);
        return { ...current, waitingFor, busyWith, lastError };
      });
      if (logTransition) {
        yield* Effect.logInfo("Storefront sleep when done: waiting", {
          waitingFor,
          busyWith,
          lastError,
        });
      }
      return;
    }
    const wakeAt = yield* announceSleeping;
    // One-shot: it is off before the host sleeps, so a resume does not suspend it again.
    yield* update((current) =>
      current.armedAt === armedAt
        ? { ...current, armedAt: null, waitingFor: [], busyWith: null }
        : current,
    );
    yield* Effect.logInfo("Storefront sleep when done: suspending this host", { wakeAt });
    const result = yield* run(suspend);
    if (result.exitCode === 0) return;
    const inhibited = /inhibit/i.test(result.output);
    yield* update((current) =>
      current.armedAt !== null
        ? current
        : inhibited
          ? { ...current, armedAt, waitingFor: ["inhibitor"], busyWith: null }
          : {
              ...current,
              lastError: `Suspend failed: ${result.output || `exit ${result.exitCode}`}`,
            },
    );
    yield* announceAwake;
  });

  const holdInhibitor = Effect.fn("HostPower.holdInhibitor")(function* (
    command: PowerCommand,
    acquiredMessage: string,
    releasedMessage: string,
  ) {
    const child = yield* spawner.spawn(
      ChildProcess.make(command.command, command.args, {
        detached: false,
        shell: false,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "ignore",
      }),
    );
    const held = yield* Ref.make(false);
    yield* Effect.addFinalizer(() => Effect.when(Effect.logInfo(releasedMessage), Ref.get(held)));
    yield* child.stdout.pipe(
      Stream.take(1),
      Stream.runForEach(() =>
        Ref.set(held, true).pipe(Effect.andThen(Effect.logInfo(acquiredMessage))),
      ),
      Effect.forkScoped,
    );
    yield* child.exitCode;
  }, Effect.scoped);

  const stayAwake = stayAwakeCommand(platform, process.pid);
  if (stayAwake !== undefined) {
    yield* forkParked(
      holdWhileWanted(
        SubscriptionRef.changes(ref).pipe(Stream.map((state) => state.stayAwake)),
        holdInhibitor(
          stayAwake,
          "Storefront stay awake: holding sleep off",
          "Storefront stay awake: released",
        ).pipe(Effect.repeat(Schedule.spaced("10 seconds")), Effect.ignore),
        0,
      ),
    );
  }
  const hasBackgroundWork = input.hasBackgroundWork;
  const backgroundInhibitor = backgroundWorkInhibitorCommand(platform, process.pid);
  if (hasBackgroundWork !== undefined && backgroundInhibitor !== undefined) {
    const backgroundWorkWanted = yield* SubscriptionRef.make(false);
    const pollBackgroundWork = Effect.gen(function* () {
      const enabled = input.keepAwakeWhileAgentsWork ? yield* input.keepAwakeWhileAgentsWork : true;
      const busy = enabled ? yield* hasBackgroundWork : false;
      yield* SubscriptionRef.set(backgroundWorkWanted, busy);
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("background keep-awake check failed", { cause }),
      ),
    );
    yield* forkParked(
      holdWhileWanted(
        SubscriptionRef.changes(backgroundWorkWanted),
        holdInhibitor(
          backgroundInhibitor,
          "Storefront keep-awake: holding sleep off for background work",
          "Storefront keep-awake: released background work inhibitor",
        ).pipe(Effect.repeat(Schedule.spaced("10 seconds")), Effect.ignore),
        BACKGROUND_INHIBITOR_GRACE,
      ),
    );
    yield* forkParked(
      Effect.forever(
        pollBackgroundWork.pipe(Effect.andThen(Effect.sleep(BACKGROUND_CHECK_INTERVAL))),
      ),
    );
  }
  yield* forkParked(
    Effect.forever(
      Effect.sleep(CHECK_INTERVAL).pipe(
        Effect.andThen(checkSleep),
        Effect.catchCause((cause) => Effect.logWarning("sleep when done check failed", { cause })),
      ),
    ),
  );
  if (Option.isSome(relayUrl)) {
    yield* forkParked(
      Effect.forever(heartbeat.pipe(Effect.andThen(Effect.sleep(HEARTBEAT_INTERVAL)))),
    );
  }
  if (input.sleepSignals === true && platform === "linux") {
    yield* forkParked(
      watchSleepSignals({
        serverPid: process.pid,
        onSleep: announceSleeping.pipe(Effect.asVoid),
        onWake: announceAwake.pipe(
          Effect.andThen(Effect.sleep(AWAKE_AGAIN_AFTER)),
          Effect.andThen(announceAwake),
        ),
      }),
    );
  }

  const status = Effect.gen(function* () {
    return powerStatus(
      yield* SubscriptionRef.get(ref),
      yield* Clock.currentTimeMillis,
      supported,
      relay,
    );
  });
  const after = (state: Effect.Effect<PowerState>) =>
    state.pipe(Effect.andThen(Effect.forkDetach(heartbeat)), Effect.andThen(status));

  return HostPower.of({
    status,
    setStayAwake: Effect.fn("HostPower.setStayAwake")(function* (on: boolean) {
      yield* Effect.logInfo("Storefront stay awake", { on });
      return yield* after(update((state) => withStayAwake(state, on)));
    }),
    setSleepWhenDone: Effect.fn("HostPower.setSleepWhenDone")(function* (on: boolean) {
      yield* Effect.logInfo("Storefront sleep when done", { on });
      const now = yield* Clock.currentTimeMillis;
      return yield* after(update((state) => withSleepWhenDone(state, on, now)));
    }),
  });
});

const KNOWN_PENDING_TASK_KINDS = new Set(["command", "monitor", "subagent", "background_task"]);
const PendingBackgroundTasksPayload = Schema.Struct({
  pendingBackgroundTasks: Schema.optional(
    Schema.Array(
      Schema.Struct({
        kind: Schema.optional(Schema.String),
        awaited: Schema.optional(Schema.Boolean),
      }),
    ),
  ),
});
const decodePendingTasksPayload = Schema.decodeUnknownOption(
  Schema.fromJsonString(PendingBackgroundTasksPayload),
);

/**
 * Earliest enabled scheduled task's `next_run_at` (epoch ms) at or after `minAtMs`, or null.
 * When `minAtMs` is omitted, ignores stale rows older than the fixed-time missed-run grace window.
 */
export const nextScheduledTaskAt = Effect.fn("HostPower.nextScheduledTaskAt")(function* (
  minAtMs?: number,
) {
  const sql = yield* SqlClient.SqlClient;
  const cutoff = minAtMs ?? (yield* Clock.currentTimeMillis) - SCHEDULED_TASK_PAST_WINDOW_MS;
  const rows = yield* sql<{ readonly next_run_at: string }>`
    SELECT next_run_at FROM scheduled_tasks
    WHERE enabled = 1
      AND next_run_at IS NOT NULL
      AND last_run_status <> 'running'
  `;
  let earliest: number | null = null;
  for (const row of rows) {
    const parsed = DateTime.make(row.next_run_at);
    if (Option.isNone(parsed)) continue;
    const ms = DateTime.toEpochMillis(parsed.value);
    if (ms < cutoff) continue;
    if (earliest === null || ms < earliest) earliest = ms;
  }
  return earliest;
});

/**
 * Work outside an active run: active subagents, completion-holding background tasks
 * (`backgroundWorkHoldsCompletion`, excluding unawaited dev servers/monitors), and enabled
 * scheduled tasks due within `SCHEDULED_TASK_HOLD_WINDOW_MS`.
 */
export const backgroundAgentsAtWork = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const now = yield* Clock.currentTimeMillis;
  const subagents = yield* sql<{ readonly active: number }>`
    -- The status list repeats the live nodes index's: without it, this reads every node.
    SELECT EXISTS (
      SELECT 1 FROM orchestration_v2_projection_nodes
      WHERE kind = 'subagent'
        AND status IN ('pending', 'starting', 'running', 'waiting')
        AND status <> 'waiting'
    ) AS active
  `;
  if (subagents[0]?.active === 1) return true;
  const providerRows = yield* sql<{ readonly payload_json: string }>`
    SELECT payload_json FROM orchestration_v2_projection_provider_threads
    WHERE CASE WHEN json_valid(payload_json)
      THEN json_array_length(payload_json, '$.pendingBackgroundTasks') > 0
      ELSE 0 END
  `;
  for (const row of providerRows) {
    const decoded = decodePendingTasksPayload(row.payload_json);
    // Non-empty pendingBackgroundTasks that fails to decode holds the host awake (fail closed).
    if (Option.isNone(decoded)) return true;
    const tasks = (decoded.value.pendingBackgroundTasks ?? []).map((task) => ({
      kind: (task.kind !== undefined && KNOWN_PENDING_TASK_KINDS.has(task.kind)
        ? task.kind
        : "background_task") as "command" | "monitor" | "subagent" | "background_task",
      ...(task.awaited === true ? { awaited: true as const } : {}),
    }));
    if (backgroundWorkHoldsCompletion(tasks)) return true;
  }
  const nextAt = yield* nextScheduledTaskAt();
  return nextAt !== null && nextAt <= now + SCHEDULED_TASK_HOLD_WINDOW_MS;
});

/**
 * Whether agents work on this host: a run, or work that outlives its turn. A background agent,
 * awaited shell/Monitor, ScheduleWakeup or near-due scheduled task keeps going after its turn ends.
 * A thread that waits for your answer does not count.
 */
export const agentsAtWork = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly active: number }>`
    SELECT EXISTS (
      SELECT 1 FROM orchestration_v2_projection_runs
      WHERE status IN ('preparing', 'starting', 'running')
    ) AS active
  `;
  if (rows[0]?.active === 1) return true;
  return yield* backgroundAgentsAtWork;
});

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const path = yield* Path.Path;
  const settings = yield* ServerSettings.ServerSettingsService;
  const activity = yield* HostAgentActivity.HostAgentActivity;
  return yield* makeHostPower({
    announceSleep: activity.hostAsleep,
    sleepSignals: true,
    filePath: path.join((yield* ServerConfig.ServerConfig).stateDir, ...STORE_RELATIVE_PATH),
    environmentId: yield* (yield* ServerEnvironment.ServerEnvironment).getEnvironmentId,
    hasActiveRun: agentsAtWork.pipe(
      Effect.provideService(SqlClient.SqlClient, sql),
      // A failed read must not put the host to sleep under a working agent.
      Effect.orElseSucceed(() => true),
    ),
    hasBackgroundWork: backgroundAgentsAtWork.pipe(
      Effect.provideService(SqlClient.SqlClient, sql),
      Effect.orElseSucceed(() => false),
    ),
    keepAwakeWhileAgentsWork: settings.getSettings.pipe(
      Effect.map((value) => value.keepAwakeWhileAgentsWork),
      Effect.orElseSucceed(() => true),
    ),
    nextScheduledTaskAt: (minAtMs) =>
      nextScheduledTaskAt(minAtMs).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.orElseSucceed(() => null),
      ),
  });
});

// HostPush.layer is shared with the relay and the push endpoints: one set of cards.
export const layer = Layer.effect(HostPower, make).pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(HostPush.layer),
);

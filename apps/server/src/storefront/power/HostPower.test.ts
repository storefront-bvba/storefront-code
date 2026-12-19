import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as SqlitePersistence from "../../persistence/Sqlite.ts";
import * as HostPower from "./HostPower.ts";
import {
  backgroundWorkInhibitorCommand,
  parseCanSuspend,
  parsePrepareForSleep,
  sleepDelayCommand,
  stayAwakeCommand,
  suspendCommand,
} from "./powerCommands.ts";

interface Host {
  readonly ran: Array<string>;
  readonly relay: Array<string>;
  readonly relayBodies: Array<{ readonly path: string; readonly body: unknown }>;
  readonly killed: Array<string>;
  readonly suspended: Deferred.Deferred<void>;
  locked: boolean;
  canSuspend: string;
  /** A process keeping one core busy until this is false. */
  compiling: boolean;
  /** A GitHub Actions Runner.Worker idling on I/O until this is false. */
  runnerWorking: boolean;
  /** Lines gdbus prints while it follows logind; the harness makes it. */
  signals: Queue.Queue<string> | null;
}

/** The host's load as Linux would report it: idle, apart from `php` while `compiling`. */
const fakeLoad = (host: Host) => {
  let ticks = 0;
  let last: number | null = null;
  return Effect.gen(function* () {
    const at = yield* Clock.currentTimeMillis;
    if (last !== null && host.compiling) ticks += ((at - last) / 1000) * 100;
    last = at;
    const processes = new Map<string, { readonly name: string; readonly ticks: number }>([
      ["4242:1", { name: "php", ticks }],
    ]);
    if (host.runnerWorking) processes.set("9999:1", { name: "Runner.Worker", ticks: 0 });
    return {
      at,
      cores: 24,
      cpuBusy: 0,
      cpuTotal: 0,
      networkBytes: 0,
      diskBytes: 0,
      processes,
    };
  });
};

/** Answers like the Omarchy PC: its lock helper, logind and systemd-inhibit, with nothing run. */
const fakeSpawner = (host: Host) =>
  ChildProcessSpawner.make((command) =>
    Effect.gen(function* () {
      const line =
        command._tag === "StandardCommand" ? [command.command, ...command.args].join(" ") : "";
      host.ran.push(line);
      if (line === "systemctl suspend") yield* Deferred.succeed(host.suspended, undefined);
      const holds = line.startsWith("systemd-inhibit") || line.startsWith("stdbuf");
      if (holds) yield* Effect.addFinalizer(() => Effect.sync(() => void host.killed.push(line)));
      const signals =
        line.startsWith("stdbuf -oL gdbus monitor") && host.signals !== null
          ? Stream.fromQueue(host.signals).pipe(
              Stream.map((text) => new TextEncoder().encode(text)),
            )
          : null;
      const stdout = holds
        ? "\n"
        : line.startsWith("busctl")
          ? `s "${host.canSuspend}"\n`
          : line.includes("LockedHint")
            ? "no\n"
            : "";
      // Omarchy's helper answers 0 locked, 1 unlocked.
      const exitCode = line.includes("omarchy-hyprland-session-locked") && !host.locked ? 1 : 0;
      return ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(4242),
        stdout: signals ?? (stdout ? Stream.make(new TextEncoder().encode(stdout)) : Stream.empty),
        stderr: Stream.empty,
        all: Stream.empty,
        exitCode: holds ? Effect.never : Effect.succeed(ChildProcessSpawner.ExitCode(exitCode)),
        exitStatus: holds
          ? Effect.never
          : Effect.succeed({ _tag: "Exited", code: ChildProcessSpawner.ExitCode(exitCode) }),
        isRunning: Effect.succeed(holds),
        kill: () => Effect.sync(() => void host.killed.push(line)),
        stdin: Sink.drain,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        unref: Effect.succeed(Effect.void),
      });
    }),
  );

const fakeRelay = (host: Host) =>
  HttpClient.make((request) =>
    Effect.sync(() => {
      const pathname = new URL(request.url).pathname;
      host.relay.push(pathname);
      const rawBody =
        request.body._tag === "Uint8Array"
          ? new TextDecoder().decode(request.body.body)
          : undefined;
      host.relayBodies.push({
        path: pathname,
        body: rawBody ? JSON.parse(rawBody) : undefined,
      });
      return HttpClientResponse.fromWeb(request, new Response('{"ok":true}'));
    }),
  );

const hostPower = Effect.fn("test.hostPower")(function* (
  host: Host,
  active: Ref.Ref<boolean>,
  options: {
    readonly sleepSignals?: boolean;
    readonly hasBackgroundWork?: Effect.Effect<boolean>;
    readonly keepAwakeWhileAgentsWork?: Effect.Effect<boolean>;
    readonly nextScheduledTaskAt?: (minAtMs: number) => Effect.Effect<number | null>;
  } = {},
) {
  const fs = yield* FileSystem.FileSystem;
  host.signals = yield* Queue.unbounded<string>();
  const tokens = yield* fs.makeTempDirectoryScoped();
  yield* fs.writeFileString(`${tokens}/host`, "host-token\n");
  yield* fs.writeFileString(`${tokens}/client`, "client-token\n");
  return yield* HostPower.makeHostPower({
    filePath: `${tokens}/power.json`,
    environmentId: "env-omarchy",
    hasActiveRun: Ref.get(active),
    sampleLoad: fakeLoad(host),
    announceSleep: (asleep) => Effect.sync(() => host.ran.push(`announce ${asleep}`)),
    ...options,
  }).pipe(
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, fakeSpawner(host)),
    Effect.provideService(HttpClient.HttpClient, fakeRelay(host)),
    Effect.provideService(HostProcess.Platform, "linux"),
    Effect.provide(
      ConfigProvider.layer(
        ConfigProvider.fromEnv({
          env: {
            STOREFRONT_WAKE_RELAY_URL: "https://wake.test/",
            STOREFRONT_WAKE_RELAY_HOST_TOKEN_FILE: `${tokens}/host`,
            STOREFRONT_WAKE_RELAY_CLIENT_TOKEN_FILE: `${tokens}/client`,
          },
        }),
      ),
    ),
  );
});

const newHost = (): Host => ({
  ran: [],
  relay: [],
  relayBodies: [],
  killed: [],
  suspended: Deferred.makeUnsafe<void>(),
  locked: false,
  canSuspend: "yes",
  compiling: false,
  runnerWorking: false,
  signals: null,
});
const suspended = (host: Host) => host.ran.filter((line) => line === "systemctl suspend").length;

it.effect("sleeps once the undo window passed, no run is active and the screen is locked", () =>
  Effect.gen(function* () {
    const host = newHost();
    const active = yield* Ref.make(true);
    const power = yield* hostPower(host, active);

    const armed = yield* power.setSleepWhenDone(true);
    expect(armed.sleepWhenDone.state).toBe("pending");
    expect(armed.relay).toEqual({ url: "https://wake.test", token: "client-token" });

    yield* TestClock.adjust("15 seconds");
    // The host must also have been quiet for five minutes, which it has not been measured for yet.
    expect((yield* power.status).waitingFor).toEqual(["activeRun", "screenUnlocked", "busy"]);
    expect((yield* power.status).busyWith).toBeNull();

    yield* Ref.set(active, false);
    host.locked = true;
    host.canSuspend = "inhibited";
    yield* TestClock.adjust("5 seconds");
    expect((yield* power.status).waitingFor).toEqual(["busy", "inhibitor"]);
    expect(suspended(host)).toBe(0);

    host.canSuspend = "yes";
    yield* TestClock.adjust("4 minutes");
    expect((yield* power.status).waitingFor).toEqual(["busy"]);
    expect(suspended(host)).toBe(0);
    yield* TestClock.adjust("1 minute");
    yield* Deferred.await(host.suspended);
    expect(suspended(host)).toBe(1);
    expect(host.relay).toContain("/v1/hosts/env-omarchy/sleeping");
    // The phones hear it before the suspend starts, while the network is still up.
    expect(host.ran.indexOf("announce true")).toBeLessThan(host.ran.indexOf("systemctl suspend"));
    expect((yield* power.status).sleepWhenDone.state).toBe("off");

    yield* TestClock.adjust("30 seconds");
    expect(suspended(host)).toBe(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("waits for a busy process, says which, and sleeps five quiet minutes after it ends", () =>
  Effect.gen(function* () {
    const host = { ...newHost(), locked: true, compiling: true };
    const power = yield* hostPower(host, yield* Ref.make(false));
    yield* power.setSleepWhenDone(true);

    yield* TestClock.adjust("10 minutes");
    const busy = yield* power.status;
    expect(busy.waitingFor).toEqual(["busy"]);
    expect(busy.busyWith).toMatchObject({ kind: "process", name: "php" });
    expect(suspended(host)).toBe(0);

    host.compiling = false;
    yield* TestClock.adjust("4 minutes");
    expect(suspended(host)).toBe(0);
    yield* TestClock.adjust("2 minutes");
    yield* Deferred.await(host.suspended);
    expect(suspended(host)).toBe(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("an undo inside the window keeps the host awake", () =>
  Effect.gen(function* () {
    const host = { ...newHost(), locked: true };
    const power = yield* hostPower(host, yield* Ref.make(false));
    yield* power.setSleepWhenDone(true);
    yield* TestClock.adjust("6 seconds");
    expect((yield* power.setSleepWhenDone(false)).sleepWhenDone.state).toBe("off");
    yield* TestClock.adjust("30 seconds");
    expect(host.ran.some((line) => line.startsWith("busctl"))).toBe(false);
    expect(suspended(host)).toBe(0);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("Stay awake holds an inhibitor and gives way to Sleep when done", () =>
  Effect.gen(function* () {
    const host = newHost();
    const power = yield* hostPower(host, yield* Ref.make(false));
    const awake = yield* power.setStayAwake(true);
    expect(awake.stayAwake).toBe(true);
    yield* TestClock.adjust("1 second");
    expect(host.ran.filter((line) => line.startsWith("systemd-inhibit"))).toHaveLength(1);

    const sleeping = yield* power.setSleepWhenDone(true);
    expect(sleeping.stayAwake).toBe(false);
    expect(sleeping.sleepWhenDone.state).toBe("pending");
    expect((yield* power.setStayAwake(true)).sleepWhenDone.state).toBe("off");

    yield* TestClock.adjust("25 seconds");
    expect(host.relay.filter((path) => path.endsWith("/heartbeat")).length).toBeGreaterThan(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const PREPARE_FOR_SLEEP = "/org/freedesktop/login1: org.freedesktop.login1.Manager.PrepareForSleep";
const delayLocks = (host: Host) =>
  host.ran.filter((line) => line.includes("--why=Telling your devices")).length;
const prepareForSleep = (host: Host, sleeping: boolean) =>
  host.signals === null
    ? Effect.die("the harness makes the signal queue")
    : Queue.offer(host.signals, `${PREPARE_FOR_SLEEP} (${sleeping},)\n`);
const announced = (host: Host, asleep: boolean) =>
  host.ran.filter((line) => line === `announce ${asleep}`).length;
// The watcher's fibers sit a few forks deep; give them a few turns to react.
const settle = (duration: Parameters<typeof TestClock.adjust>[0] = "1 second") =>
  TestClock.adjust(duration).pipe(Effect.andThen(Effect.yieldNow), Effect.repeat({ times: 4 }));

it.effect("announces a suspend started elsewhere before logind's delay lock lets go", () =>
  Effect.gen(function* () {
    const host = newHost();
    yield* hostPower(host, yield* Ref.make(false), { sleepSignals: true });
    yield* settle();
    expect(delayLocks(host)).toBe(1);

    yield* prepareForSleep(host, true);
    yield* settle();
    expect(announced(host, true)).toBe(1);
    expect(host.relay).toContain("/v1/hosts/env-omarchy/sleeping");

    // Resumed: the lock is taken again, and the phones hear it now and once the network is back.
    yield* prepareForSleep(host, false);
    yield* settle();
    expect(delayLocks(host)).toBe(2);
    expect(announced(host, false)).toBe(1);
    yield* settle("6 seconds");
    expect(announced(host, false)).toBe(2);
    expect(announced(host, true)).toBe(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("announces its own suspend once, not again when logind confirms it", () =>
  Effect.gen(function* () {
    const host = { ...newHost(), locked: true };
    const power = yield* hostPower(host, yield* Ref.make(false), { sleepSignals: true });
    yield* power.setSleepWhenDone(true);
    yield* TestClock.adjust("6 minutes");
    yield* Deferred.await(host.suspended);
    yield* prepareForSleep(host, true);
    yield* settle();
    expect(announced(host, true)).toBe(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it("builds each platform's commands", () => {
  expect(parsePrepareForSleep(`${PREPARE_FOR_SLEEP} (true,)`)).toBe(true);
  expect(parsePrepareForSleep(`${PREPARE_FOR_SLEEP} (false,)`)).toBe(false);
  expect(parsePrepareForSleep("The name org.freedesktop.login1 is owned by :1.6")).toBeNull();
  expect(sleepDelayCommand(7).args).toContain("--mode=delay");
  expect(stayAwakeCommand("linux", 7)?.args).toContain("--why=Stay awake is on");
  expect(stayAwakeCommand("darwin", 7)?.args.at(-1)).toBe("7");
  expect(stayAwakeCommand("win32", 7)).toBeUndefined();
  expect(backgroundWorkInhibitorCommand("linux", 7)?.args).toContain("--what=sleep");
  expect(backgroundWorkInhibitorCommand("linux", 7)?.args).toContain(
    "--why=Agents have background work",
  );
  expect(backgroundWorkInhibitorCommand("darwin", 7)?.args.at(-1)).toBe("7");
  expect(backgroundWorkInhibitorCommand("win32", 7)).toBeUndefined();
  expect(suspendCommand("darwin")).toEqual({ command: "pmset", args: ["sleepnow"] });
  expect(parseCanSuspend('s "inhibited"\n')).toBe("inhibited");
  expect(parseCanSuspend("")).toBe("unknown");
});

it.effect("counts a background agent, shell or Monitor as work after its turn ended", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = "2026-12-05T22:24:56.344Z";
    const setRun = (status: string) =>
      sql`INSERT OR REPLACE INTO orchestration_v2_projection_runs ${sql.insert({
        run_id: "run:88",
        thread_id: "thread-a",
        ordinal: 88,
        provider: "claudeAgent",
        status,
        requested_at: at,
        payload_json: "{}",
      })}`;
    const setAgent = (status: string) =>
      sql`INSERT OR REPLACE INTO orchestration_v2_projection_nodes ${sql.insert({
        node_id: "node:task:lighthouse",
        thread_id: "thread-a",
        run_id: "run:88",
        root_node_id: "node:run:88:root",
        kind: "subagent",
        status,
        started_at: at,
        payload_json: "{}",
      })}`;
    const setBackgroundTasks = (tasks: ReadonlyArray<object>) =>
      sql`INSERT OR REPLACE INTO orchestration_v2_projection_provider_threads ${sql.insert({
        provider_thread_id: "provider-thread:a",
        thread_id: "thread-a",
        provider: "claudeAgent",
        status: "idle",
        updated_at: at,
        payload_json: JSON.stringify({ pendingBackgroundTasks: tasks }),
      })}`;

    expect(yield* HostPower.agentsAtWork).toBe(false);
    yield* setRun("running");
    expect(yield* HostPower.agentsAtWork).toBe(true);

    // The turn ended; the agent it started in the background goes on.
    yield* setRun("completed");
    yield* setAgent("running");
    expect(yield* HostPower.agentsAtWork).toBe(true);
    yield* setAgent("waiting");
    expect(yield* HostPower.agentsAtWork).toBe(false);
    yield* setAgent("completed");
    expect(yield* HostPower.agentsAtWork).toBe(false);

    yield* setBackgroundTasks([{ taskId: "bkm037huo", description: "Measure admin pages" }]);
    expect(yield* HostPower.agentsAtWork).toBe(true);
    // Unawaited commands and monitors (such as dev servers) do not keep the host awake.
    yield* setBackgroundTasks([
      { taskId: "dev-1", kind: "command", description: "vite dev" },
      { taskId: "mon-1", kind: "monitor", description: "tail -f" },
    ]);
    expect(yield* HostPower.agentsAtWork).toBe(false);
    yield* setBackgroundTasks([
      { taskId: "mon-2", kind: "monitor", awaited: true, description: "wait CI" },
    ]);
    expect(yield* HostPower.agentsAtWork).toBe(true);
    // Future/unknown task kinds fail closed (treated like background_task).
    yield* setBackgroundTasks([{ taskId: "future-1", kind: "future_kind" }]);
    expect(yield* HostPower.agentsAtWork).toBe(true);
    yield* setBackgroundTasks([]);
    expect(yield* HostPower.agentsAtWork).toBe(false);

    // A thread that waits for your answer does not keep the host awake.
    yield* setRun("waiting");
    expect(yield* HostPower.agentsAtWork).toBe(false);
  }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
);

it.effect("holds background work awake with a sleep inhibitor and releases after grace", () =>
  Effect.gen(function* () {
    const host = newHost();
    const background = yield* Ref.make(true);
    const keepAwake = yield* Ref.make(true);
    yield* hostPower(host, yield* Ref.make(false), {
      hasBackgroundWork: Ref.get(background),
      keepAwakeWhileAgentsWork: Ref.get(keepAwake),
    });

    yield* settle("1 second");
    const held = () =>
      host.ran.filter((line) => line.includes("--why=Agents have background work"));
    const released = () =>
      host.killed.filter((line) => line.includes("--why=Agents have background work"));
    expect(held()).toHaveLength(1);
    expect(released()).toHaveLength(0);

    // Turning background work off keeps the lock through the 60 s grace period (after <=15 s poll).
    yield* Ref.set(background, false);
    yield* TestClock.adjust("15 seconds");
    yield* TestClock.adjust("30 seconds");
    expect(released()).toHaveLength(0);
    yield* TestClock.adjust("35 seconds");
    expect(released()).toHaveLength(1);

    // Respects keepAwakeWhileAgentsWork = false.
    yield* Ref.set(keepAwake, false);
    yield* Ref.set(background, true);
    yield* TestClock.adjust("20 seconds");
    expect(held()).toHaveLength(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("waits five quiet minutes after a low-CPU Runner.Worker exits", () =>
  Effect.gen(function* () {
    const host = { ...newHost(), locked: true, runnerWorking: true };
    const power = yield* hostPower(host, yield* Ref.make(false));
    yield* power.setSleepWhenDone(true);

    yield* TestClock.adjust("6 minutes");
    const busy = yield* power.status;
    expect(busy.waitingFor).toEqual(["busy"]);
    expect(busy.busyWith).toEqual({ kind: "process", name: "Runner.Worker", cores: 0 });
    expect(suspended(host)).toBe(0);

    host.runnerWorking = false;
    yield* TestClock.adjust("4 minutes");
    expect(suspended(host)).toBe(0);
    yield* TestClock.adjust("2 minutes");
    yield* Deferred.await(host.suspended);
    expect(suspended(host)).toBe(1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("counts near scheduled tasks as work and tells the relay wakeAt for later ones", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const baseMs = Date.parse("2026-12-15T01:00:00.000Z");
    yield* TestClock.setTime(baseMs);
    const putTask = (id: string, nextRunAt: string | null, enabled = 1, lastRunStatus = "never") =>
      sql`INSERT OR REPLACE INTO scheduled_tasks (
        task_id, project_id, title, prompt, schedule_json, enabled,
        workspace_strategy_json, model_selection_json, runtime_mode, interaction_mode,
        created_by, creation_source, created_at, updated_at, next_run_at, last_run_status, run_count
      ) VALUES (
        ${id}, 'project-1', 'Check', 'Run check', '{"type":"once","runAt":"2026-12-15T08:45:00.000Z"}', ${enabled},
        '{"type":"project_root"}', '{}', 'full-access', 'default',
        'user', 'manual', '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z', ${nextRunAt}, ${lastRunStatus}, 0
      )`;

    // Far future (7h45m away): does not hold the host awake, but nextScheduledTaskAt returns it.
    yield* putTask("task-morning", "2026-12-15T08:45:00.000Z");
    expect(yield* HostPower.agentsAtWork).toBe(false);
    expect(yield* HostPower.nextScheduledTaskAt()).toBe(Date.parse("2026-12-15T08:45:00.000Z"));

    // Near future (4 min away): holds both agentsAtWork and backgroundAgentsAtWork.
    yield* putTask("task-soon", "2026-12-15T01:04:00.000Z");
    expect(yield* HostPower.agentsAtWork).toBe(true);
    expect(yield* HostPower.backgroundAgentsAtWork).toBe(true);

    // Overdue by <10 min still counts as near work; running, disabled, or >10 min stale do not.
    yield* putTask("task-soon", "2026-12-15T01:04:00.000Z", 0);
    yield* putTask("task-running", "2026-12-15T01:02:00.000Z", 1, "running");
    yield* putTask("task-stale", "2026-12-14T20:00:00.000Z", 1);
    expect(yield* HostPower.agentsAtWork).toBe(false);
    yield* putTask("task-overdue", "2026-12-15T00:55:00.000Z", 1);
    expect(yield* HostPower.agentsAtWork).toBe(true);
    yield* putTask("task-overdue", "2026-12-15T00:55:00.000Z", 0);

    // A task <3 min away does not mask a later task when computing relay wakeAt.
    yield* putTask("task-too-soon", "2026-12-15T01:02:00.000Z", 1);
    const minAt = baseMs + HostPower.SCHEDULED_TASK_WAKE_LEAD_MS + 60_000;
    expect(yield* HostPower.nextScheduledTaskAt(minAt)).toBe(
      Date.parse("2026-12-15T08:45:00.000Z"),
    );

    // External PrepareForSleep sends wakeAt for the 08:45 task (skipping the 01:02 task) and suppresses heartbeats.
    const host = newHost();
    yield* hostPower(host, yield* Ref.make(false), {
      sleepSignals: true,
      nextScheduledTaskAt: (cutoff) =>
        HostPower.nextScheduledTaskAt(cutoff).pipe(
          Effect.provideService(SqlClient.SqlClient, sql),
          Effect.orElseSucceed(() => null),
        ),
    });
    yield* settle("1 second");
    const heartbeatsBeforeSleep = host.relay.filter((p) => p.endsWith("/heartbeat")).length;
    yield* prepareForSleep(host, true);
    yield* settle("1 second");
    const sleepingPost = host.relayBodies.find((entry) => entry.path.endsWith("/sleeping"));
    expect(sleepingPost?.body).toEqual({ wakeAt: "2026-12-15T08:43:00.000Z" });
    // A periodic heartbeat tick right after sleeping must not cancel the scheduled wake.
    yield* TestClock.adjust("25 seconds");
    expect(host.relay.filter((p) => p.endsWith("/heartbeat")).length).toBe(heartbeatsBeforeSleep);

    // On resume, heartbeats resume immediately.
    yield* prepareForSleep(host, false);
    yield* settle("1 second");
    expect(host.relay.filter((p) => p.endsWith("/heartbeat")).length).toBeGreaterThan(
      heartbeatsBeforeSleep,
    );

    // When only a task <3 min away exists, sleeping sends `{}` (no wakeAt).
    const hostNoWake = { ...newHost(), locked: true };
    const powerNoWake = yield* hostPower(hostNoWake, yield* Ref.make(false), {
      nextScheduledTaskAt: () => Effect.succeed(null),
    });
    yield* powerNoWake.setSleepWhenDone(true);
    yield* TestClock.adjust("6 minutes");
    yield* Deferred.await(hostNoWake.suspended);
    const noWakePost = hostNoWake.relayBodies.find((entry) => entry.path.endsWith("/sleeping"));
    expect(noWakePost?.body).toEqual({});
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(NodeServices.layer, SqlitePersistence.layerMemory)),
  ),
);

it.effect("keeps its state in power.json across restarts", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped();
    const make = HostPower.makeHostPower({
      filePath: `${dir}/storefront/power.json`,
      environmentId: "env",
      hasActiveRun: Effect.succeed(false),
    }).pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, fakeSpawner(newHost())),
      Effect.provideService(HttpClient.HttpClient, fakeRelay(newHost())),
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
    );
    yield* Effect.scoped((yield* Effect.scoped(make)).setStayAwake(true));
    const again = yield* make;
    expect((yield* again.status).stayAwake).toBe(true);
    expect((yield* again.status).relay).toBeNull();
  }).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(NodeServices.layer))),
);

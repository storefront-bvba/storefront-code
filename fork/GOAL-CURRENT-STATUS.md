# Storefront Code: current status

How each wish in [GOAL.md](GOAL.md) stands today. Update this file whenever something changes: a
patch, a PR, a sync, a decision, a finding.

- **Fork base:** upstream `v0.1.18` (2026-12-26, 2,398 commits past `v0.1.17`), branch `storefront`.
- **Last checked against upstream:** `v0.1.18` (2026-12-26). File references below may drift across rebases.
- **Patches carried** (commits on `storefront`, oldest first):
  1. `fork:` goal and status docs; `CLAUDE.md` imports `fork/GOAL.md`.
  2. `fork(server):` nothing goes to the T3 team by default (reworked on 2026-12-26 for upstream's tiers,
     `#56412`): no built-in host in `apps/server/src/telemetry/AnalyticsService.ts`, and in
     `packages/contracts/src/settings.ts` `DEFAULT_TELEMETRY_TIER` is `off` (it also gates relay traces)
     and agent feedback is `off`. The app never asks Apple for a newer store release
     (`packages/client-runtime/src/appStore.ts`). The guard holds each of these lines.
  3. `fork(mobile):` app identity in `apps/mobile/storefront-identity.ts`, applied by the last line
     of `apps/mobile/app.config.ts` (plus one import), icon in `fork/assets/`.
  4. `fork:` telemetry guard `fork/scripts/check-telemetry.mjs` with `fork/telemetry-baseline.json`.
  5. `fork(shared):` update source `storefront-bvba/storefront-code` instead of `pingdotgg/t3code`
     (`packages/shared/src/cliRelease.ts`, 1 line), so no client or `t3 update` swaps in an upstream build.
  6. `fork:` build and install scripts in `fork/scripts/` (iOS TestFlight, build keychain, App Store
     Connect API, Linux runtime in an Ubuntu container, runtime install with backup). Since 2026-12-26 the
     install can go past threads that agreed (`AGREED_THREADS`, for a host that is never quiet), looks for
     quiet again after the backup, reports to a thread (`NOTIFY_THREAD`), and goes back to a backup with
     the archive that made it (`RESTORE_BACKUP`; its restart of the service is not tried yet).
  7. F5, host-sent push (6 commits, 2026-11-26): new files in `apps/server/src/storefront/push/`
     and `apps/mobile/src/storefront/push/`, `packages/contracts/src/storefrontPush.ts`,
     `fork/scripts/check-push-port.mjs` and `fork/scripts/apns-check.mjs`; edits of 2-7 lines in
     `AgentAwarenessRelay.ts`, `cloud/config.ts`, `server.ts`, `environmentHttp.ts`,
     `CloudAuthProvider.tsx`, `lib/runtime.ts`, `remoteRegistration.ts`,
     `SettingsNotificationsRouteScreen.tsx` and `SettingsRouteScreen.tsx` (see F5 below).
  8. `fork(shared):` no favicon lookups at Google: `faviconUrlForOrigin` returns `null`
     (`packages/shared/src/favicon.ts`, 1 line plus a comment; two tests follow).
  9. `fork:` the guard checks hard-coded hosts and built artifacts; the Linux build runs it.
  10. `fork:` the runtime install backs up `secrets/` and `attachments/` and checks the managed
      policy with the new runtime before the switch.
  11. `fork(server):` triage off: no triage capability (`apps/server/src/environment/ServerEnvironment.ts`,
      1 line) and `t3 triage` refuses unless `STOREFRONT_TRIAGE=1` (`apps/server/src/cli/triage.ts`, 5 lines).
  12. `fork(web):` "Storefront Code" in window titles and the web manifest (`apps/web/src/branding.ts`,
      `apps/web/vite.config.ts`, `apps/web/public/manifest.webmanifest`, 1 line each).
  13. `fork:` typecheck and test gate `fork/scripts/check-build.sh` and a boot check of the built web
      client in the Linux build.
  14. `fork:` host configuration templates in `fork/host/` (managed policy, service environment).
  15. `fork(server):` Deepgram transcription on the environment (`apps/server/src/storefront/deepgram/`,
      one line in `apps/server/src/server.ts`). F2.
  16. `fork(mobile):` live words while dictating to an environment (`apps/mobile/src/storefront/voice/`,
      one-line mounts in `VoiceInputProvider.tsx`, `voiceDestination.ts`, `ComposerDictationControl.tsx`). F2.
  17. `fork(mobile):` transcript cleanup on the phone after Deepgram dictation
      (`apps/mobile/src/storefront/voice/transcriptCleanup.ts`, one line in `VoiceInputProvider.tsx`). F2.
  18. ~~`fork(server):` a Claude Code subagent's effort follows its transcript~~ — dropped on 2026-12-19 (merged upstream in `#50194`, `b320438d9f`). F3.
  19. `fork:` usage display: `packages/shared/src/usageLimitsDisplay.ts`, one pooled meter on web and
      mobile, `ThreadUsageIndicator.tsx` in a thread (N2 `% used / % remaining` setting dropped on
      2026-12-19 in favor of upstream `#49835` `usageLimitsShowUsed`; mobile keeps the "Show in threads"
      switch in `SettingsAppearanceRouteScreen.tsx`). F4, N1, N2.
  20. `fork(mobile):` B1 (2 commits, 2026-11-26): a Live Activity the app starts links to its thread;
      taps beside the rows open a thread that needs you, else a finished one (a tap on a row opens that
      row's thread since upstream `#65874`, 2026-12-26) (B2 `6e7f9885fe`, merged in `#44048`,
      and B3 `1555a54779`, covered by `#45003`, were dropped on 2026-12-04).
  21. `fork(mobile):` our names and look in the app: "Code" on the home screen, icon, splash (stripping
      upstream's iOS full-screen T3 splash override in `storefront-identity.ts`), welcome-motion S mark
      (`WelcomeIntro.tsx`), the S mark in the title, widget and Live Activity, and a Babel plugin that
      renames "T3 Code" in the app's strings (Beta badge removal dropped on 2026-12-19: upstream `#49804`
      already omits it on production builds; assets from `fork/scripts/brand-assets.py`).
  22. `fork(server):` fast voice cleanup: with `STOREFRONT_CLEANUP_MODEL`, cleanup calls the hub's
      Messages API directly with thinking off and decodes the `{ transcription }` JSON reply via
      `decodeJsonReply` (`apps/server/src/storefront/cleanup/HubCleanup.ts`, one line in
      `apps/server/src/speech/http.ts`). F2.
  23. `fork(server):` `STOREFRONT_HUB_ORIGIN` names the API origin of a hub whose usage source has
      another address (`apps/server/src/storefront/usage/hubOrigin.ts`, one line in
      `apps/server/src/usage/UsageLimitSources.ts`). Fixes the missing usage pill in threads. F4.
  24. `fork(mobile):` "% left / % used" beside the meters on Usage → Limits
      (`UsageLimitDisplayControl.tsx`, one line in `UsageRouteScreen.tsx`) and full account names
      instead of initials in the pooled meter. N1, N2.
  25. F8, sleep and wake (2026-11-27, server live since 12:13): `fork/wake-relay/`, `apps/server/src/storefront/power/`
      (one line each in `server.ts` and `packages/contracts/src/environmentHttp.ts`, one export in its
      `index.ts`), `apps/mobile/src/storefront/power/` (route in `Stack.tsx`, rows in
      `SettingsRouteScreen.tsx`, search terms, one line in `App.tsx`) and
      `apps/web/src/components/settings/sleepWake/` (route file and one line per settings table).
  26. `fork(mobile):` Rename and Regenerate title on the first level of a thread's menu
      (`apps/mobile/src/storefront/threads/threadMenuLayout.ts`, one import in
      `thread-list-v2-items.tsx`; upstream's layout and its test are untouched).
  27. F8 additions (2026-11-27): a message queued for a sleeping host wakes it
      (`apps/mobile/src/storefront/power/wakeForQueuedMessages.ts`, one line in `App.tsx`), and so
      does dictation (`apps/mobile/src/storefront/voice/wakingVoice.ts`; small mounts in
      `voiceDestination.ts`, `VoiceInputProvider.tsx`, `ComposerDictationControl.tsx`).
  28. `fork(mobile):` the usage pill's second line, when the next reset happens as a clock time
      to the minute, never a countdown ("100% at 20:00" today, "Monday 18:00" later)
      (`packages/shared/src/usageLimitsDisplay.ts`, `ThreadUsageIndicator.tsx`). F4.
  29. F2b, Ogg Opus for dictation (design [design/F2-opus-voice.md](design/F2-opus-voice.md)):
      `apps/server/src/storefront/voice/` and `deepgram/DeepgramClient.ts`, the native module
      `apps/mobile/modules/storefront-opus/`, `apps/mobile/src/storefront/voice/{ogg,liveOgg,opusVoice}.ts`,
      and the `feed` type in `packages/client-runtime/src/voice-input/stream.ts` (bytes too).
  30. F8: Sleep when done waits until the computer has been quiet for 5 minutes
      (`apps/server/src/storefront/power/hostLoad.ts`, `busy` and `busyWith` in the contract, labels
      on the phone and web).
  31. `fork:` a queued run keeps the Live Activity (one case moved in
      `packages/shared/src/agentAwareness.ts`).
  32. `fork:` a finished thread rings without a text notification (`HostAgentActivity.ts`; the open
      app rings without an empty banner, `foregroundNotificationBehavior.ts`).
  33. `fork(web):` full account names in the pooled usage meter (`UsageLimitsPooled.tsx`).
  34. `fork(web):` the Usage page says when a limit resets as a clock time (`formatResetsIn` and
      `resetTimeText` in `packages/shared/src/usageLimitsCopy.ts`, two lines on web).
  35. `fork(web):` the open thread's usage limit always in view: a strip in the sidebar footer, a
      ring left of the composer's mic without a sidebar (`apps/web/src/components/storefrontUsage/`,
      one mount each in `ChatView.tsx`, `SidebarChrome.tsx` and `ChatComposer.tsx`; in the collapsed
      narrow composer the ring sits at the right of the model row, a second mount there). A click
      opens the thread's usage panel, a second click closes it (2026-11-27, after `.129`).
  36. `fork(web):` account names show without a blur (`RedactedSensitiveText.tsx` starts
      revealed; a click still hides one).
  37. `fork(mobile):` account names show without `••••••@••••••` first (Usage page, account
      detail, Settings → Providers, in `ProviderAccount.tsx` since v0.1.18; a tap still hides one).
  38. `fork(mobile):` the Usage page and the thread's limits panel say when a limit resets as a
      clock time (`resetLabels` and `refillLabel` in `UsageLimitsSection.tsx` use the shared
      `formatResetsIn` and `resetTimeText` of patch 34).
  39. `fork(server):` a hub's Claude account shows its plan ("Claude Ultra Subscription") when the
      hub lists one (`plan` in `auth-files`, `apps/server/src/usage/cliproxyApi.ts`). CLIProxyAPI
      itself has no such field; our t3hub on o1 sends it from the plugin's `plans` since
      2026-11-27 15:24 (cpa-plugin-expiring-first `4f95891`). Upstream hard-codes "Claude
      Subscription".
  40. `fork:` weekly upstream check: the skill `.agents/skills/storefront-upstream-check/` and
      `fork/scripts/upstream-check.sh` (release notes, watched paths, migrations, dry-run merge,
      guards on the merged tree in a scratch worktree). Advice only. The quick first read is the
      skill `storefront-upstream-news` with `fork/scripts/upstream-news.sh`: what is new since the
      previous look, in plain words, without conflicts or guards.
  41. `fork(server):` temporary cleanup log: with `STOREFRONT_CLEANUP_LOG`, every voice cleanup
      appends raw text, cleaned text, draft and duration to that file
      (`apps/server/src/storefront/cleanup/cleanupLog.ts`, one pipe in `HubCleanup.ts`). F2. Drop it
      after the review (Wouter's task, from 2026-12-05).
  42. `fork(server):` the host's Deepgram vocabulary in a text file
      (`STOREFRONT_DEEPGRAM_KEYTERMS_FILE`, read per recording; `hostKeyterms` in
      `deepgramRequest.ts`, a few lines in `DeepgramClient.ts`). F2.
  43. `fork(server):` accurate Live Activities: an unchanged card with unfinished rows is sent again
      every 4 minutes (`refresh` in `HostAgentActivity.ts`, scheduled in `HostPush.ts`), and the
      host says it sleeps before a suspend and that it woke after one, also for suspends started
      elsewhere (`apps/server/src/storefront/power/sleepSignals.ts`, logind through `gdbus`, a
      delay lock). See F8 in [design/F8-sleep-and-wake.md](design/F8-sleep-and-wake.md). F5, F8.
  44. `fork(mobile):` the Live Activity shows a sleeping host ("Host asleep", work in flight
      "Asleep"; `hostAsleepAt` in `AgentActivity.tsx`). F8.
  45. `fork(mobile):` live dictation words in a block above the dictation row, up to about seven
      lines, newest in view (`LiveVoiceTranscriptBlock`, one mount in `ThreadComposer.tsx`, a
      `showsTranscript` prop on `ComposerDictationStatus`). Web already shows about five lines.
      Issue comments and scheduled task prompts keep the two-line row. F2.
  46. `fork:` the Usage page draws each pooled limit as the Expiring First status page does
      (2026-11-29): a timeline from now to the end of the window with every account's reset on it,
      above one bar where each account fills its share with what it used, soonest reset first, plus
      the pool right after its next reset ("33% in 2d 4h") and a "Per account" list. Upright on
      narrow screens. Geometry in `poolTimeline` (`packages/shared/src/usageLimitsDisplay.ts`,
      replaces `poolMeter`); web `apps/web/src/components/storefrontUsage/PoolTimelineCard.tsx`,
      mobile `apps/mobile/src/storefront/usage/PoolTimelineCard.tsx`, each mounted in its
      `UsageLimitsPooled.tsx`. The account the hub sends new sessions to stands out of the bar
      (`newSessions` on `UsageLimitSourceAccount`, read from t3hub's `new_sessions` in
      `cliproxyApi.ts`; cpa-plugin-expiring-first v1.11.0 sends it in active mode, on o1 since
      2026-11-29 14:28). Server `.158` and TestFlight `202611291327`. N1, N2.
  47. `fork:` sending a message follows it only when you were at the end of the conversation
      (2026-11-29); scrolled up, you stay where you were reading. iOS: `shouldFollowThreadFeedSubmission`
      (`apps/mobile/src/features/threads/thread-feed-scroll-position.ts`, test beside it) used in
      `ThreadDetailScreen.tsx`; web and desktop: a guard in `anchorNewTurn`
      (`apps/web/src/components/chat/useTimelineFollow.ts`, 2 lines). Server `.161`, TestFlight `202611300454`. B4.
  48. ~~`fork:` a message an agent shows with `send_to_user` can be cited on mobile, as on web~~ —
      dropped on 2026-12-19 (merged upstream in `#58242`, `e38463bcee`). B5.
  49. ~~`fork(mobile):` iOS dictation as a second engine beside Deepgram~~ — dropped on 2026-12-01
      (reverted `4acf806960`; iOS dictation was not a success, Deepgram suffices). F2.
  50. `fork(mobile):` cap the iOS background connection grace task to 6 seconds after entering
      background instead of burning the full ~30 s iOS budget on every app switch/lock
      (`apps/mobile/modules/t3-native-controls/ios/T3BackgroundGraceSubscriber.swift`). Upstream PR `#49504` (updated 2026-12-07 with iPhone battery result: 6m Background vs 1h 22m On Screen, down from 32m vs 1h 18m); TestFlight `202612051718`.
  51. `fork(mobile):` bound outbox wake nudges for a sleeping host to 3 minutes per queued batch
      so a host that stays off falls back to supervisor backoff instead of ticking forever
      (`apps/mobile/src/storefront/power/wakeTargets.ts`, `wakeForQueuedMessages.ts`, test beside it). F8; TestFlight `202612051718`.
  52. `fork(server):` Sleep when done waits for background agents, shells and Monitors that outlive
      their turn, not only for runs (`agentsAtWork` in `apps/server/src/storefront/power/HostPower.ts`,
      test beside it); `install-runtime.sh` and `restart-when-idle.sh` wait for them before a restart.
      On 2026-12-05 at 23:49 the PC slept until 06:43 under a background agent. F8. Server `0.1.13-storefront.2535`, built 2026-12-06 and installed by `install-runtime.sh` once the host was idle.
  53. `fork:` external http(s) links opened from the local web UI on loopback (such as the isolated
      Chrome `--app` launcher with `--user-data-dir` and `--disable-extensions`) hand off to the
      host's default system browser via `POST /api/storefront/shell/open-external` instead of
      opening in the profile-less webapp (`packages/contracts/src/storefrontShell.ts`,
      `apps/server/src/storefront/shell/`, `apps/web/src/storefront/openExternal.ts`; tiny mounts in
      `environmentHttp.ts`, `index.ts`, `server.ts`, `localApi.ts`, `appInit.tsx`). Remote clients keep
      native browser link opening.
  54. `fork:` one unified Usage card per provider (2026-12-09): Claude combines Weekly + scoped Fable
      into a single card (shared timeline, paired Fable sub-bar beneath Weekly, one Per account table,
      consistent account colors across windows); Antigravity combines all 4 windows into one card
      (shared weekly timeline, Gemini Models first then Claude and GPT models, inline 5-hour gauge
      per model group, rounded expiring unused %). Shared layout in `providerUsageLayout`
      (`packages/shared/src/usageLimitsDisplay.ts`), web `apps/web/src/components/storefrontUsage/PoolTimelineCard.tsx`
      and mobile `apps/mobile/src/storefront/usage/PoolTimelineCard.tsx`, mounted in their
      `UsageLimitsPooled.tsx`. Server `0.1.13-storefront.2539` (live since 2026-12-09 23:44) and TestFlight `202612091217`. N1, N2.
  55. `fork:` cap Claude Fable (50% share) and other `seven_day_*` sub-windows by remaining Weekly quota
      (2026-12-10): `effectiveScopedWeeklyWindow` in `packages/shared/src/usageLimits.ts`, wired into
      `poolMember`, `threadLimitWindows`, web `LimitWindows`, and mobile `AccountLimits`, plus clean
      spacing between raised `new sessions` segments in web and mobile `PoolTimelineCard.tsx`. Upstream
      PR [#52567](https://github.com/pingdotgg/t3code/pull/52567) (`fix/claude-fable-weekly-cap`).
      Server `0.1.13-storefront.2541` (idle swap scheduled) and TestFlight `202612101127`. N1, N2.
  56. `fork(web):` hide redundant local-model, hardware, language, silence, and cleanup-model rows in
      Settings → Voice when the chosen environment transcribes with Deepgram (`storefront/deepgram`),
      showing `· Deepgram Nova-3` in `Transcribe with` and a compact Deepgram row with `Test model`
      (`apps/web/src/components/settings/StorefrontDeepgramVoice.tsx`, browser test beside it, small
      mount in `VoiceSettingsPanel.tsx`). Server `0.1.13-storefront.2543` (superseded by `.2545`). F2.
  57. `fork:` per-project default-branch GitHub Actions CI status badges (quiet when green, blue dot while
      running/deploying, red dot when failed) + **Workflows** icon in the sidebar footer when workflows are
      enabled (2026-12-14): `GET /api/storefront/ci` (`packages/contracts/src/storefrontCi.ts`,
      `apps/server/src/storefront/ci/HostCiStatus.ts` + `http.ts`, cached 45 s per host), web strip,
      project-folder dot and waiting-thread dot (`apps/web/src/components/storefrontCi/CiStatusBadge.tsx`,
      unit + browser tests, small mounts in `SidebarChrome.tsx`, `SidebarProjectFolderHeader.tsx`,
      `SidebarThreadRow.tsx`), and mobile CI strip + waiting-thread dot (`apps/mobile/src/storefront/ci/`,
      mounts in `HomeScreen.tsx`, `ThreadNavigationSidebar.tsx`, `thread-list-v2-items.tsx`).
      Server `0.1.13-storefront.2545` (live since 2026-12-14 18:14) and TestFlight `202612141719`.
  58. `fix(server):` exclude `IsDaemon: true` Antigravity `schedule` tool calls from
      `antigravityToolOutlivesPrompt` (`apps/server/src/provider/acp/AntigravityProtocol.ts`, test
      beside it), matching `antigravityCommandOutlivesPrompt` so daemon crons do not hold turns open
      forever. Upstream PR candidate.
  59. `fork:` F8 sleep-on-idle and scheduled-wake hardening (2026-12-15): `HostPower.ts` holds a
      `--what=sleep` inhibitor (60 s grace, respecting `keepAwakeWhileAgentsWork`, 15 s poll) while
      `backgroundAgentsAtWork` is true (active subagents, completion-holding `pendingBackgroundTasks`
      via `backgroundWorkHoldsCompletion`, or enabled `scheduled_tasks` due within 5 min), suppresses
      heartbeats during sleep announcement so a pre-suspend heartbeat cannot cancel
      `sleptAt`/`scheduledWakeAt`, logs compact waiting transitions, and sends `{ wakeAt }`
      (`next_run_at - 2 min`) on suspend to `fork/wake-relay/relay.ts` (which wakes sleeping hosts on
      time via WoL with transient-failure retry and 10 min expiry); `hostLoad.ts` treats active
      GitHub Actions `Runner.Worker` processes as busy even at low CPU and waits 5 quiet minutes
      after exit. Server `0.1.13-storefront.2550` and `wake-relay` on o1.
  60. `fork(usage):` surface expired/unavailable hub accounts clearly instead of stale `0%` across
      server, web and iOS (2026-12-18): `UsageLimitSources.ts` no longer masks HTTP `401`/`403`/`503`
      hub account failures behind `keepLastGoodReadings` (while keeping transient `429`/network fallback),
      `cliproxyApi.ts` preserves `plan` on failed reads, `collectPoolUnavailableAccounts` + `poolTimeline`
      in `packages/shared/src/usageLimitsDisplay.ts` compute stable series colors and `activeFraction`,
      and web (`apps/web/src/components/storefrontUsage/PoolTimelineCard.tsx` + `UsageLimitsPooled.tsx`)
      plus iOS (`apps/mobile/src/storefront/usage/PoolTimelineCard.tsx` + `UsageLimitsPooled.tsx`)
      show `used (X of Y active)`, a red alert banner, a separated red-hatched unavailable bar segment
      (and Fable sub-bar) with `unavailable`/`off` scale label, and auto-expanded `Per account` error rows
      (plus `UnavailablePoolCard` when every account of a driver is unavailable).
      Server `0.1.13-storefront.2551` (idle swap scheduled) and TestFlight `202612181509`. N1, N2.
  61. `fork(server):` paired browsers and devices stay signed in while used (2026-12-26): each use moves
      the session to 365 days from then, instead of a fixed 30 days after pairing. Rules in
      `apps/server/src/storefront/auth/pairedSessions.ts`; small edits in `SessionStore.ts`,
      `EnvironmentAuth.ts`, `auth/http.ts` (a page load sends the cookie again) and
      `persistence/AuthSessions.ts` (each start applies the window to older sessions, from their last
      use). Agent, CLI, T3 Connect and peer sessions keep upstream's lifetimes.
  62. `fix(server)`, `fix(mobile)`: a failed dictation can be retried on a Deepgram host (2026-12-26, found in
      the v0.1.18 review). `DeepgramSpeech.transcribe` read every upload as Float32, so 16-bit PCM (web
      and phone) and M4A uploads came out as noise or `invalid_audio`; it now follows the upload's
      encoding. The phone keeps its finished Ogg recording for upstream's new Retry
      (`apps/mobile/src/storefront/voice/liveVoice.ts`). F2.
  63. `fix(mobile):` dictation on the iPhone starts without waiting (2026-12-28), all in the iOS part of
      `patches/expo-audio@58.0.12.patch`: `AudioStream.start` keeps the audio session the app just
      opened, AirPods record at full quality, and music from a speaker pauses. See "Slow start of a
      dictation" under F2. TestFlight `202612281540`. F2.
  64. `fix(server):` voice cleanup works again, now with Sonnet 5.6 (2026-12-28). Since the v0.1.18
      rebase every cleanup failed (18 of 18; 25 of 25 worked before) and the raw transcript went in:
      upstream moved "reply in JSON" out of the shared cleanup prompt, and `HubCleanup.ts` did not
      ask for it. It now has the API enforce the format. Sonnet 5.6 cannot turn thinking off, so it
      runs at low effort: median 1.0 s, slowest 3.7 s on the 18 failed dictations (Sonnet 5.5:
      1.7 s and 3.3 s). F2.
- **Run the guards** after every rebase: `node fork/scripts/check-telemetry.mjs` and
  `node fork/scripts/check-push-port.mjs` (upstream changed relay code that F5 copied). The Linux build runs
  it on the source, runs `fork/scripts/check-build.sh`, and checks its own archive with
  `check-telemetry.mjs --artifact`. The iOS build runs the source guard only; check the app by hand.
  The gate and the web boot check add about 5 minutes; a whole Linux build took 7 minutes with warm
  caches (2026-11-26).
- **Expected upstream test failures** (skipped by name in `fork/scripts/check-build.sh`):
  - `apps/mobile/app.config.test.ts` ("keeps the iOS and Android identifiers"): T3's bundle IDs.
  - `apps/mobile/src/features/settings/environment-maintenance.test.ts` (2 cases) and
    `packages/ssh/src/tunnel.test.ts` ("only downloads a release archive the host can run: Darwin
    arm64"): upstream's release repository, which patch 5 replaces.
  - `apps/server/src/cli/update.test.ts` (1 case, upstream's release repository, patch 5) and
    `apps/server/src/telemetry/AnalyticsService.test.ts` (none any more: its harness opts in, patch 2).
  - Only on the Omarchy PC, not in the build container: `scripts/install.test.ts` (Arch's `sh` is
    bash, which sets `SHELL`), `apps/web/src/bundledDev.test.ts` (a stray `/tmp/tsconfig.json`) and `apps/web/src/lib/bootError.test.ts` (counts "outer", which
    `/home/wouter` contains).

## Where we left off (2026-11-27, morning)

Wouter's first results with build 202611261732 on the iPhone (2026-11-27):

- Good: push and Live Activities, B2 (selecting to the left), the pooled meter.
- Voice cleanup too slow: 4.4 s on the host for one sentence. Cause: cleanup ran as a Claude Code
  session (process start, a 7,400-token system prompt, a second turn for structured output) on
  Haiku 5.5, which thinks by default. Fixed by patch 22: Sonnet 5.5 with thinking off and low
  effort straight through the hub takes 0.7-0.9 s and resolves Flemish self-corrections and
  misheard jargon (Haiku without thinking left "nee ik bedoel" corrections in and was slower).
- No usage pill in threads. Cause: clients pair a thread with a hub by origin; Claude reports
  `https://cpa.storefront.be`, the usage source is t3hub at `http://192.168.0.188:8318`. Fixed by
  patch 23 (`STOREFRONT_HUB_ORIGIN`), which also fixes web's thread details card.
- Meter: wanted a "% left / % used" toggle beside it (the setting under Appearance was not found)
  and full account names instead of initials. Patch 24.
- Not reported yet: icon and names, B1 from a real push, B3, removing the official app.

Next, in this order:

1. **Ship the round of 2026-11-27**: the relay runs on o1 since 10:41 (machine `wake`), host
   tokens and `STOREFRONT_WAKE_RELAY_*` are in `~/.t3/service.env`. Server `0.1.12-storefront.123`
   (patches 25-35) ran from 12:13 (threads 460 → 460; the relay gets its heartbeat every 20 s).
   Follow-up `0.1.12-storefront.129` (patch 36 and the collapsed-composer ring) runs since 13:46
   (backup `~/.t3/backups/2026-11-27-1346-before-0.1.12-storefront.129`, threads 461 → 461). The
   next server build, `0.1.12-storefront.135` (the panel toggle of patch 35 and patch 39), was
   built at 15:32 with every check passed and runs since 16:47 (backup
   `~/.t3/backups/2026-11-27-1647-before-0.1.12-storefront.135`, threads 466 → 466; the relay saw
   its heartbeat at 16:47:51). `.132` from 15:24 was never installed: it lacks patch 39. TestFlight build
   202611271425 (patches 37 and 38 on top of 202611271040) uploaded at 15:37. The relay
   also allows the web app at `http://localhost:3773` since 13:00 (its CORS list on o1; the
   Sleep & wake page said it could not reach the relay). TestFlight build 202611271040
   uploaded (F8 screens, waking for messages and dictation, the thread menu, Opus with the new
   native module, the usage switch and names, the reset line, Done without a banner); build
   202611270942 is superseded (it does not know `busy`). 202611271040 is the Opus module's first
   iOS build (before, only macOS with the same AudioToolbox encoder). Then Wouter checks: the pill's reset line, Sleep when done on the PC (also
   that it waits for a busy PC), Wake up, a message and a dictation to the sleeping PC, dictation
   data (Opus), Done only ringing, and on web the sidebar strip and the composer ring. Key expiry
   of the machine `wake` is off (Wouter, 2026-11-27; `KeyExpiry` absent in its status).
2. **Upstream PRs**: B2 landed in upstream `main` on 2026-12-03 via
   [#44048](https://github.com/pingdotgg/t3code/pull/44048) (superseding our
   [#44030](https://github.com/pingdotgg/t3code/pull/44030), keeping Wouter's commit plus an iOS
   regression test); B3 is already fixed upstream by
   [#45003](https://github.com/pingdotgg/t3code/pull/45003) (`b08cfebf90`, merged 2026-11-28,
   already in our base) — drop both fork commits (`6e7f9885fe` and `1555a54779`) at the next
   rebase. B2 worktree and branch cleaned up (`pr-evidence-b2` kept). **F3 landed in upstream `main`**
   on 2026-12-06 via [#50194](https://github.com/pingdotgg/t3code/pull/50194) (`b320438d9f`, superseding
   our [#48099](https://github.com/pingdotgg/t3code/pull/48099) via factory PR `#48175`) — drop fork
   patch 18 at the next rebase. **B1 (link fix) is open** as
   [#48108](https://github.com/pingdotgg/t3code/pull/48108) (branch
   `fix/ios-live-activity-tap-opens-thread`, rebased 2026-12-07 onto `upstream/main` `f5ceb9c6f2` as
   `f2d36baf2a`, worktree `../storefront-code-pr-b1`, evidence on prerelease `pr-evidence-b1`; factory
   PR [#48220](https://github.com/pingdotgg/t3code/pull/48220) stopped on manual proof). **Patch 50
   (iOS background grace cap) is open** as [#49504](https://github.com/pingdotgg/t3code/pull/49504)
   (updated 2026-12-07 with iPhone battery verification: 6m Background vs 1h 22m On Screen). Other
   candidates (2/3 open now): B5 (Cite on
   `send_to_user` messages) and patch 43 (Live Activity refresh). The PR names the model, as
   upstream asks; Wouter allowed that for upstream PRs (2026-11-27).
   Ideas comments (#32516, #40926, #32499) and an Idea for Opus voice streaming as drafts for him.
3. **F8, sleep and wake**: built on 2026-11-27 after Wouter approved
   [design/F8-sleep-and-wake.md](design/F8-sleep-and-wake.md): the relay `fork/wake-relay/`, the
   host side `apps/server/src/storefront/power/`, Settings → Sleep & wake on the phone
   (`apps/mobile/src/storefront/power/`) and on web (`apps/web/src/components/settings/sleepWake/`).
   Lock detection was checked with Wouter's screen locked (Omarchy's helper, not logind). A message
   sent to a thread on a sleeping host wakes it (`wakeForQueuedMessages.ts`). To ship:
   Wouter puts a Tailscale auth key for the machine "wake" in `~/Desktop/secret.txt`; then deploy
   the relay on o1's Docker VM (`/home/wouter/storefront-wake/`, hosts: Omarchy with its MAC,
   MacBook without wake), put the host and client tokens in `~/.t3/storefront/` and the
   `STOREFRONT_WAKE_RELAY_*` lines in `~/.t3/service.env`, one server round, one TestFlight build,
   and a first real Sleep when done on the PC. Not done yet: a `test-t3-app` pass of the web page
   and the app screen on a device; replacing the app's connection error with "Asleep · Wake up"
   outside the Sleep & wake screen.
4. **The server round after that**: rename "T3 Code" in the web UI the way
   the app does (a build-time transform), plus whatever else touches the server by then.
5. **Later:** N3 (ERP remote API: OAuth, `T3CODE_MCP_WEBHOOK_ALLOWED_HOSTS`), the `t3code://` link
   scheme, "Copy thread" links that still point at `app.t3.codes`, catalogs for new strings, and the
   unused T3 account token `~/.t3/userdata/secrets/cloud-cli-oauth-token.bin` (backed up in
   `~/.t3/backups/2026-11-26-1841-before-restart`; delete once nothing needs it).

How to ship:

- **Server:** `fork/scripts/build-linux-cli.sh`, then start `fork/scripts/install-runtime.sh <archive>`
  detached (`systemd-run --user --collect --unit=storefront-code-switch …`); it waits until no thread
  runs. A policy or `service.env` change alone: `fork/scripts/restart-when-idle.sh` the same way.
- **iOS:** on the MacBook over SSH (`ssh macbook`): `git pull --ff-only`, `pnpm install` through
  `mise exec node@26.13.1 pnpm@12.14.0 --` with `/opt/homebrew/bin` on PATH, then
  `nohup env ASC_KEY_ID=… ASC_ISSUER_ID=… fork/scripts/ios-testflight.sh > /tmp/sc-build.log 2>&1 &`
  (both IDs in `~/.local/share/storefront-code/asc.env` on the Omarchy PC). Then
  `node fork/scripts/asc.mjs builds` with that file sourced shows when Apple has processed it.

## Overview

Sizes: S = hours, M = a day or two, L = several days. "Upstream" is our estimate of whether
upstream would take it.

| #   | Wish                                                    | State                                                                                                                                                                                                                                            | Route                                                                                                                 | Size | Upstream                                   |
| --- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------ |
| B1  | Live Activity tap opens the right thread                | Fixed in fork since 2026-11-26 (verified in simulator); link-fix PR #48108 open (rebased 2026-12-07 onto `f5ceb9c6f2`, evidence on `pr-evidence-b1`)                                                                                             | Upstream PR #48108 (open); order change in fork                                                                       | S    | Upstream PR #48108 (open)                  |
| B2  | Selecting text to the left closes the panel             | Merged upstream on 2026-12-03 via #44048 (superseding #44030); fork commit dropped on 2026-12-04                                                                                                                                                 | Upstream PR (merged)                                                                                                  | S    | Merged in #44048 (2026-12-03)              |
| B3  | Bottom menu bar stays visible in a thread               | Fixed upstream by #45003 (`b08cfebf90`, 2026-11-28); fork commit dropped on 2026-12-04                                                                                                                                                           | Fixed upstream (#45003)                                                                                               | S    | Already fixed upstream (#45003)            |
| B4  | Sending jumps to the end while you read higher up       | Fixed in fork (patch 47); live on web and desktop in `.161` (checked in the browser); iOS in TestFlight 202611300454, unit-tested only                                                                                                           | Fork; upstream treats it as a feature                                                                                 | S    | Doubtful (#38795, #44920 closed)           |
| B5  | "Cite" missing on the iPhone                            | Fixed in fork (patch 48), in TestFlight build 202611300454; typecheck and unit test, iPhone check open                                                                                                                                           | Upstream PR (fix), not opened                                                                                         | S    | Good (web already cites these)             |
| B6  | Blank thread on reopen during a long quiet run          | Open (2026-12-01, diagnosed); waiting for the `v0.1.14` rebase round                                                                                                                                                                             | Server bounded-snapshot fix + mobile button spacing                                                                   | S    | Good for the snapshot fix                  |
| F1  | No telemetry or tracking                                | Done: fork patches, guard and build checks; host runs our build with opt-outs and the managed policy (active since 2026-11-26 18:41)                                                                                                             | Config + small patch + guard                                                                                          | S    | No (on by default upstream)                |
| F2  | 2-step voice input (Deepgram)                           | Live since 2026-11-26; fast cleanup (patch 22) since 2026-11-27; Ogg Opus (F2b, ~1/20 of the PCM bytes) and waking dictation live on the host, app in TestFlight 1040 (iOS dictation trial of patch 49 dropped on 2026-12-01; Deepgram suffices) | Fork: Deepgram backend behind the environment's speech service, live stream from web and app, upstream's cleanup step | M–L  | No for now (closed #32530)                 |
| F3  | Subagent model and effort visible                       | Merged upstream on 2026-12-06 via #50194 (superseding #48099); drop fork patch 18 at the next rebase                                                                                                                                             | Upstream PR (merged)                                                                                                  | S    | Merged in #50194 (2026-12-06)              |
| F4  | Usage indicator in a thread                             | Pill since server .90 (patch 23); reset line as a clock time (app: TestFlight 1040) and on web a sidebar strip and composer ring (patches 28, 34, 35, live .123)                                                                                 | Own file + one mount; Idea #40926                                                                                     | S–M  | Doubtful (feature)                         |
| F5  | Only Tailscale or LAN, no T3 Connect                    | Done: own push and Live Activities checked on the iPhone (2026-11-26, again 2026-11-27); T3 Connect off by policy since 2026-11-26 18:41                                                                                                         | Fork: host sends push itself                                                                                          | L    | No (new connection method)                 |
| F6  | Own Apple account, TestFlight                           | Done: own TestFlight builds; latest 202611261732 ("Code", icon B, our names)                                                                                                                                                                     | Fork: `storefront-identity.ts`, `fork/scripts/`                                                                       | S    | No                                         |
| F7  | Full end-to-end encryption                              | Decided: nothing to build                                                                                                                                                                                                                        | Follows from F5 and push design                                                                                       | –    | –                                          |
| F8  | Sleep when done, stay awake, wake through a relay on o1 | Relay on o1 since 2026-11-27 10:41 (scheduled `wakeAt` added 2026-12-15); host sleep-on-idle hardened in `.2550` (patch 59: background-work inhibitor, `Runner.Worker` quiet check, scheduled-task `wakeAt`); app in TestFlight                  | Fork: host sleep service and app toggle; relay on o1 with a REST API sending Wake-on-LAN                              | L    | No (own infrastructure)                    |
| N1  | One combined usage meter for pooled accounts            | Done; since 2026-11-29 the Expiring First meter with a timeline of the resets (patch 46: server `.158` waits for idle, TestFlight `202611291327`)                                                                                                | Fork                                                                                                                  | S–M  | No                                         |
| N2  | Toggle % used / % remaining                             | Done in fork; the Usage page meter always reads as used since patch 46, so the switch beside it is gone again; it still sets the thread pill and the limits panel                                                                                | Fork; design follows Ideas #32499 and #30076                                                                          | S–M  | Possible once a maintainer agrees (#32499) |
| N3  | Remote API for ERP / ticket system                      | Exists via `/mcp`; config gaps                                                                                                                                                                                                                   | Config, maybe a small patch                                                                                           | S    | –                                          |

## Machines

| Machine            | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Omarchy PC (host)  | **Runs our build `0.1.13-storefront.2524` since 2026-12-04 17:19** (backup `~/.t3/backups/2026-12-04-1719-before-0.1.13-storefront.2524`, threads 788 → 788, telemetry opt-out in env). Before: `0.1.13-storefront.1604` from 2026-12-01 13:38 (backup `~/.t3/backups/2026-12-01-1338-before-0.1.13-storefront.1604`, threads 579 → 579), `0.1.13-storefront.1599` from 2026-12-01 12:21 (backup `~/.t3/backups/2026-12-01-1221-before-0.1.13-storefront.1599`, threads 577 → 577, telemetry opt-out in env). Before: `0.1.12-storefront.161` from 2026-11-30 06:03 (backup `~/.t3/backups/2026-11-30-0602-before-0.1.12-storefront.161`, threads 545 → 545), `.158` from 2026-11-29 17:31 (backup `~/.t3/backups/2026-11-29-1730-before-0.1.12-storefront.158`, threads 536 → 536), `.149` from 05:42 (backup `~/.t3/backups/2026-11-29-0541-before-0.1.12-storefront.149`, threads 528 → 528), `.135` from 2026-11-27 16:47 (backup `~/.t3/backups/2026-11-27-1647-before-0.1.12-storefront.135`, threads 466 → 466), `.129` from 13:46 (backup `~/.t3/backups/2026-11-27-1346-before-0.1.12-storefront.129`, threads 461 → 461), `.123` from 12:13 (backup `~/.t3/backups/2026-11-27-1213-before-0.1.12-storefront.123`, threads 460 → 460; T3 pruned `.90`, its archive stays in `build/linux-cli/`), `.90` from 07:00, `.68` from 2026-11-26 16:59 (built with `fork/scripts/build-linux-cli.sh`, switched with `fork/scripts/install-runtime.sh`: backup `~/.t3/backups/2026-11-26-1658-before-0.1.12-storefront.68`, threads 448 → 448, telemetry opt-out in the server's environment; before that `.31` from 14:14). `t3` on PATH is ours (`~/.local/bin/t3`). T3 pruned the old 0.1.10 runtime after the switch, so rollback means: restore the database backup and install an earlier archive from `build/linux-cli/`. `.68` has the web icons, `storefront-mark.svg` and the loading-screen logo built in. `t3code-bin` (desktop app and CLI) removed; Tailscale 1.104.7. The web UI opens from the launcher "Storefront Code" in its own extension-free Chromium profile; the Mac uses `https://omarchy.taila38105.ts.net` in Chrome. |
| iPhone             | Storefront Code ("Code") from TestFlight, paired over Tailscale; own push and Live Activities work. The official T3 Code app lost its access when T3 Connect went off (2026-11-26) and can go. The iPad has the same.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| MacBook Air (2025) | Build Mac for iOS (`ssh macbook`, Xcode 27.2, mise, build keychain); builds and uploads with `fork/scripts/ios-testflight.sh`. Uses the web UI at `https://omarchy.taila38105.ts.net`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| o1 Docker VM       | Docker VM for small apps (`root@192.168.0.188`). Since 2026-11-27 it runs the wake relay as its own Compose stack in `/home/wouter/storefront-wake/` ([wake-relay/](wake-relay/README.md)): the relay and a Tailscale container, the tailnet machine `wake` (`https://wake.taila38105.ts.net`, tailnet only). Hosts: Omarchy (Wake-on-LAN, MAC of `enp8s0`, broadcast `192.168.0.255`) and the MacBook (since 2026-11-28 a magic packet over Wi-Fi to its fixed private Wi-Fi address `0e:3e:eb:4f:b6:f5`, only while on its power adapter; its ID `6ff0f39b-…` is a placeholder until it has an environment; previous config in `/root/relay.json-2026-11-28-before-macbook-wake`). The auth key was one-off and is gone from the VM.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Host configuration

What the Omarchy host needs outside the repository; how to install it is in
[host/README.md](host/README.md).

- **Managed policy** `/etc/t3code/policy.json` (root-owned, mode 644), from
  [host/policy.json](host/policy.json): telemetry off, no update checks or updates, provider update
  checks locked off. **Installed on 2026-11-26 at 17:43**, after the switch to
  `0.1.12-storefront.68` (checked with that runtime's `t3 policy check`). The running server loads
  it at its next restart, the next server round; `t3 policy show` says so until then.
  `fork/scripts/install-runtime.sh` checks it with every new runtime before switching.
- **`"connect": false`** in `limits` since 2026-11-26 (installed after our own push worked on the
  iPhone; applied by a restart through `fork/scripts/restart-when-idle.sh`): at startup the server
  unlinks T3 Connect, starts no tunnel and ends sessions of devices paired through Connect.
- **`~/.t3/service.env`** must hold `T3CODE_TELEMETRY_ENABLED=false` and `T3CODE_LAN=false` (both
  there) and gets `T3CODE_HOSTED_APP_URL=https://omarchy.taila38105.ts.net` (new: thread links for
  MCP clients such as the ERP point at our own web app instead of `app.t3.codes`).

## Details

### B1: Live Activity tap

- Fixed on `storefront` since 2026-11-26 (cherry-picked from `storefront-ios-bugs`), two commits: the link fix (for upstream) and
  the tap order (fork only). Evidence in `~/.local/share/storefront-code/evidence/B1/` (README there).
- Cause (confirmed in the simulator): a Live Activity the app starts itself, after you send a
  message, had a row without a thread and the deep link `"/"`. The widget turns that into a bare
  `t3code://`, which the link filter drops on purpose (`apps/mobile/src/lib/appLinking.ts`:15), so a
  tap brought the app forward where it was until a relay push replaced the row.
- Fix: the composer passes the thread (`apps/mobile/src/features/threads/ThreadComposer.tsx`:589)
  and the row links to `/threads/<env>/<thread>`
  (`apps/mobile/src/features/agent-awareness/remoteRegistration.ts`:498-546). Test in
  `remoteRegistration.test.ts`. Files changed 9 and 41 times upstream in 30 days.
- Fork-only order: a tap opens a thread waiting for approval or input, else a failed or done one,
  else a running one (`apps/mobile/src/widgets/AgentActivity.tsx`:179 and
  `AgentActivityWidget.tsx`:103; 3 and 2 commits in 30 days). The rows keep their order on screen.
  Test in `src/widgets/agentActivityTapTarget.storefront.test.ts` (new file).
- The app starts Live Activities only with T3 Connect signed in; the simulator test bypassed those
  checks in a patch that was not committed.
- Open: a real iPhone with real pushes (F5 is live on the host since 2026-11-26), and the
  home-screen widget tap (unit-tested only).
- **Upstream PR [#48108](https://github.com/pingdotgg/t3code/pull/48108)** opened on 2026-12-03
  (branch `fix/ios-live-activity-tap-opens-thread`, rebased 2026-12-07 onto `upstream/main`
  `f5ceb9c6f2` as `f2d36baf2a` after `#49319` trimmed `remoteRegistration.test.ts`; worktree
  `../storefront-code-pr-b1`; simulator evidence on prerelease `pr-evidence-b1`; `check:changed`
  green). Factory PR [#48220](https://github.com/pingdotgg/t3code/pull/48220) picked it up and
  reproduced the bug, then stopped on manual proof (`factory:stopped-cannot-prove`). The fork-only
  tap order stays in the fork.
- Related upstream: #18997 (Dynamic Island, fixed in #19022), #26544 (open: an approval notification
  does not open its thread).

### B2: text selection closes the panel

- Fixed on `storefront` since 2026-11-26 (cherry-picked from `storefront-ios-bugs`). Evidence in
  `~/.local/share/storefront-code/evidence/B2/`.
- Cause (reproduced in the simulator): iOS 26's full-screen back gesture starts on a rightward drag
  anywhere on the page, also inside the focused composer, so the thread page slides away under
  the finger. The selection handles themselves worked in both directions in the simulator.
- Fix: a pan recognizer on the composer's text view
  (`apps/mobile/modules/t3-composer-editor/ios/T3ComposerEditorView.swift`:76-107, 637; 13 commits
  in 30 days). While the editor has focus, the stack's back gestures wait for it to fail; an
  unfocused composer, the message list and the screen edge still go back (checked). The vendored
  screens tarball is untouched.
- Verified by Wouter on the iPhone (2026-11-27).
- **Upstream (merged 2026-12-03):** opened as [#44030](https://github.com/pingdotgg/t3code/pull/44030)
  on 2026-11-27; Julius Marminge merged it into `upstream/main` via
  [#44048](https://github.com/pingdotgg/t3code/pull/44048) (`bcf08fe20e`), keeping Wouter's commit
  (`63eb6fccea`) and adding an iOS regression test (`c4bd66fea7`). Drop fork commit `6e7f9885fe` at
  the next rebase onto a base containing `bcf08fe20e`.

### B3: bottom menu bar in a thread

- Fixed on `storefront` since 2026-11-26 (cherry-picked from `storefront-ios-bugs`). Evidence in
  `~/.local/share/storefront-code/evidence/B3/`.
- Cause (confirmed in the simulator with logging): when the app opens straight into a thread (a
  Live Activity or notification tap after iOS ended the app, or restoring the last thread), the
  hidden tabs prewarm their headers (`apps/mobile/src/features/layout/workspace/WorkspaceNativeTabs.ios.tsx`:70, 118);
  UIKit then lays out their root screens, and each root's "will appear" set the shared
  "primary visible" flag while the shown tab had a thread on top. The dock then covers the
  composer. Warm links (from Home, another tab, an open menu, the background) did not reproduce.
- Fix: only the shown tab's stack reports root visibility
  (`apps/mobile/src/features/layout/createWorkspaceStackNavigator.ios.tsx`:590; 25 commits in 30
  days). No unit test: the fix is callback wiring in a native view; before/after captures are the
  proof.
- Upstream fixed a sibling bug themselves (#36975), and fixed this exact prewarmed/inactive-slot
  bug on 2026-11-28 in [#45003](https://github.com/pingdotgg/t3code/pull/45003) (`b08cfebf90`,
  already in our current base `f7a9d6998c`): `V5CardStackView` checks
  `NativeWorkspaceTabActivityContext` (`isActive() && !headerOnly`) and clears `primaryVisible` on
  `onDidAppear` for `index > 0`. No upstream PR needed; drop our fork commit `1555a54779` at the
  next rebase.

### Testing the app in the simulator

- `vp run mobile:install` assumes upstream's bundle ID and workspace name; build the development
  client on the Mac with `expo prebuild` and `xcodebuild` for `generic/platform=iOS Simulator`
  (workspace `ios/StorefrontCodeDev.xcworkspace`), install it, and run Metro on the Mac.
- Use a throwaway server (`t3 serve --base-dir ~/.local/share/storefront-code/dev-home --port 3790
  --lan`) and pair through its Tailscale address; this PC's firewall blocks the LAN address.
- A deep link given to the development client at a cold start is handed to the app again on every
  activation. Restart the simulator after such a test, or it skews later tests.
- CocoaPods over SSH fails with "Unicode Normalization not appropriate for ASCII-8BIT" unless
  `LANG=en_US.UTF-8` is set. A dev server on this PC also works: `ssh -R <port>:127.0.0.1:<port>
  macbook` makes it `http://127.0.0.1:<port>` for the simulator (used 2026-11-29).
- The simulator shows no software keyboard (2026-11-29): the headless simulator has a hardware
  keyboard attached, and Xcode 27.2 on the MacBook has no Simulator.app to detach it. Code that
  depends on the keyboard (`KeyboardController.isVisible()`) cannot be checked there; use the iPhone.

### B4: sending jumps to the end

- Reported by Wouter on 2026-11-29. Cause: on iOS, a send with the keyboard open scrolled to the end
  once the keyboard closed, wherever you were (`ThreadDetailScreen.tsx`, from upstream #29545); on
  web and desktop every send that starts or steers a turn called `anchorNewTurn`, which follows the
  end and puts your message near the top. A send without the keyboard on iOS, Android, and a message
  queued behind a running turn already left you in place.
- Fix (patch 47): follow only when you were at the end (the signal that hides the scroll-to-end
  button); scrolled up, you stay and the button shows. Web already applied that rule to turns
  started elsewhere (`observeTimelineRun`).
- Checked on web in the browser (dev server, Replay): scrolled up, the position stayed the same while
  the turn streamed in and "Scroll to end" appeared; at the end, the conversation followed as before.
  Recording in `~/.local/share/storefront-code/evidence/B4/`. iOS: unit test only, because the
  simulator has no software keyboard (see "Testing the app in the simulator"). Open: check on the
  iPhone with the next TestFlight build.
- Upstream closed [#38795](https://github.com/pingdotgg/t3code/issues/38795) ("send it to
  Discussions", a feature) and [#44920](https://github.com/pingdotgg/t3code/issues/44920) (its
  duplicate, 2026-11-28), both asking for a setting. Our rule without a setting is proposed in a
  [comment on Idea #38827](https://github.com/pingdotgg/t3code/discussions/38827#discussioncomment-20017380)
  (2026-11-30).

### B5: "Cite" missing on the iPhone

- Reported by Wouter on 2026-11-30 with a screenshot: no Cite in the selection menu on the iPhone,
  while he saw it on the iPad the evening before. Not the device: the selected text was a status
  the agent showed with `send_to_user` (a "sent message"), and the app gave those rows no Cite.
  Ordinary replies have it on both devices. Web cites sent messages by their turn item id
  (`SentMessageTimelineRow`).
- Fix (patch 48): the same Cite on sent messages, with the turn item as message id so a citation
  made on the phone opens on web and the other way round; a jump to it also unfolds its run.
- Checked: typecheck and unit test. Open: check on the iPhone with the next TestFlight build.
- Upstream: a clean bug fix (mobile lags web), a PR candidate once checked on the iPhone.

### B6: blank thread on reopen during a long quiet run

- Reported by Wouter on 2026-12-01 with an iPhone screenshot (`Working for 1h 39m 23s`, Gemini Nano
  4): reopening the thread left the conversation completely blank except for "Load earlier activity"
  and the live working row; even the last message visible before disappeared.
- Cause: when a reconnect misses more than 128 events (`THREAD_RESUME_MAX_REPLAY_EVENTS` in
  `apps/server/src/orchestration-v2/ThreadStream.ts`) or 1 MB, the server falls back to a fresh
  bounded snapshot, replacing the client's timeline. Completed runs fold large work logs via
  `deferWorkHistoryRows`, but a live run folds nothing (`ProjectionStore.ts`); once it passes 500
  items without reaching a `user_message`, `selectOlderTimelinePage` (`threadHistoryPaging.ts`)
  caps the snapshot to 75 items (`maxItems`), all of which are collapsed work/reasoning rows.
- Secondary layout issue on the same screen: `ThreadUsageIndicator` (top-right, `navigationHeaderHeight + 8`)
  overlaps the centered "Load earlier activity" button in `ThreadFeed.tsx`.
- Plan: wait for the `v0.1.14` rebase round (upstream `main` does not fix this yet), then keep at
  least the current turn's user/last conversation message in bounded snapshots (or fold older
  completed work inside a running turn) and give "Load earlier activity" clearance from the usage
  pill.

### F1: telemetry

What upstream sends by default (verified in code):

- Server: PostHog product analytics to `ingest.t3.codes`; the key is in the code
  (`apps/server/src/telemetry/AnalyticsService.ts`:69-76), so source builds send it too. Off with
  `T3CODE_TELEMETRY_ENABLED=false`, `DO_NOT_TRACK=1` (v0.1.12+) or a managed policy.
- Server: hourly model manifest from GitHub and provider update checks (off with
  `enableProviderUpdateChecks: false`); daily LiteLLM price table from GitHub when usage is computed
  (`apps/server/src/usage/UsageService.ts`:72-75, no switch).
- Desktop: auto-update checks against upstream's GitHub releases (off with
  `T3CODE_DISABLE_AUTO_UPDATE` or policy).
- Mobile: EAS Update check at `u.expo.dev` on every launch, also in source builds (off with
  `T3CODE_MOBILE_UPDATES_ENABLED=0`, `apps/mobile/app.config.ts`:250-255). Crash reports and
  connection traces are only active in official builds (they need a relay URL and build-time tokens).
- Web: link favicons came from Google's favicon service (`www.google.com/s2/favicons`); patch 7
  shows a local globe instead. Tool-activity icons still load `<site>/favicon.ico` from sites the
  agent visited (`packages/shared/src/favicon.ts`:3-11).
- Runtime: the Cursor provider's SDK (`node_modules/@cursor/sdk`) bundles PostHog and Statsig. It
  loads only when the Cursor provider runs; `limits.providers.allowedDrivers` in the policy would
  rule it out.

Plan for the fork: analytics default off (or no ingest URL) in `AnalyticsService.ts`, mobile updates
off in `app.config.ts`, build without `.env` (no Connect, Clerk, relay, Axiom), and a guard test
modelled on pseudoseed/t3code_dev's `scripts/no-upstream-telemetry.test.ts` (MIT).
`AnalyticsService.ts` changed 11 times in 30 days, but lines 70-80 only 4 times since August.

### F2: voice

Built on branch `storefront-f2-voice` (2026-11-26). The environment does the work; the API key never
leaves the host.

- **Design.** With `STOREFRONT_DEEPGRAM_KEY_FILE` in the server's environment, the host's speech
  service is replaced by a Deepgram backend (`apps/server/src/storefront/deepgram/DeepgramSpeech.ts`,
  mounted with one line in `apps/server/src/server.ts`). Clients see it as the environment's only
  active model, "Deepgram Nova-3", which streams. Nothing in the wire contracts changed. Without the
  variable, the host behaves exactly as upstream.
  - Live words: Deepgram runs behind upstream's existing speech WebSocket (`/ws/voice`), which until
    now only served local streaming models. Interim results show as tentative text, finals as
    committed text, as for local models.
  - Uploads (`/api/voice/transcribe`) go to Deepgram's pre-recorded API, with the same options.
  - Step 2 is upstream's own cleanup (`/api/voice/postProcess`, the environment's cleanup model).
  - Web and desktop: no code change. Live preview comes from upstream's streaming path; cleanup needs
    **Settings → Voice → Transcript cleanup** turned on once (upstream's consent model).
  - iPhone and iPad: a new recorder on expo-audio's `AudioStream` (16 kHz mono 16-bit, no new native
    code) streams to `/ws/voice` while you speak; the words show in the dictation row of every
    composer; the final text gets cleaned up automatically when the environment uses Deepgram, then
    lands in the draft. The recorder also writes a WAV file, so a dropped stream falls back to
    uploading the whole recording. Android and cloud destinations keep upstream's upload path.
- **Deepgram settings** (defaults, overridable in `service.env`):
  - `model=nova-3` (`STOREFRONT_DEEPGRAM_MODEL`): the only Deepgram model with both Flemish and keyterm
    prompting. Flux has no `nl-BE` and no smart formatting; Nova-2 has no keyterms.
  - `language=multi&language_hint=nl-BE&language_hint=en` (`STOREFRONT_DEEPGRAM_LANGUAGE=nl-BE,en`; a
    single code such as `nl-BE` means monolingual). Monolingual `nl-BE` drops English speech; in our
    test it turned "the build is still failing on the CI pipeline" into "de beelden". Multi kept the
    English and spelled loanwords better (`rollback`, `pull request`, `stagingserver`), at about
    $0.001/min more.
  - `smart_format=true` (punctuation, numerals), `interim_results=true`, `endpointing=100` (Deepgram's
    value for code-switching; 300 for one language). Left out: `filler_words` and `dictation`
    (English only), `numerals` and `punctuate` (in smart_format), `no_delay`, `utterance_end_ms` (you
    stop recording yourself).
  - `keyterm`: dictionary hints first, then personal and project words (web sends them), then the
    environment's project dictionary (so the phone gets those too); at most 50 terms.
  - Always `mip_opt_out=true` (no model training on our audio; no price impact since 2026-03-05) and
    `redact_usage=true` (keyterms stay out of Deepgram's usage logs).
  - EU endpoint `api.eu.deepgram.com` (`STOREFRONT_DEEPGRAM_URL`): audio stays in the EU; same key and
    price.
- **Test with the real key** (2026-11-26, Piper TTS: Flemish voice `nl_BE-nathalie`, English voice
  `en_US-lessac` for the mixed clip, streamed at real time through `runSpeechSocket` and upstream's
  `openSpeechStream` client):
  - Mixed clip, live: interim text about every second; final 100 ms after stop: "Ik heb de bug in de
    checkout gefixt, maar de beeld is stil failing on the CI pipeline. Kan jij dat even bekijken en
    daarna de branch mergen?"
  - Flemish with jargon, final: "Kan je de pull request van gisteren nog eens reviewen? En, de unit
    tests falen op de staging server, nee ik bedoel op de productieserver. Schek ook even de Docker
    Compose Config en de README."
  - After upstream's cleanup prompt (Claude Haiku via the CLI, about 6 s): "… maar de build is still
    failing on the CI pipeline …", "Zet de feature vlag af … want de API geeft een time-out. Daarna
    moeten we de cache van Redis leegmaken …", and the spoken correction resolved ("… falen op de
    productieserver").
  - TTS reads English words with Dutch sounds, so real speech should do better on the jargon.
- **New outbound destination**, on purpose: `api.eu.deepgram.com` (HTTPS and WSS), only when the key
  file is set. It receives the audio of a dictation and the dictionary words. The telemetry guard
  watches telemetry vendors and SDKs, not hosts, so it passes unchanged; the baseline was not touched.
- **Host setup:** add to `~/.t3/service.env`:
  `STOREFRONT_DEEPGRAM_KEY_FILE=/home/wouter/.t3/storefront/deepgram-api-key` (the file stays mode
  600). Pick a fast **Cleanup model** in Settings → Voice (a text generator such as Claude Haiku over
  the API): with a coding agent each cleanup starts a session and takes several seconds.
- **Open:**
  - Device test of the app part (needs a TestFlight build).
  - The live recorder follows the iOS audio route (AirPods when connected). Of the microphone list in
    Settings it only honours the iPhone's own microphone in first place, which turns Bluetooth off.
  - The phone sends no personal dictionary and no thread-project dictionary (upstream mobile has
    neither); only the environment-wide project dictionary reaches Deepgram.
  - The phone has no "skip cleanup" button and uses the default cleanup instructions; cleanup longer
    than 20 s inserts the raw transcript.
  - While Deepgram is on, local models stay listed but none of them transcribes.
- **Fast cleanup** (patch 22, 2026-11-27): upstream's cleanup runs a coding agent; on our host that
  was a Claude Code session on Haiku 5.5 (4.4 s for one sentence). With `STOREFRONT_CLEANUP_MODEL`,
  `HubCleanup.ts` replaces the environment's cleanup: one Messages API call to `ANTHROPIC_BASE_URL`
  with `ANTHROPIC_AUTH_TOKEN` (no new secret), thinking off (`between_tools` for Sonnet 5.5,
  `disabled` for Haiku; Opus 5.5 cannot), effort `low`, upstream's prompt plus a Flemish hint
  (`FLEMISH_HINT`: Dutch self-corrections, fillers, misheard IT terms). Custom instructions and
  the correction cue still apply; failures reach the user with the reason. Measured through the
  hub: Sonnet 5.5 0.7-0.9 s and correct; Haiku without thinking 0.8-1.8 s and it kept spoken
  corrections unless hinted; Haiku with thinking 2.8-4 s. The "Cleanup model" setting no longer
  applies while the variable is set.
- **Is cleanup still needed?** (2026-11-28) Wouter finds step 1 already good and asked whether
  step 2 adds anything. No log kept raw and cleaned text (our code logs no content, the hub's
  `request-log` is off, server traces hold only durations), so patch 41 records them for a week.
  Real cleanups took 1.1-4.0 s (median 2.0 s, 9 runs on 2026-11-28 morning), longer than the
  0.7-0.9 s measured on 2026-11-27. Deepgram's `smart_format` sets punctuation, capitals and
  numerals; it does not resolve spoken self-corrections or words heard as other real words.
- **Vocabulary:** the environment's dictionary (`speechProjectCustomWords`) was empty and the
  phone sends no words, so Deepgram got no keyterms from the phone. Since 2026-11-28 the host file
  `~/.t3/storefront/deepgram-keyterms.txt` (patch 42) holds 42 terms: git words (rebase,
  cherry-pick, worktree, …), operations words and our product names. Short words that sound like
  Dutch ones (tag/dag, diff/dief) are left out on purpose: a keyterm can also pull a Dutch word
  the wrong way. Web's own words come first within the 50-term limit.
- **Slow start of a dictation** (patch 63, 2026-12-28): Wouter waited seconds between the tap and
  "recording". Measured from the host's traces over 17 dictations with TestFlight `202612261847`: the
  audio began 2.5 s after the app's status request (median; 1.2 to 4.3 s), while the speech socket
  was usually open within 0.1 to 1.3 s, so the wait was in opening the microphone. Cause, from the
  code: the app opened a mixing session with Bluetooth, then `AudioStream.start` replaced it with
  `.record` without mixing and activated it again; upstream measured about 800 ms for one such
  activation (`#55774`). The split per step was not measured on the phone. Now the session is opened once. The capture
  also restarts when a headset connects or leaves.
  - Wouter, 2026-12-28: rather the AirPods' microphone. Before, the replaced session always recorded
    with the iPhone's; the first build of this patch (`202612281515`) still did. Now AirPods record,
    with `bluetoothHighQualityRecording` (iOS 26) where they support it, else as a headset (HFP).
  - Wouter, 2026-12-28: music may play on in headphones, not from a speaker. `playsOthersAloud`
    interrupts other audio then; it resumes afterwards. iOS does not tell a Bluetooth speaker from
    headphones, so a Bluetooth device with a microphone counts as headphones: a speaker or car with
    one keeps playing. The interruption costs the slower activation, only while music plays aloud.
  - Not yet tried with a real microphone (the simulator on the MacBook gets none). Open: dictate with
    the new build, with and without AirPods, and measure again. Script and
    baseline: `~/.local/share/storefront-code/evidence/F2-start/` (run `voice_spans.py`, then
    `voice_calc.py`, on the same day: the traces rotate within hours).
- **iOS dictation to compare** (patch 49, 2026-11-30; **dropped 2026-12-01**): tried `DictationTranscriber`
  (`nl-BE`, iOS 26+) in TestFlight `202611300822` beside Deepgram; it was not a success, so the
  native module and mobile code were removed again (Deepgram suffices). Keep dropping both the
  original commit (`4acf806960`) and its revert at the next rebase.
- **Upstream:** stays in the fork (Theo's stance on speech providers, see Upstream contributions).
  Related Ideas: #32516 (own endpoint), #36900 (Deepgram).

### F3: subagent model and effort

- Clients already show "provider · model · effort" from the subagent's `modelSelection`: mobile in
  `apps/mobile/src/features/threads/SubagentRow.tsx`, web in `SubagentTooltipContent.tsx`. No
  client change is needed. T3-delegated subagents have both values from the start.
- What Claude Code exposes (CLI 2.1.329, measured with stream-json runs on 2026-11-26):
  - The Agent tool input has `model` and `effort`, but only when the call sets them.
  - `task_started` and `background_tasks_changed` carry neither value. A background launch result
    carries `resolvedModel`, and streamed subagent frames carry `message.model`. A foreground
    subagent that only replies with text streams no frames at all.
  - The effort is recorded only in the subagent's transcript
    (`<claude config>/projects/<project>/<session>/subagents/agent-<task>.jsonl`). It is the
    `effort` on each assistant line from the first reply on (0.5 to 3 s after start in our runs),
    and also `params.output_config.effort` on an `api-request` line about 0.7 s after start.
  - Where it comes from: the parent's effort when the model is the same (parent `low` gave `low`),
    the agent's frontmatter `effort` (`medium`), or the model's own default when the model
    differs (Haiku gave `medium`). The adapter cannot know this at start without the transcript.
- Model: visible from the start. It is the model the call names, the parent's model for `inherit`,
  or else the parent's model until the first streamed frame or the settle corrects it. Built-in
  agents inherit the model, so this is right unless a custom agent or a default subagent model
  picks another one.
- Fix (`fork(server):` commit): from `task_started` on, the adapter reads the subagent's transcript
  every second until the first reply, then sets the effort while the subagent still runs. Before
  this, the effort was read only at the settle (upstream #35333). Edits in
  `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`: one new block, one line in the
  effort derivation, one call in the `task_started` handling. The split-out
  `findSubagentTranscriptDir` is copied verbatim from upstream `main` (#43023), so the next rebase
  merges cleanly there. The test is in `ClaudeAdapterV2.test.ts` ("reports a running subagent's
  effort once its transcript records the first reply"): it fails on the base and passes with
  the fix.
- Not used: the earlier `api-request` line. It would show the effort about 2 s sooner, but it is
  an internal request log, and the shared transcript parser drops it. Worth a follow-up if the
  wait for the first reply turns out to matter.
- **Upstream (merged 2026-12-06):** opened as [#48099](https://github.com/pingdotgg/t3code/pull/48099)
  on 2026-12-03 (`fix/claude-running-subagent-effort`, commit `01f0b49b5a`); Julius Marminge merged
  it into `upstream/main` via [#50194](https://github.com/pingdotgg/t3code/pull/50194) (`b320438d9f`,
  adapted from factory PR `#48175` by `@woutersamaey`) and closed `#48099` as superseded. Worktree
  `../storefront-code-pr-f3` and branch `fix/claude-running-subagent-effort` removed (2026-12-07).
  Drop fork patch 18 at the next rebase onto a base containing `b320438d9f`.

### F4: usage indicator

- Done on 2026-11-26 (branch `storefront-usage-display`, commit `fork(mobile): usage indicator in
  threads`): `apps/mobile/src/features/threads/ThreadUsageIndicator.tsx`, mounted once in
  `ThreadDetailScreen.tsx` next to `ThreadBrowserFloat` (an import and one element; the file is hot,
  55 commits in 30 days).
- A glass pill at the top right below the header shows the thread's tightest limit: window label,
  "% left" or "% used" (N2) and a mini bar, amber at 20% left and red at 10%. Tap opens the existing
  `/usage-limits` panel above the composer. Hidden in drafts and when the account reports no limits.
- Accurate for the thread: the same resolution as web's thread details card, the instance's own
  limits or, for an instance behind a CLIProxyAPI hub, the pool of accounts the hub routes the
  model to. Model-only windows of other models (a "Weekly · Fable" limit for an Opus thread) are
  left out. That logic moved from `apps/web/src/components/chat/ThreadDetailsUsage.logic.ts` to
  `packages/shared/src/usageLimitsDisplay.ts` (`resolveThreadLimits`); web re-exports it under its
  old name, so an upstream change to the web logic must be carried over to the shared copy.
- Off switch: Settings → Appearance → Usage limits → Show in threads (`threadUsageIndicatorEnabled`
  in mobile preferences, unset means on).
- Display only: it shows what the app last received; nothing is fetched for it.
- Missing on the iPhone (2026-11-27): `instanceHubs` (`packages/shared/src/usageLimits.ts`) pairs an
  instance with a hub only when the source's `origin` equals the instance's `auth.endpoint`. Ours
  differ (`https://cpa.storefront.be` against t3hub's `http://192.168.0.188:8318`), so no hub was
  found and the instance's own limits (none) hid the pill. Patch 23 sets the source's `origin` from
  `STOREFRONT_HUB_ORIGIN` on the server; clients and the reset fallback then pair them.
- Not seen on a device yet (no Mac or simulator in that session); unit test with mocked React Native.
  It covers the end of message lines at the top right; the floating browser preview sits above it.

### F5: no T3 Connect, own push

- The app works without Connect: pairing over Tailscale (`t3 pair --tailscale`) or LAN. Without
  Connect, push notifications, Live Activities and the Agent Activity widget stop
  (`remoteRegistration.ts`:503, 575).
- Today's push path: host → T3 relay (Cloudflare Worker, Clerk, Postgres) → APNs, with T3's push key
  and bundle ID (`infra/relay/src/agentActivity/ApnsClient.ts`:286-299).
- Chosen design: the host sends APNs pushes itself with our own key; the phone registers its tokens
  over the direct connection. Mostly new files on the server (about 1,500 lines, porting the relay's
  MIT code, using `node:http2`) and about 300 lines in the app behind the existing relay-client
  interface (`packages/client-runtime/src/relay/managedRelay.ts`:420-432).
- APNs key (2026-11-26): "Storefront Code Push", Key ID `R2MGM4T6A5`, Sandbox & Production, team
  scoped. On the Omarchy host in `~/.t3/storefront/AuthKey_R2MGM4T6A5.p8` (mode 600, outside the
  repo); a backup copy is in Wouter's password manager.
- Payloads: the same fields as upstream (decision 2026-11-26), so alerts and Live Activities look as before.
- **Built on 2026-11-26** (design: [design/F5-host-push.md](design/F5-host-push.md)):
  - Server (`apps/server/src/storefront/push/`): `HostPushConfig` (the four `STOREFRONT_APNS_*`
    variables; off without them), `http2HttpClient` (Effect HttpClient on `node:http2`),
    `DeviceStore` (`<stateDir>/storefront/push-devices.json`, mode 600, no migration),
    `deliveryPort` (upstream's `ApnsDeliveries.ts` rules, copied), `HostAgentActivity` (publish,
    replay, idle end, 5-minute sweep, 14-day expiry, session pruning), `HostPush` (one layer for
    the sink and the endpoints), `http` (the `storefrontPush` endpoints). Upstream's aggregate,
    alerts, payloads, `ApnsClient`, provider tokens and JWT are imported as they are
    (`upstreamRelay.ts`); the server bundle resolves `@noble` from `infra/relay/node_modules`.
  - Seam: with the sink set, `AgentAwarenessRelay` passes its link gates without reading T3
    Connect's secrets and never calls the relay (guard test `AgentAwarenessRelaySink.test.ts`);
    the descriptor's `agentActivityPublishing` is true when APNs is configured.
  - App (`apps/mobile/src/storefront/push/`): the relay client's four agent-awareness calls go
    to every paired host that publishes agent activity; the first host feeds the Live Activity;
    a stand-in relay key (hosts, sessions, day) re-registers when a host or session changes and
    daily; notification settings screen with each host's state and a test push.
  - APNs check without a phone (`node fork/scripts/apns-check.mjs`, made-up token): sandbox and
    production both answered 400 `BadDeviceToken`, so Apple accepts the key, team and JWT.
  - To switch it on, add to `~/.t3/service.env` and restart in the next round:
    `STOREFRONT_APNS_KEY_FILE=/home/wouter/.t3/storefront/AuthKey_R2MGM4T6A5.p8`,
    `STOREFRONT_APNS_KEY_ID=R2MGM4T6A5`, `STOREFRONT_APNS_TEAM_ID=2Z43A4WSC3`,
    `STOREFRONT_APNS_TOPICS=be.storefront.code,be.storefront.code.dev`.
  - Server live on the Omarchy host since 2026-11-26 16:59 (`0.1.12-storefront.68`, the
    `STOREFRONT_APNS_*` lines in `service.env`; the log says "Storefront host push enabled").
  - TestFlight build 202611261527 did not show the Notifications row: without T3 Connect, Settings
    shows upstream's local list, which has only Environments. Fixed on 2026-11-26: the local list
    shows Notifications too, and the app asks for notification permission itself once the first
    paired host can push (upstream asks after a Connect sign-in), then registers with the hosts.
  - Checked on the iPhone on 2026-11-26 with build 202611261654: alerts and Live Activities work.
  - T3 Connect's tunnel still ran after the switch: the host started `cloudflared` to T3's managed
    endpoint (`t3coderelay-managedendpoint-prod-…`, `logs/relay-client.ndjson`) from the link stored
    in `secrets/cloud-*`, and `t3 connect unlink` does not exist in our build. Turned off on
    2026-11-26 with `"connect": false` in the managed policy and a restart; at startup the server
    unlinks itself and starts no tunnel (`CloudLink.ts`:1690). The secrets were backed up first.
  - Android gets nothing (no FCM). Two push hosts: alerts from both, the card only from the first.

### F6: own Apple account

- To change in `apps/mobile/app.config.ts`: bundle IDs (app, `.widgets`, `.sharing`), App Group,
  URL schemes (also `src/App.tsx`:144-146), `appleTeamId`, associated domains (remove), keychain
  groups, Clerk Sign in with Apple (off), Expo `slug`, update URL, `eas.projectId` and `owner`, the
  `app.t3.codes` link filters. In `eas.json`: `ascAppId`.
- Apple side: App IDs for the app and both extensions with Push Notifications and App Groups, one
  App Group, an APNs key (.p8).
- Build without EAS: `expo prebuild -p ios` with `T3CODE_MOBILE_UPDATES_ENABLED=0`, then Xcode
  Archive and upload. Internal TestFlight needs no Beta App Review; builds expire after 90 days.
- Done in `apps/mobile/storefront-identity.ts` (verified by evaluating `app.config.ts` for the
  production and development variants: no `t3tools`, "T3 Code" or `t3.codes` left in the config):
  - name "Storefront Code" (Dev/Preview variants get the suffix), icon from the Storefront mark;
  - bundle IDs `be.storefront.code`, `.dev`, `.preview`, each with `.widgets` and `.sharing`;
    App Group `group.<bundle ID>`; keychain group follows the bundle ID;
  - no associated domains, no Sign in with Apple, no Expo `owner`, project ID or updates, no
    default trace URL, no `app.t3.codes` Android intent filter.
- Names and look in the app (2026-11-26, after Wouter saw "T3 Code BETA" and the "T3" mark on
  the lock screen in build 202611261654):
  - The home screen says "Code" (`CFBundleDisplayName`, Wouter's choice); texts say
    "Storefront Code".
  - App icon B (Wouter's choice of three): a purple-to-cyan gradient with a white glass S, as an
    iOS 26 Icon Composer project (`fork/assets/storefront-code.icon`), so iOS draws the dark, tinted
    and clear looks. Splash: the gradient S. All generated by `fork/scripts/brand-assets.py` from
    `fork/assets/storefront-mark.svg`, also the widget and Live Activity mark
    (`apps/mobile/assets/widget/T3Mark.svg`, upstream's asset name).
  - The title reads "S Code" (`T3Wordmark.tsx` draws the S mark, as on web); no "Beta" badge
    (`CompactBrandTitle.tsx`, `BrandMark.tsx`); the loading screen shows our icon (`brandAssets.ts`).
  - Strings: a Babel plugin (`apps/mobile/storefront-names.babel.cjs`, one line in
    `babel.config.js`) turns "T3 Code" into "Storefront Code" in every string of the workspace's
    own code while Metro bundles, so new upstream strings are covered too. It keeps "T3 Connect",
    "T3 Account" and "the T3 team": those name T3's services, on screens this build hides. Two
    native strings (photo permission) are edited in Swift. Other locales fall back to English for
    the renamed strings. `fork/scripts/ios-testflight.sh` empties Metro's cache first and prints the
    home-screen name and the count of "T3 Code" left in the bundle: 51 in build 202611261732, all
    from the catalogs of the other languages (English uses the renamed source strings; `en.json` is
    not loaded).
  - Not renamed: the `t3code://` link scheme, internal names (`T3Mark`, `font-t3-*`) and the web
    app's strings (those need a server round).
- Apple side (2026-11-26):
  - Team ID `2Z43A4WSC3` set in `storefront-identity.ts`.
  - App Store Connect API key (Admin) for builds and `fork/scripts/asc.mjs`. Key ID and issuer ID
    live outside the repo (on the Omarchy PC in `~/.local/share/storefront-code/asc.env`), the key
    in `~/.appstoreconnect/private_keys/` (mode 600). Never commit either.
  - Registered with `node fork/scripts/asc.mjs register`: `be.storefront.code` and
    `be.storefront.code.dev`, each with `.widgets` and `.sharing`; Push Notifications on both apps,
    App Groups on all six. The App Group containers themselves are created by Xcode's automatic
    signing at the first build (the API has no endpoint for them).
  - App record "Storefront Code" (`be.storefront.code`, App Store Connect ID 6839547728), created by
    hand on 2026-11-26 (the API cannot create apps).
  - Internal TestFlight group "Storefront" with access to all builds, every team user in it
    (`node fork/scripts/asc.mjs testers`).
- Build Mac: MacBook Air (macOS 27.0.1), reachable over Tailscale as `macbook` (key
  `id_system_storefront`). Toolchain: Homebrew, mise (node 26.13.1, pnpm 12.14.0), CocoaPods
  1.17.0, the API key in `~/.appstoreconnect/private_keys/`, the fork in
  `~/Business/Workspace/storefront-code`. Xcode from the App Store is 27.2 (upstream builds with
  27.1). Keep the lid open: a sleeping Mac drops SSH and stops builds.
- Build: `fork/scripts/ios-testflight.sh` on the Mac (telemetry guard, prebuild, archive, upload).
- Signing: automatic, through the API key. The login keychain is locked over SSH, so signing uses
  our own keychain `~/Library/Keychains/storefront-build.keychain-db` on the Mac
  (`fork/scripts/ios-build-keychain.sh`): random password in `~/.config/storefront-code/` (mode
  600), Apple Development and Apple Distribution identities created through the API from keys
  generated on the Mac. No user password is needed for builds.
- Development signing during archive needs at least one registered device: the iPhone 16 Pro Max
  and the iPad Pro 12.9" (5th generation) are registered (`node fork/scripts/asc.mjs device …`).
- **First TestFlight upload: build `202611261129` on 2026-11-26** (base v0.1.12 + fork patches,
  commit `3aa379cbe`). Follow processing with `node fork/scripts/asc.mjs builds`. The export warns
  about missing dSYMs for prebuilt frameworks; harmless (we have no crash reporting).
- The build Mac is reached over the LAN (`192.168.0.153`, reserved in UniFi since 2026-11-28 for its fixed private Wi-Fi address `0e:3e:eb:4f:b6:f5`) when Tailscale is slow to connect or the Mac sleeps: `ssh -o HostName=192.168.0.153 macbook`.
- **Storefront Code paired with the Omarchy host on 2026-11-26** over Tailscale Serve:
  `https://omarchy.taila38105.ts.net` proxies to `127.0.0.1:3773` (tailnet only). The host keeps
  "Local network" off (`T3CODE_LAN=false`), so the LAN never sees plain HTTP. Pair a device with
  `~/.t3/runtime/versions/0.1.10/t3 pair --tailscale --label "<device>"` (use the runtime's own
  `t3`: the AUR `t3` on PATH is 0.1.11 and refuses to touch the 0.1.10 server's database), and scan
  the code from inside Storefront Code, not the Camera app (both apps register `t3code://`).
- App Groups cannot be created or assigned through the API: `group.be.storefront.code` and
  `group.be.storefront.code.dev` are created and assigned by hand in the developer portal.
- Still open:
  - URL scheme stays `t3code` (and `t3code-dev`, `t3code-preview`): changing it means editing
    `src/App.tsx`:143-145, both widget files and `package.json` scripts. Widget and Live Activity
    taps go to the app that owns them, but a `t3code://` link opened elsewhere may open the
    official app while both are installed.
  - The widget mark (`apps/mobile/assets/widget/T3Mark.svg`) and texts inside the app still say
    T3; fine for our own TestFlight, to replace before any wider distribution.
  - `eas.json` still names T3's App Store app (`ascAppId`); unused, because we do not build or
    submit with EAS.
- Requirements from upstream: Xcode 27.1 on macOS Tahoe 26.6 (`eas.json` build image), Node
  26.14.0, pnpm 12.26.0.

### N1: one combined usage meter

- _2026-11-29:_ replaced by the Expiring First design (patch 46, Wouter: "integraal vervangen").
  The text below describes the first meter; its even-pace mark and refill hatching are gone. A
  hatched block now means an account is used up. Wouter chose the countdown ("2d 4h") on this
  timeline, unlike the clock times elsewhere, and a meter that always reads as used. The
  status page's sheen over the account for new sessions is left out (no endless animations); it
  is raised with a shadow instead.

- Done on 2026-11-26 (branch `storefront-usage-display`, commit `fork: pooled usage limits draw one
  combined meter`). Usage → Limits draws one meter per pooled window on web and mobile
  (`UsageLimitsPooled.tsx` in both apps). Each account fills its share of the pool's capacity times
  what it has left, so the fill ends at the pool's headline number. The shares are the plan weights
  the pool's number already used (Codex Plus and Pro, Claude session Pro, Max and Ultra; equal when
  any plan is unknown), now exposed as `LimitPoolWindow.shares` (3 lines in
  `packages/shared/src/usageLimits.ts`).
- Each account keeps its column number in its part of the meter and in its legend row, which now
  shows at every width and opens the account (web popover, mobile account screen). The coming
  resets are hatched after the fill; the even-pace mark is the share-weighted time left.
- Geometry in `poolMeter` (`packages/shared/src/usageLimitsDisplay.ts`), shared by both apps.
- Not covered: the home-screen widget (`apps/mobile/src/widgets`) still draws one segment per account.
- Checked on web through Vitest browser screenshots; mobile not seen on a device.

### N2: % used / % remaining

- _2026-11-29:_ the Usage page's pooled meter always reads as used (patch 46), so the "% left /
  % used" switch beside it (patch 24) is removed again; Settings → Appearance keeps the setting
  for the thread pill, the limits panel and the HTTP quota lines.

- Done on 2026-11-26 (branch `storefront-usage-display`, commit `fork: usage limits read as % left
  or % used`). One setting, "% left" (default, unchanged) or "% used", as Ideas #32499 and #30076
  propose: it flips the numbers, words, bar fill, even-pace mark and screen-reader labels on
  Usage → Limits (meter, legend, account details, HTTP quota sources), the composer's
  `/usage-limits` panel, web's thread details card and the mobile thread indicator (F4). Warning
  colors keep following what is left. Read as used, the pooled meter draws no refill hatching.
- _2026-12-19:_ upstream `#49835` landed `usageLimitsShowUsed` (boolean, default `false` = remaining)
  in Settings → Appearance on web and mobile. Our custom `usageLimitDisplay` setting,
  `UsageLimitDisplayRow.tsx`, and `UsageLimitsAppearanceSection.tsx` were dropped on the `v0.1.17`
  rebase; `ThreadUsageIndicators.tsx` (web) and `useUsageLimitDisplay.ts` (mobile) now read upstream's
  `usageLimitsShowUsed` directly. Mobile's "Show in threads" switch (`threadUsageIndicatorEnabled`)
  lives right below "Show usage consumed" in `SettingsAppearanceRouteScreen.tsx`.
- Copy and `shownPercent` live in `packages/shared/src/usageLimitsDisplay.ts`; the "% left" strings
  keep their existing catalog keys.
- Translations: the new strings are not in the catalogs (`vp run i18n:check` lists them) and render
  in English. Run `vp run i18n:generate` in `apps/web` and `apps/mobile` before upstreaming; it was
  left out so parallel fork branches do not conflict in 20 catalog files.
- Not covered: the home-screen widgets; web's Appearance "Restore defaults" does not reset it (the
  row has its own reset).

### N3: remote API

- `/mcp` (OAuth) already covers all six: `t3_thread_launch`, `t3_thread_read`/`list`/`search`,
  `t3_thread_wait` and MCP events, `t3_thread_send`, `t3_thread_organize` (settle/unsettle).
- Gaps: OAuth needs HTTPS (Tailscale Serve); sign-ins last 30 days without refresh; webhooks to
  Tailscale addresses need `T3CODE_MCP_WEBHOOK_ALLOWED_HOSTS`; the events buffer is in memory;
  thread links in MCP replies point at `app.t3.codes` until `T3CODE_HOSTED_APP_URL` is set (see
  [Host configuration](#host-configuration)).

## Upstream contributions

| Item                                     | Kind                                                                                                                                                         | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Own transcription endpoint (F2)          | Existing Idea [#32516](https://github.com/pingdotgg/t3code/discussions/32516) (16 upvotes, many +1s, no maintainer reply)                                    | Upvote and add our case (draft for Wouter)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Deepgram as provider (F2)                | Existing Idea [#36900](https://github.com/pingdotgg/t3code/discussions/36900)                                                                                | Covered by #32516 for us                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Usage indicator in a thread (F4)         | Existing Ideas [#40926](https://github.com/pingdotgg/t3code/discussions/40926), [#41449](https://github.com/pingdotgg/t3code/discussions/41449)              | Upvote #40926 and add the mobile case (draft for Wouter)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| % used / % remaining (N2)                | Existing Ideas [#32499](https://github.com/pingdotgg/t3code/discussions/32499) (15 upvotes), [#30076](https://github.com/pingdotgg/t3code/discussions/30076) | Upvote #32499                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| B2 (composer drag)                       | PR [#44030](https://github.com/pingdotgg/t3code/pull/44030) → merged via [#44048](https://github.com/pingdotgg/t3code/pull/44048)                            | Merged into `upstream/main` on 2026-12-03 (`bcf08fe20e`): Julius Marminge picked up our commit (`63eb6fccea`) in #44048, added an iOS regression test (`c4bd66fea7`) and closed #44030 as superseded. Drop fork commit `6e7f9885fe` at the next rebase. Prerelease `pr-evidence-b2` kept so evidence links on #44030 stay live; branch `fix/composer-drag-selects-text` and worktree `t3-495020eb-0ec93e2f9b020eba` removed (2026-12-03).                                                                                                                              |
| F3 (running subagent effort)             | PR [#48099](https://github.com/pingdotgg/t3code/pull/48099) → merged via [#50194](https://github.com/pingdotgg/t3code/pull/50194)                            | Merged into `upstream/main` on 2026-12-06 (`b320438d9f`, adapted from factory PR `#48175` by `@woutersamaey`); `#48099` closed as superseded. Drop fork patch 18 at the next rebase; worktree `../storefront-code-pr-f3` and branch `fix/claude-running-subagent-effort` removed (2026-12-07).                                                                                                                                                                                                                                                                         |
| B1 (Live Activity link fix)              | PR [#48108](https://github.com/pingdotgg/t3code/pull/48108)                                                                                                  | Opened 2026-12-03, rebased 2026-12-26 onto `upstream/main` `73e9abd2e8` (`c959c71436`, mergeable again; upstream `#65874` does not cover it, its local row still links to `/`), branch `fix/ios-live-activity-tap-opens-thread`, worktree `../storefront-code-pr-b1`; evidence on prerelease `pr-evidence-b1`), updated for all 6 `apps/mobile` call sites and `apps/mobile-nitro`; `check:changed` (format, lint, knip, i18n, 19 tests, React Compiler) passes. Macroscope approved; factory PR `#48220` stopped on manual proof. The B1 tap order stays in the fork. |
| iOS background grace cap (p. 50), closed | PR [#49504](https://github.com/pingdotgg/t3code/pull/49504)                                                                                                  | Opened 2026-12-05 (branch `fix/ios-background-grace-cap`, commit `8496341970`); 36/36 checks pass, mergeable, Macroscope verdict "Needs Human Approval". Updated 2026-12-07 with real iPhone battery verification from TestFlight `202612051718`: 6m Background vs 1h 22m On Screen (~5x reduction from 32m vs 1h 18m). Closed 2026-12-24 as not planned: the long background window is deliberate (`#26540`); a measurement of actual battery drain could reopen it. Stays in the fork.                                                                               |
| Claude Fable weekly cap (p. 55), closed  | PR [#52567](https://github.com/pingdotgg/t3code/pull/52567)                                                                                                  | Closed 2026-12-24: it replaces Claude's own number with one from a hard-coded 50% share. Stays in the fork; revisit if Anthropic changes the share.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| B3 (dock over composer)                  | Fixed upstream by [#45003](https://github.com/pingdotgg/t3code/pull/45003)                                                                                   | Upstream merged `#45003` (`b08cfebf90`) on 2026-11-28 (already in our base `f7a9d6998c`), covering prewarmed/inactive tab slots plus `onDidAppear` for `index > 0`. No PR needed; drop our fork commit `1555a54779` at the next rebase.                                                                                                                                                                                                                                                                                                                                |
| Live Activity refresh (patch 43)         | Bug fix PR, not opened                                                                                                                                       | Agreed on 2026-11-28: once our refresh has proven itself on the iPhone for a few days, a PR for upstream's relay (its 5-minute cron sends an unchanged unfinished card again). Evidence: Wouter's screenshot of rows "Out of date" while their threads waited on subagents. The asleep state stays in the fork (it needs F8).                                                                                                                                                                                                                                          |
| B4 (send keeps your place)               | Existing Idea [#38827](https://github.com/pingdotgg/t3code/discussions/38827) (2 upvotes, no maintainer reply)                                               | Decided 2026-11-29: no bug-fix PR (upstream closed #38795 as a feature and #44920 as its duplicate); our rule without a setting proposed in a [comment](https://github.com/pingdotgg/t3code/discussions/38827#discussioncomment-20017380) (2026-11-30, with Wouter's OK)                                                                                                                                                                                                                                                                                               |

Upstream's stance on outside provider work (2026-11-12, Theo closing
[#32530](https://github.com/pingdotgg/t3code/pull/32530), a custom OpenAI-compatible speech provider
that a collaborator had already fixed up): "We are not expanding provider support through outside
PRs right now. This includes presets, ACP flavors, speech providers and usage integrations." So F2
stays in the fork until a maintainer approves the scope. #32530 (MIT) is a good starting point for
our patch: it is close to what upstream would accept, but it hides the option on mobile, which we
need.

## Sync log

| Date       | Upstream tag    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-26 | v0.1.18         | Rebased `storefront` onto `v0.1.18` (2,398 commits past `v0.1.17`; backup branch `storefront-before-v0.1.18-rebase-20261226`), 25 conflicted files. No patch dropped whole. Adjustments: upstream removed the `@t3tools/contracts` barrel (`#64051`) and bars Effect barrels (`#64050`), so our files import modules directly and `storefront*.ts` have their own exports; telemetry tiers (`#56412`), agent feedback (`#59839`), App Store lookup (`#63111`) and gstatic favicons (`#53640`) neutralised (patches 2 and 8); push port takes over `alertForFirstResult` (`#63999`, a side chat that finishes first rings), the relay's replay proofs (`#63081`) do not apply to our in-process sink; Deepgram keyterms follow the new `normalizeSpeechCustomWords`. Brings steers no longer lost (`#63850`), no hang after a network change (`#62515`), MCP servers on first use (`#59040`), Node 26.15.1 security fixes (`#62945`), large-database fixes (`#64302`, `#65537`, `#60023`), Opus 5.6 and Sonnet 5.6 built in (`#62362`). 21 migrations (`165`-`185`) took 6.3 s on a copy of the live 10.7 GB database, threads and messages unchanged. New baseline hosts, all harmless: `bford.info` and `www.unicode.org` (comments), `docs.cloud.google.com` (a help link). Review by Claude Opus 5.5 `xhigh`: one real finding, fixed as patch 62. Built `0.1.18-storefront.13` (from `42f3124398`; gate, web boot, smoke test and artifact check passed) and TestFlight `202612261847`; checked in the iPhone simulator and in the web client on an isolated server. The Linux archive's folder is now `t3-linux-x64` (`install-runtime.sh` follows). Live since 20:08 (backup `2026-12-26-2001-before-0.1.18-storefront.13`, threads 5538 → 5538, down 36 s of which 26 s migrations, telemetry off in env and policy). The host is never quiet these days, so the switch was agreed with the running audit thread and held after its backup until that thread said so; T3 continued its subagent by itself.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-12-19 | v0.1.17         | Rebased `storefront` onto `v0.1.17` (4,787 commits past `22c0bc1799`; backup branch `storefront-before-v0.1.17-rebase-20261219`). Dropped 4 carried patches now solved upstream: F3 (`#50194`), B5 (`#58242`), N2 `usageLimitDisplay` setting (`#49835` `usageLimitsShowUsed`), and F6 Beta badge removal (`#49804`). Also rebased PR `#48108` (`6eab7c21c7`, incl. `apps/mobile-nitro`). Brings 37 DB migrations (`128`–`164`; note migration `133` permanently strips stored image bytes from tool output, so rollback to `.2551` requires the pre-switch DB backup), Node `26.14.0` / pnpm `12.26.0`, Effect 4.2 + `effect-tsgo` unified lint/typecheck, read-aloud speech streams, uncapped dictation (`#52526`), simplified Voice settings (`#53099`), and `apps/mobile-nitro`. Adjustments: wired `ThreadUsageIndicators` & `useUsageLimitDisplay` to upstream `usageLimitsShowUsed`, restored mobile "Show in threads" switch in `SettingsAppearanceRouteScreen.tsx`, stripped upstream `#54894` iOS splash override in `storefront-identity.ts` and replaced `WelcomeIntro.tsx` T3 mark with `fork/assets/storefront-welcome-mark.png`, mounted `LiveVoiceTranscriptBlock` across thread/issue/scheduled-task composers, ported `#49811` `sortUsageWindows` into `resolveThreadLimits`, ported `clearExpiredAggregates` (`endedBefore` + `expiredBefore`) and `MAX_AGENT_ACTIVITY_ROW_TTL_MS` pruning, added 60-min safety cap on Deepgram live streams, pointed `desktopDownloadPage` at our fork releases, updated `check-push-port.mjs`, `check-build.sh` (`effect-tsgo vp lint --type-check --ignore-pattern 'fork/**'`), and `ios-testflight.sh` (POSIX `sed` for node/pnpm versions). Telemetry baseline updated after auditing all 8 new hits (`axiom` in 3 JSDoc comments, opt-in `api.elevenlabs.io`/`elevenlabs.io`, `mcp.linear.app` story fixture, `modelcontextprotocol.io` spec reference, `studio-gpu.t3.sh` showcase dummy; `a.dev` and `aurora-gpu.t3.sh` dropped). Reviewed by Claude Opus 5.5 `xhigh` (all blocker/important/minor findings addressed). Built `0.1.17-storefront.3` (`build/linux-cli/t3-0.1.17-storefront.3-linux-x64.tar.gz` from `8f7cdcb23c`): source telemetry guard, full lint/typecheck (0 warnings/0 errors on 9,178 files), package/mobile/web/server tests, Chromium web boot check, smoke test, and artifact check (4,411 files) all passed; idle swap scheduled via `storefront-code-switch` (waits until no threads or background agents run). TestFlight build `202612191417` uploaded from the MacBook (`VALID`, `internal:IN_BETA_TESTING`, home screen `"Code"`, `"T3 Code"` in bundle: 66, iOS artifact check passed across 406 files). |
| 2026-12-04 | main@22c0bc1799 | Rebased `storefront` onto `upstream/main` (`22c0bc1799`, 911 commits past `f7a9d6998c`; dropped B2 `6e7f9885fe` merged in #44048 and B3 `1555a54779` covered by #45003; backup branch `storefront-before-main-rebase-20261204`). Brings Antigravity limits back via `agy usage --json` (#47750), JSON quota reset times (#47723), Argon pricing (#47202), Antigravity MCP fixes (#47994, #48019, #47463), faster mobile dead-socket resume (#48468), web render perf (#44833, #48244), 2x earlier history (#48561), move threads/cite plans/project mentions (#47234, #44977, #44864), and iOS `libghostty-vt` (#47914). Adjustments: General Translation v12 (#46460) tagged-template `gt`/`msg` across fork files, direct `useGT()` in `PoolTimelineCard` subcomponents for React Compiler, merged `apps/mobile/babel.config.js` plugins, `exitStatus` in `HostPower.test.ts` for Effect 4.2, B5 integrated into upstream's `threadFeedEntryMatchesSource`, and Antigravity model-family filtering (`gemini-` vs `3p-`) in `threadLimitWindows`. Guards clean (`check-telemetry.mjs`, `check-push-port.mjs`, no baseline changes needed). Built `0.1.13-storefront.2524` (`build/linux-cli/t3-0.1.13-storefront.2524-linux-x64.tar.gz` from `3dad6e5752`): source telemetry guard, full typecheck (43/43), package/mobile/web/server tests, web Chromium boot, smoke test, and artifact check (3,170 files) all passed; **switched live at 17:19 once idle** (backup `2026-12-04-1719-before-0.1.13-storefront.2524`, threads 788 → 788, telemetry opt-out in env). TestFlight build `202612041232` uploaded from the MacBook (`VALID`, `internal:IN_BETA_TESTING`, home screen `"Code"`, `"T3 Code"` in bundle: 49, iOS artifact check passed across 404 files).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-12-01 | main@f7a9d6998c | Fixed `HubCleanup.ts` (`8ccec77e53`) to decode the `{ transcription }` JSON reply requested by upstream `#32046` via `TextGenerationOperations.decodeJsonReply` instead of returning raw JSON into the composer. Built `0.1.13-storefront.1604` (`build/linux-cli/t3-0.1.13-storefront.1604-linux-x64.tar.gz`): telemetry guard, typecheck, tests, web Chromium boot, smoke test and artifact check (3,819 files) all passed; **switched live at 13:38 once idle** (backup `2026-12-01-1338-before-0.1.13-storefront.1604`, threads 579 → 579, telemetry opt-out in env; voice cleanup verified working).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-12-01 | main@f7a9d6998c | Rebased `storefront` onto `upstream/main` (`f7a9d6998c`, 1,829 commits past `v0.1.12`; dropped patch 49 iOS dictation and its revert; backup branch `storefront-before-main-rebase`). Adjustments: patch 2 moved to `T3CODE_TELEMETRY_KEY/HOST` (#43099), dropped `antigravityWindowLimitsModel` from `usageLimitsDisplay.ts` (#43026), `SettingsRow.tsx` uses `CommonActions.navigate` (26-member `SettingsPageTarget`), `cliproxyApi.test.ts` destructures `{ accounts }`, `check-build.sh` honors `CHECK_BUILD_BASE`. Telemetry baseline updated after reviewing all 7 additions (XML namespaces `ns.adobe.com`, `purl.org`, `openoffice.org`, `www.daisy.org`; schema prefix `agent-plugins.org`; comment `html.spec.whatwg.org`; SVG `amplitude` attribute in `epubPreview.ts`; unused Jira OAuth `id.atlassian.com`); 8 hosts dropped out (incl. `cloudcode-pa.googleapis.com`). Built `0.1.13-storefront.1599` (`build/linux-cli/t3-0.1.13-storefront.1599-linux-x64.tar.gz`): telemetry guard, push-port check, full typecheck (43/43), unit/server tests, web Chromium boot, smoke test and artifact check (3,819 files) all passed; **switched live at 12:21 once idle** (backup `2026-12-01-1221-before-0.1.13-storefront.1599`, threads 577 → 577, telemetry opt-out in env). Pushed `storefront` (`74edbf10f6`) and uploaded TestFlight build `202612010831` from the MacBook (`VALID`, `internal:IN_BETA_TESTING`, home screen `"Code"`, `"T3 Code"` in bundle: 55, iOS artifact check passed across 404 files).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-30 | v0.1.12         | Built `0.1.12-storefront.161` (patches 47-48: a send keeps your place when you read higher up, Cite on messages shown with `send_to_user`; gate, web boot, smoke test and artifact check passed) and switched at 06:03 once idle (backup `2026-11-30-0602-before-0.1.12-storefront.161`, 545 threads before and after, telemetry opt-out in env). TestFlight build `202611300454` (the iOS side of both) uploaded at 06:06. `.158` had gone live on 2026-11-29 at 17:31 (536 → 536).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-11-29 | v0.1.12         | Built `0.1.12-storefront.158` (patch 46: the Expiring First usage meter; gate, web boot, smoke test and artifact check passed). Switch started at 14:34, waiting until idle. TestFlight build `202611291327` uploaded. On o1, cpa-plugin-expiring-first v1.11.0 (reloaded without a CLIProxyAPI restart) and its t3hub now mark the account taking new sessions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-29 | v0.1.12         | `0.1.12-storefront.149` live: the switch went through at 05:42 once idle (backup `2026-11-29-0541-before-0.1.12-storefront.149`, 528 threads before and after, telemetry opt-out in env). After the reboot at 08:44 the sleep watcher and the "Storefront Code" delay lock are up.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-11-28 | v0.1.12         | Built `0.1.12-storefront.149` (patches 40-45: also accurate Live Activities and sleep announcements; every check passed). Switch started at 14:15, waiting until idle. TestFlight build `202611281307` (patches 44-45: the asleep card, the taller dictation block) uploaded at 14:30.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-28 | v0.1.12         | Built `0.1.12-storefront.144` (patches 40-42: upstream check, cleanup log, host vocabulary; gate, web boot, smoke test and artifact check passed; `.138` stopped at the typecheck gate). Its switch (started 13:12, still waiting) was stopped at 13:45 before it installed anything: `.149` replaces it. `service.env` gained `STOREFRONT_CLEANUP_LOG` and `STOREFRONT_DEEPGRAM_KEYTERMS_FILE` (copy in `~/.t3/backups/service.env-2026-11-28-before-138`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-28 | v0.1.13         | Check, not synced. Advice: rebase with the next server round; Wouter: wait, too little value for now. Brings the launcher fix for switches (#42659), saved secrets bound to their address (#43043), stale hub models dropped (#43624), custom-word casing for Deepgram (#43660). Upstream fixes none of B1-B3 or F3. 7 conflicts; patch 2 moves to `T3CODE_TELEMETRY_KEY/HOST`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-27 | v0.1.12         | Built `0.1.12-storefront.90` (patches 22-23; gate, web boot, smoke test and artifact check passed) and started the switch at 06:59, waiting until idle. iOS build `202611270551` (patch 24) uploaded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-26 | v0.1.12         | Omarchy host switched to `0.1.12-storefront.68` at 16:59 (F2-F5, N1, N2; threads 448 → 448); managed policy installed, then T3 Connect off by policy and restarted at 18:41. iOS builds `202611261654` (notifications screen, B1-B3) and `202611261732` (our names, icon B).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-26 | v0.1.12         | Hardening branch built as `0.1.12-storefront.48` (not installed): guard, gate (typecheck, tests), web boot, smoke test and artifact check passed; title and manifest say Storefront Code, no Google favicon URL. The previous script would have failed after the web build (quoting), fixed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-26 | v0.1.12         | Omarchy host switched to `0.1.12-storefront.31` (Storefront mark in the web UI).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-26 | v0.1.12         | First own builds: iOS TestFlight `202611261129`, Linux runtime `0.1.12-storefront.25` (verified: no `ingest.t3.codes`, no PostHog key, no Axiom, update source `storefront-bvba/storefront-code`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-11-26 | v0.1.12         | Fork created (`storefront-bvba/storefront-code`); `storefront` branched from the tag. GitHub Actions disabled in the fork (upstream workflows need upstream's runners).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## Decisions

| Date       | Decision                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-26 | Fork upstream directly. Not m3code (huge diff, CI never runs, renumbered migrations) or pseudoseed/t3code_dev (one maintainer, keeps Clerk).                                                                                                                                                                                                                                                      |
| 2026-11-26 | Name: Storefront Code.                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-26 | Keep T3 Connect until our own push works.                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-26 | Notifications and Live Activities look exactly as before: same fields as upstream's payloads (titles, model, phase, status); Apple sees them in transit.                                                                                                                                                                                                                                          |
| 2026-11-26 | No separate E2E work; the home LAN is trusted.                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-26 | Dropped: monospaced font option, environment cue per thread.                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-26 | Web UI branding kept minimal: only the SVG behind `T3Wordmark`, the web icons, window titles and the web manifest's name change, so the sidebar reads "S Code" and tabs say "Storefront Code"; body texts keep "T3 Code".                                                                                                                                                                         |
| 2026-11-26 | Feature ideas go to upstream's Ideas discussions first; where an Idea already exists, we upvote it and add our case instead of opening a new one.                                                                                                                                                                                                                                                 |
| 2026-11-26 | Hardening after the fork review (`~/.local/share/storefront-code/fork-analysis-2026-11-26.md`): privacy goes into a managed policy, triage is off (it reports to upstream), and the Linux build gates on typecheck, tests, the telemetry guard and an artifact check. Copied "Copy thread" links in the web UI keep pointing at `app.t3.codes` (changing them is M and touches `threadLinks.ts`). |
| 2026-11-26 | Voice (F2): Deepgram runs behind the environment's own speech service and stream, not as a separate service; nova-3 multilingual with nl-BE and en hints on the EU endpoint; on the phone, cleanup runs automatically when the environment uses Deepgram.                                                                                                                                         |
| 2026-11-30 | Voice (F2): iOS dictation (`DictationTranscriber`, nl-BE) is a second method of the environment on the phone, beside Deepgram, so Wouter can compare; the environment's cleanup runs for both.                                                                                                                                                                                                    |
| 2026-12-01 | Voice (F2): dropped iOS dictation (patch 49) after testing; Deepgram suffices.                                                                                                                                                                                                                                                                                                                    |
| 2026-12-01 | Server builds and swaps: after verifying a server/web fix, commit, run `fork/scripts/build-linux-cli.sh`, and start the detached idle swap (`install-runtime.sh` via `systemd-run --user`) automatically without asking first.                                                                                                                                                                    |
| 2026-12-26 | Paired sessions slide to 365 days after their last use (Wouter: sessions in use must renew by themselves). Every device had been signed out at once, 30 days after pairing on 2026-11-26.                                                                                                                                                                                                         |

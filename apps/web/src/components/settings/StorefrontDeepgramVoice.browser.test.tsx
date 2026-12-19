/* oxlint-disable t3code/no-mock-soup-in-tests -- pre-existing fork test */
import { PrimaryConnectionTarget } from "@t3tools/client-runtime/connection";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentSpeechModel, EnvironmentSpeechStatus } from "@t3tools/contracts/speech";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { useVoiceTranscriptionDestination } from "../../speech/useEnvironmentSpeechInput";
import { chooseTranscriptCleanup } from "../../speech/voiceConsent";
import { useEnvironments } from "../../state/environments";
import { SettingsScopeProvider } from "./SettingsScopeContext";
import { STOREFRONT_DEEPGRAM_MODEL_ID } from "./StorefrontDeepgramVoice";
import { VoiceSettingsPanel } from "./VoiceSettingsPanel";

vi.mock(import("../../speech/useEnvironmentSpeechInput"), { spy: true });
vi.mock(import("../../state/environments"), { spy: true });

it("hides local-model and unused cleanup rows when the environment transcribes with Deepgram", async () => {
  const target = new PrimaryConnectionTarget({
    environmentId: EnvironmentId.make("voice-deepgram"),
    label: "omarchy",
    httpBaseUrl: window.location.origin,
    wsBaseUrl: "ws://localhost",
  });
  const prepared = { ...target, target, socketUrl: target.wsBaseUrl, httpAuthorization: null };
  const deepgram: EnvironmentSpeechModel = {
    id: STOREFRONT_DEEPGRAM_MODEL_ID,
    name: "Deepgram Nova-3",
    description: "Live transcription by Deepgram (nl-BE, en)",
    size: 0,
    languages: ["nl", "en"],
    accuracy: 0,
    speed: 0,
    recommended: false,
    supportsStreaming: true,
    supportsLanguageDetection: true,
    supportsTranslation: false,
    active: true,
    state: "installed",
  };
  const localWhisper: EnvironmentSpeechModel = {
    id: "whisper-small",
    name: "Whisper Small",
    description: "Local model",
    size: 500_000_000,
    languages: ["en", "nl"],
    accuracy: 0.9,
    speed: 0.8,
    recommended: true,
    supportsStreaming: false,
    supportsLanguageDetection: true,
    supportsTranslation: false,
    active: false,
    state: "downloadable",
  };
  const status = {
    supported: true,
    state: "ready",
    modelId: deepgram.id,
    model: deepgram.name,
    size: 0,
    languages: deepgram.languages,
    supportsStreaming: true,
    supportsLanguageDetection: true,
    supportsTranslation: false,
    acceleration: "auto",
    benchmarkTier: "accelerated",
    modelUnloadTimeout: "never",
    gpuDevices: [],
  } satisfies EnvironmentSpeechStatus;

  const fetch = globalThis.fetch;
  using _network = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, window.location.href);
    if (url.pathname === "/api/voice/status") return Promise.resolve(Response.json(status));
    if (url.pathname === "/api/voice/models")
      return Promise.resolve(Response.json({ models: [deepgram, localWhisper] }));
    return fetch(input, init);
  });
  using _destination = vi.mocked(useVoiceTranscriptionDestination).mockImplementation(() => ({
    environmentId: target.environmentId,
    label: target.label,
    grantId: "test-deepgram",
    prepared,
  }));
  const environment = {
    environmentId: target.environmentId,
    label: "omarchy",
    connection: { phase: "connected" },
  } as never;
  using _environments = vi.mocked(useEnvironments).mockReturnValue({
    environments: [environment],
    presentationById: new Map([[target.environmentId, environment]]),
    isReady: true,
  });

  chooseTranscriptCleanup(true);
  try {
    await using screen = await render(
      <SettingsScopeProvider search={{}} onChange={() => {}}>
        <VoiceSettingsPanel />
      </SettingsScopeProvider>,
    );

    await expect
      .element(screen.getByText("Live transcription by Deepgram (nl-BE, en)"))
      .toBeVisible();
    await expect
      .element(screen.getByRole("combobox", { name: "Transcribe with" }))
      .toHaveTextContent("omarchy · Deepgram Nova-3");
    await expect.element(screen.getByRole("button", { name: "Test model" })).toBeVisible();
    await expect
      .element(screen.getByRole("switch", { name: "Clean up transcripts" }))
      .toBeChecked();

    await expect
      .element(screen.getByRole("switch", { name: "Silence filtering" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("switch", { name: "Remove filler words" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("searchbox", { name: "Search transcription models" }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByText("Whisper Small")).not.toBeInTheDocument();
    await expect.element(screen.getByText("0 MB")).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: "Delete Deepgram Nova-3" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("combobox", { name: "Transcription hardware" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("combobox", { name: "Cleanup instructions" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("switch", { name: "Use a separate cleanup model" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("textbox", { name: "Correction cue" }))
      .not.toBeInTheDocument();
  } finally {
    chooseTranscriptCleanup(false);
  }
});

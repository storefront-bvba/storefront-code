// Storefront Code (fork): compact Voice Settings row when an environment transcribes with
// Deepgram (`storefront/deepgram`). Replaces the local-model catalog, hardware controls, and
// unused language/silence/cleanup-model rows while keeping the live model test.
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentSpeechModel, EnvironmentSpeechStatus } from "@t3tools/contracts/speech";
import { T, useGT } from "gt-react";
import { AudioLinesIcon, MicIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useEnvironmentSpeechInput } from "../../speech/useEnvironmentSpeechInput";
import { ComposerSpeechControls } from "../chat/ComposerSpeechButton";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

/** Matches `DEEPGRAM_MODEL_ID` in `apps/server/src/storefront/deepgram/DeepgramSpeech.ts`. */
export const STOREFRONT_DEEPGRAM_MODEL_ID = "storefront/deepgram";

export function isStorefrontDeepgramStatus(
  status: EnvironmentSpeechStatus | null | undefined,
): status is Extract<EnvironmentSpeechStatus, { supported: true }> {
  return status?.supported === true && status.modelId === STOREFRONT_DEEPGRAM_MODEL_ID;
}

export function StorefrontDeepgramVoiceRow(props: {
  readonly status: Extract<EnvironmentSpeechStatus, { supported: true }>;
  readonly model: EnvironmentSpeechModel | undefined;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly projectName: string | null;
}) {
  const setting = useSearchableSetting();
  const gt = useGT();
  const [transcript, setTranscript] = useState<string | null>(null);
  const draft = transcript ?? "";
  const [showTranscript, setShowTranscript] = useState(false);
  const draftRef = useRef(draft);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the committed draft to the asynchronous transcription controller
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const speech = useEnvironmentSpeechInput({
    environmentId: props.environmentId,
    projectId: props.projectId,
    projectName: props.projectName,
    ownerKey: JSON.stringify([props.environmentId, props.projectId]),
    cleanup: false,
    readDraft: () => ({
      text: draftRef.current,
      selection: { start: draftRef.current.length, end: draftRef.current.length },
    }),
    commitDraft: (text) => setTranscript(text),
  });
  const description = props.model?.description;

  return (
    <SettingsRow
      {...setting("transcription-test")}
      title={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span>{props.status.model}</span>
          {props.status.supportsStreaming ? (
            <SharedTooltipTrigger
              render={<Badge variant="outline" />}
              label={gt`Shows words in your draft as you speak, before the recording finishes.`}
            >
              <AudioLinesIcon className="mr-1 size-3" />
              {gt`Live preview`}
            </SharedTooltipTrigger>
          ) : null}
        </span>
      }
      description={description}
      control={
        <div className="flex min-w-0 max-w-full items-center gap-1">
          {speech.state.phase === "idle" ? null : (
            <ComposerSpeechControls
              state={speech.state}
              onStart={() => void speech.start()}
              onStop={() => void speech.stop()}
              onCancel={() => speech.cancel()}
              onSkipPostProcessing={() => speech.skipPostProcessing()}
            />
          )}
          {speech.available ? (
            speech.state.phase === "idle" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowTranscript(true);
                  void speech.start();
                }}
              >
                <MicIcon />
                <T>Test model</T>
              </Button>
            ) : null
          ) : (
            <span className="text-xs text-muted-foreground">
              {speech.status?.supported === false
                ? speech.status.reason
                : gt`Waiting for the environment to connect`}
            </span>
          )}
        </div>
      }
    >
      {showTranscript ? (
        <div className="mt-3 mb-2 flex items-start gap-3 rounded-lg border border-border/60 bg-muted/30 py-1 ps-3 pe-1">
          <div className="min-w-0 flex-1 py-1.5">
            {speech.preview || transcript !== null ? null : (
              <p className="text-xs text-muted-foreground">
                <T>Say a sentence. Cleanup is skipped, so you see exactly what the model heard.</T>
              </p>
            )}
            {speech.preview || transcript !== null ? (
              <p
                role="status"
                aria-label={gt`Test transcript`}
                className="select-text whitespace-pre-wrap break-words text-sm leading-relaxed"
              >
                {speech.preview ? (
                  <>
                    {speech.preview.committed}
                    <span className="text-muted-foreground">{speech.preview.tentative}</span>
                  </>
                ) : (
                  transcript || gt`No speech recognized. Try again.`
                )}
              </p>
            ) : null}
          </div>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Close model test`}
            onClick={() => {
              speech.cancel();
              setShowTranscript(false);
            }}
          >
            <XIcon />
          </Button>
        </div>
      ) : null}
    </SettingsRow>
  );
}

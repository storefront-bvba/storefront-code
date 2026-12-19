/* oxlint-disable t3code/no-untranslated-copy -- Storefront Code's own copy, English only so far. */
import { useRef, useSyncExternalStore } from "react";
import { ScrollView, type ScrollViewInstance } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { liveVoiceText } from "./liveVoice";
import { voiceWake } from "./wakingVoice";

// About seven lines: a longer dictation scrolls, newest words in view (web shows about five).
const BLOCK_MAX_HEIGHT = 168;

/**
 * The words heard so far as a block above the dictation row, for composers with room for it:
 * it grows with the text up to about seven lines, then keeps the newest words in view.
 */
export function LiveVoiceTranscriptBlock(props: { readonly recording?: boolean }) {
  const text = useSyncExternalStore(liveVoiceText.subscribe, liveVoiceText.get);
  const waking = useSyncExternalStore(voiceWake.subscribe, voiceWake.get);
  const scroll = useRef<ScrollViewInstance>(null);
  const hasWords = text !== null && Boolean(text.committed || text.tentative);
  if (!hasWords && !waking) return null;
  const wakingText =
    props.recording === false
      ? `Waiting for ${waking?.name} to wake…`
      : `Waking ${waking?.name}… keep talking, your words follow once it is awake`;
  return (
    <ScrollView
      ref={scroll}
      accessibilityLabel="Live transcription"
      showsVerticalScrollIndicator={false}
      style={{ maxHeight: BLOCK_MAX_HEIGHT, marginHorizontal: 16, marginTop: 6, marginBottom: 2 }}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
    >
      {hasWords ? (
        <Text className="text-base leading-6 text-foreground">
          {text.committed}
          <Text className="text-base leading-6 text-foreground-muted">{text.tentative}</Text>
        </Text>
      ) : (
        <Text className="text-base leading-6 text-foreground-muted">{wakingText}</Text>
      )}
    </ScrollView>
  );
}

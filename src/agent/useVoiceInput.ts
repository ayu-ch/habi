// ─────────────────────────────────────────────────────────────
// Voice input for TALK. Tap to record, tap again to stop: the clip is
// sent straight to the agent (Gemini hears it directly — no separate
// transcription step). The recording is deleted from the phone once it's
// been read.
// ─────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { reportError } from '../lib/report';

// Speech doesn't need music quality: 16 kHz mono AAC keeps uploads small.
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16_000, numberOfChannels: 1, bitRate: 32_000 };
export const MAX_SECONDS = 90;

export type VoicePhase = 'idle' | 'recording' | 'reading';

/** @param onAudio receives the recording as base64 m4a, plus its length in seconds. */
export function useVoiceInput(onAudio: (audio: string, seconds: number) => void) {
  const recorder = useAudioRecorder(OPTIONS);
  const rec = useAudioRecorderState(recorder, 250);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false); // guards double taps while starting / stopping

  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setError('Microphone access is off — turn it on in Settings.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      reportError(e, 'start recording');
      setError('Could not start recording.');
    } finally {
      busy.current = false;
    }
  };

  const stop = async () => {
    if (busy.current) return;
    busy.current = true;
    setReading(true);
    const seconds = Math.max(1, Math.round(rec.durationMillis / 1000));
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (!uri) throw new Error('No recording');
      const file = new File(uri);
      const audio = await file.base64();
      try {
        file.delete();
      } catch {
        // best effort; the OS clears the cache directory anyway
      }
      onAudio(audio, seconds);
    } catch (e) {
      reportError(e, 'read recording');
      setError('Could not read the recording. Try again.');
    } finally {
      setReading(false);
      busy.current = false;
    }
  };

  // Hard cap on length: stop (and send) automatically.
  useEffect(() => {
    if (rec.isRecording && rec.durationMillis >= MAX_SECONDS * 1000) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.isRecording, rec.durationMillis]);

  const phase: VoicePhase = reading ? 'reading' : rec.isRecording ? 'recording' : 'idle';
  return {
    phase,
    seconds: Math.floor(rec.durationMillis / 1000),
    error,
    toggle: () => (phase === 'recording' ? stop() : phase === 'idle' ? start() : undefined),
  };
}

// ─────────────────────────────────────────────────────────────
// Built-in speech-to-text for TALK. Tap to record, tap again to stop;
// the clip goes to the Worker's /transcribe (Gemini) and the words come
// back into the message box for you to check before sending. The
// recording is deleted from the phone once it's been read.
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
import { callWorker, friendlyError } from '../lib/worker';

// Speech doesn't need music quality: 16 kHz mono AAC keeps uploads small.
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16_000, numberOfChannels: 1, bitRate: 32_000 };
export const MAX_SECONDS = 90;

export type VoicePhase = 'idle' | 'recording' | 'transcribing';

export function useVoiceInput(onText: (text: string) => void) {
  const recorder = useAudioRecorder(OPTIONS);
  const rec = useAudioRecorderState(recorder, 250);
  const [transcribing, setTranscribing] = useState(false);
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
    setTranscribing(true);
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
      const { text } = await callWorker<{ text: string }>('/transcribe', { audio, mimeType: 'audio/m4a' }, 60_000);
      if (text.trim()) onText(text.trim());
      else setError('Didn’t catch that — try again.');
    } catch (e) {
      reportError(e, 'transcribe');
      setError(friendlyError(e));
    } finally {
      setTranscribing(false);
      busy.current = false;
    }
  };

  // Hard cap on length: stop (and transcribe) automatically.
  useEffect(() => {
    if (rec.isRecording && rec.durationMillis >= MAX_SECONDS * 1000) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.isRecording, rec.durationMillis]);

  const phase: VoicePhase = transcribing ? 'transcribing' : rec.isRecording ? 'recording' : 'idle';
  return {
    phase,
    seconds: Math.floor(rec.durationMillis / 1000),
    error,
    toggle: () => (phase === 'recording' ? stop() : phase === 'idle' ? start() : undefined),
  };
}

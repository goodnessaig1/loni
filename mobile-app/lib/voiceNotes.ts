/** Recording and playing chat voice messages. One recording and one playback at a time, never during a call. */
import { useEffect, useRef, useState } from 'react';
import { Audio, AVPlaybackStatus } from 'expo-av';
import { create } from 'zustand';
import { useCallStore } from '../store/callStore';

const callInProgress = () => {
  const s = useCallStore.getState();
  return s.isActive || s.isOutgoing || s.isIncoming;
};

/** Listening to or recording a note belongs to neither party once a call takes over the audio. */
function onCallStart(fn: () => void) {
  return useCallStore.subscribe((s) => { if (s.isActive || s.isOutgoing || s.isIncoming) fn(); });
}

const setMode = (recording: boolean) =>
  Audio.setAudioModeAsync({ allowsRecordingIOS: recording, playsInSilentModeIOS: true });

// ── playing ──────────────────────────────────────────────────────────────────

interface Player {
  uri: string | null;
  playing: boolean;
  position: number;
  length: number;
}
const usePlayer = create<Player>(() => ({ uri: null, playing: false, position: 0, length: 0 }));
let sound: Audio.Sound | null = null;
let turn = 0; // a newer tap wins over a sound that is still loading

export async function stopVoice() {
  turn += 1;
  const old = sound;
  sound = null;
  usePlayer.setState({ uri: null, playing: false, position: 0, length: 0 });
  await old?.unloadAsync().catch(() => {});
}

/** Play, pause or resume. Rejects when the recording can't be loaded. */
export async function toggleVoice(uri: string) {
  const s = usePlayer.getState();
  if (s.uri === uri && sound) {
    if (s.playing) await sound.pauseAsync();
    else await sound.playAsync();
    return;
  }
  if (callInProgress()) return;
  await stopVoice();
  const mine = turn;
  usePlayer.setState({ uri, playing: true });
  try {
    await setMode(false);
    const onStatus = (st: AVPlaybackStatus) => {
      if (mine !== turn || !st.isLoaded) return;
      if (st.didJustFinish) stopVoice();
      else usePlayer.setState({ playing: st.shouldPlay, position: st.positionMillis, length: st.durationMillis ?? 0 });
    };
    const created = await Audio.Sound.createAsync({ uri }, { shouldPlay: true, progressUpdateIntervalMillis: 200 }, onStatus);
    if (mine !== turn) await created.sound.unloadAsync();
    else sound = created.sound;
  } catch (e) {
    if (mine === turn) await stopVoice();
    throw e;
  }
}
onCallStart(() => { if (usePlayer.getState().uri) stopVoice(); });

export function useVoicePlayback(uri: string) {
  const mine = usePlayer((s) => s.uri === uri);
  const playing = usePlayer((s) => s.uri === uri && s.playing);
  const position = usePlayer((s) => (s.uri === uri ? s.position : 0));
  const length = usePlayer((s) => (s.uri === uri ? s.length : 0));
  return { active: mine, playing, position, length };
}

// ── recording ────────────────────────────────────────────────────────────────

export function useVoiceRecorder(maxMs: number) {
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const starting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const release = async (rec: Audio.Recording) => {
    await rec.stopAndUnloadAsync().catch(() => {}); // "no data" if stopped at once
    if (!callInProgress()) await setMode(false).catch(() => {});
  };

  // Leaving the chat, or a call coming in, throws the recording away.
  useEffect(() => {
    if (!recording) return;
    const unsubscribe = onCallStart(() => setRecording(null));
    return () => {
      unsubscribe();
      release(recording);
    };
  }, [recording]);

  const start = async () => {
    if (recording || starting.current || callInProgress()) return;
    starting.current = true;
    try {
      await stopVoice();
      await setMode(true);
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
        (st) => { if (st.isRecording) setElapsed(st.durationMillis); },
        200,
      );
      // She left, or a call started, while the microphone was opening: don't leave it on.
      if (!mounted.current || callInProgress()) {
        await release(rec);
        return;
      }
      setElapsed(0);
      setRecording(rec);
    } finally {
      starting.current = false;
    }
  };

  /** Ends the recording and returns it, or null if it was too short to be meant. */
  const finish = async (): Promise<{ uri: string; ms: number } | null> => {
    const rec = recording;
    if (!rec) return null;
    const status = await rec.getStatusAsync();
    await release(rec);
    setRecording(null);
    const uri = rec.getURI();
    const ms = Math.min(status.durationMillis || elapsed, maxMs);
    return uri && ms >= 700 ? { uri, ms } : null;
  };

  return { recording: !!recording, elapsed, start, finish, cancel: () => setRecording(null) };
}

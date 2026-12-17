import type { Room } from 'livekit-client';
import { useCallStore } from '../store/callStore';
import { getMicrophonePermissionStatus } from './permissions';
import { ensureMicrophoneForCall } from './micPermission';
import { startCallForegroundService } from './callForegroundService';
import { reportCallProblem } from './callReport';

/**
 * The microphone of the call in progress, for UI that lives outside the call's media session (the
 * call controls, the floating widget, the mother app's ride card) - whichever SDK carries the call:
 * LiveKit registers its room (setActiveRoom), Agora its engine (setActiveMic, lib/agoraCall.ts).
 *
 * Same file in mobile-app and loni-server-app.
 */
export interface ActiveMic {
  isEnabled(): boolean;
  setEnabled(enabled: boolean): Promise<void>;
}

let activeMic: ActiveMic | null = null;

export function setActiveMic(mic: ActiveMic | null) {
  activeMic = mic;
  if (!mic) useCallStore.getState().setMicMuted(false);
}

export function setActiveRoom(room: Room | null) {
  setActiveMic(room ? {
    isEnabled: () => room.localParticipant.isMicrophoneEnabled,
    setEnabled: async (enabled) => { await room.localParticipant.setMicrophoneEnabled(enabled); },
  } : null);
}

/**
 * Mute / unmute. Unmuting without the OS permission goes through the permission sheet first
 * (ask again, or Settings) instead of failing silently.
 */
export async function toggleMicrophone(): Promise<void> {
  const mic = activeMic;
  if (!mic) return;
  const enable = !mic.isEnabled();
  if (enable) {
    const status = await getMicrophonePermissionStatus().catch(() => 'denied' as const);
    if (status !== 'granted') {
      if ((await ensureMicrophoneForCall('unmute')) !== 'granted') return;
      // Allowed mid-call: the Android call service (type microphone) can run now.
      startCallForegroundService('LONI call', 'Tap to return to your call');
    }
  }
  try {
    await mic.setEnabled(enable);
  } catch (e) {
    reportCallProblem(useCallStore.getState().callId, 'mic_toggle_failed', e);
  }
  if (activeMic === mic) useCallStore.getState().setMicMuted(!mic.isEnabled());
}

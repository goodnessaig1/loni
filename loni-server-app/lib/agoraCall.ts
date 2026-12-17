import { useEffect } from 'react';
import { create } from 'zustand';
import {
  AudioProfileType,
  AudioScenarioType,
  ChannelProfileType,
  ClientRoleType,
  ConnectionChangedReasonType,
  ConnectionStateType,
  createAgoraRtcEngine,
  IRtcEngine,
  IRtcEngineEventHandler,
  QualityType,
  RemoteAudioStateReason,
  type AudioVolumeInfo,
  type RtcConnection,
} from 'react-native-agora';
import { apiClient } from '../api/client';
import { useCallStore, ConnectionQuality } from '../store/callStore';
import { setActiveMic, type ActiveMic } from './activeRoom';
import { setAgoraSpeakerphone } from './audioSession';
import { getMicrophonePermissionStatus, requestMicrophonePermission } from './permissions';
import { startCallForegroundService } from './callForegroundService';
import { reportCallProblem } from './callReport';
import type { AgoraMedia } from './callMedia';

/**
 * A call carried by Agora: joins the call's channel, keeps the call store in step with what happens
 * in it, and tells the server what it sees (Agora has no webhooks set up, so the phones are the
 * server's only view of the channel - backend CallService.media_presence):
 *
 *  - both in the channel  -> CONNECTED here at once (timer starts), and POST /media both_in;
 *  - the other one drops  -> RECONNECTING here, and POST /media peer_left (the server ends the call
 *                            if they are not back within its grace period);
 *  - every 15s while in   -> heartbeat (a call whose phones all go silent is ended by the server);
 *  - the token about to expire -> a fresh one from POST /join, handed to the engine.
 *
 * The microphone follows the same rules as the LiveKit path (useCallRoomLifecycle): no OS permission
 * never fails the call - she joins muted and can turn it on later from the call screen.
 *
 * Mounted once per call, beside the call screen (CallModals), so minimising never touches the call.
 * Same file in mobile-app and loni-server-app.
 */

const TAG = '[Agora]';
const HEARTBEAT_MS = 15_000;

/** Live values for the call screen's indicators (voice meter, the other person's mute). */
export const useAgoraIndicators = create<{ voiceLevel: number; remoteMuted: boolean }>(() => ({
  voiceLevel: 0,
  remoteMuted: false,
}));

// One engine per app (the SDK supports one), kept between calls: creating it is the slow part.
let engine: IRtcEngine | null = null;
let engineAppId: string | null = null;

function getEngine(appId: string): IRtcEngine {
  if (engine && engineAppId === appId) return engine;
  if (engine) {
    try { engine.release(); } catch { /* already gone */ }
    engine = null;
  }
  const e = createAgoraRtcEngine();
  const code = e.initialize({
    appId,
    channelProfile: ChannelProfileType.ChannelProfileCommunication,
    audioScenario: AudioScenarioType.AudioScenarioDefault,
  });
  if (code < 0) throw new Error(`initialize failed (${code})`);
  // Voice only: speech profile (mono), the device's voice-call audio path (echo cancellation, noise
  // suppression, gain control), a volume reading every 200ms for the voice meter.
  e.setAudioProfile(AudioProfileType.AudioProfileSpeechStandard, AudioScenarioType.AudioScenarioDefault);
  e.enableAudio();
  e.enableAudioVolumeIndication(200, 3, false);
  engine = e;
  engineAppId = appId;
  return e;
}

function toQuality(tx: QualityType, rx: QualityType): ConnectionQuality {
  const known = [tx, rx].filter((q) => q >= QualityType.QualityExcellent && q <= QualityType.QualityDown);
  if (!known.length) return 'unknown';
  const worst = Math.max(...known);
  if (worst === QualityType.QualityExcellent) return 'excellent';
  if (worst === QualityType.QualityGood) return 'good';
  return 'poor';
}

interface Props {
  callId: number;
  token: string;
  media: AgoraMedia;
}

/** Headless: the Agora side of one call, for as long as it is mounted. */
export function AgoraCallSession({ callId, token, media }: Props) {
  useEffect(() => {
    const store = () => useCallStore.getState();
    let disposed = false;
    let joined = false;
    let remoteUid: number | null = null;
    let micOn = false;
    let localLevel = 0;
    let remoteLevel = 0;

    let eng: IRtcEngine;
    try {
      eng = getEngine(media.appId);
    } catch (e) {
      reportCallProblem(callId, 'agora_init_failed', e);
      store().endCall('FAILED');
      apiClient.post(`/calls/${callId}/end`).catch(() => {});
      return;
    }

    const ours = (c?: RtcConnection) => !c?.channelId || c.channelId === media.channel;
    const tell = (event: 'both_in' | 'peer_left' | 'alive') =>
      apiClient.post(`/calls/${callId}/media`, { event }).catch(() => { /* the next heartbeat retries */ });

    const markBothIn = () => {
      if (!joined || remoteUid === null || disposed) return;
      store().setConnected();
      tell('both_in');
    };

    const fail = (kind: string, detail: string) => {
      if (disposed) return;
      reportCallProblem(callId, kind, detail);
      apiClient.post(`/calls/${callId}/end`).catch(() => {});
      store().endCall('FAILED');
    };

    const renewToken = async () => {
      try {
        const res = await apiClient.post(`/calls/${callId}/join`);
        if (!disposed && res.data?.token) eng.renewToken(res.data.token);
      } catch (e) {
        reportCallProblem(callId, 'agora_token_renew_failed', e);
      }
    };

    const setLevel = () => {
      const level = Math.min(1, Math.max(localLevel, remoteLevel) / 255);
      if (Math.abs(level - useAgoraIndicators.getState().voiceLevel) > 0.03) {
        useAgoraIndicators.setState({ voiceLevel: level });
      }
    };

    const handler: IRtcEngineEventHandler = {
      onJoinChannelSuccess: (c) => {
        if (!ours(c)) return;
        joined = true;
        console.log(TAG, 'joined channel', media.channel, 'as', media.uid);
        markBothIn();
      },
      onRejoinChannelSuccess: (c) => {
        if (!ours(c)) return;
        joined = true;
        markBothIn();
      },
      onUserJoined: (c, uid) => {
        if (!ours(c)) return;
        remoteUid = uid;
        useAgoraIndicators.setState({ remoteMuted: false });
        markBothIn();
      },
      onUserOffline: (c, uid, reason) => {
        if (!ours(c) || uid !== remoteUid) return;
        remoteUid = null;
        console.log(TAG, 'the other person left the channel, reason', reason);
        // Show it straight away rather than waiting for the server's RECONNECTING.
        if (store().status === 'CONNECTED') store().setReconnecting();
        tell('peer_left');
      },
      onConnectionStateChanged: (c, state, reason) => {
        if (!ours(c)) return;
        if (state === ConnectionStateType.ConnectionStateReconnecting) {
          store().setReconnecting();
        } else if (state === ConnectionStateType.ConnectionStateConnected
          && reason === ConnectionChangedReasonType.ConnectionChangedRejoinSuccess) {
          markBothIn();
        } else if (state === ConnectionStateType.ConnectionStateFailed) {
          fail('agora_connection_failed', `reason=${reason}`);
        }
      },
      onTokenPrivilegeWillExpire: (c) => { if (ours(c)) renewToken(); },
      onRequestToken: (c) => { if (ours(c)) renewToken(); },
      onAudioVolumeIndication: (c, speakers: AudioVolumeInfo[], _n, totalVolume) => {
        if (!ours(c)) return;
        // Two reports per interval: this phone's own (a single speaker with uid 0) and the others'.
        if (speakers.length === 1 && (speakers[0].uid ?? 0) === 0) localLevel = speakers[0].volume ?? 0;
        else remoteLevel = totalVolume;
        setLevel();
      },
      onUserMuteAudio: (c, uid, muted) => {
        if (ours(c) && uid === remoteUid) useAgoraIndicators.setState({ remoteMuted: muted });
      },
      onRemoteAudioStateChanged: (c, uid, _state, reason) => {
        if (!ours(c) || uid !== remoteUid) return;
        if (reason === RemoteAudioStateReason.RemoteAudioReasonRemoteMuted) useAgoraIndicators.setState({ remoteMuted: true });
        if (reason === RemoteAudioStateReason.RemoteAudioReasonRemoteUnmuted) useAgoraIndicators.setState({ remoteMuted: false });
      },
      onNetworkQuality: (c, uid, tx, rx) => {
        if (!ours(c) || uid !== 0) return; // 0 = this phone's own link
        const q = toQuality(tx, rx);
        if (store().connectionQuality !== q) store().setConnectionQuality(q);
      },
      onError: (err, msg) => reportCallProblem(callId, 'agora_error', `${err} ${msg ?? ''}`.trim()),
    };

    const mic: ActiveMic = {
      isEnabled: () => micOn,
      setEnabled: async (on) => {
        if (on) {
          eng.enableLocalAudio(true);
          eng.muteLocalAudioStream(false);
        } else {
          eng.muteLocalAudioStream(true);
        }
        micOn = on;
      },
    };

    eng.registerEventHandler(handler);
    setActiveMic(mic);
    setAgoraSpeakerphone((on) => { eng.setEnableSpeakerphone(on); });

    (async () => {
      let status = await getMicrophonePermissionStatus().catch(() => 'denied' as const);
      // Answered from a notification before the app ever asked: ask now, once.
      if (status === 'undetermined') status = await requestMicrophonePermission().catch(() => 'denied' as const);
      if (disposed) return;
      const granted = status === 'granted';
      // Without permission nothing is captured (and the OS is not asked again mid-join).
      eng.enableLocalAudio(granted);
      eng.muteLocalAudioStream(!granted);
      micOn = granted;
      store().setMicMuted(!granted);
      eng.setDefaultAudioRouteToSpeakerphone(false);
      const code = eng.joinChannel(token, media.channel, media.uid, {
        channelProfile: ChannelProfileType.ChannelProfileCommunication,
        clientRoleType: ClientRoleType.ClientRoleBroadcaster,
        publishMicrophoneTrack: true,
        autoSubscribeAudio: true,
      });
      if (code < 0) fail('agora_join_failed', `code=${code}`);
    })();

    // While in the channel, tell the server the call is alive - and, once both are in, keep saying
    // so (it reconnects the call on the server if an earlier report was lost).
    const heartbeat = setInterval(() => {
      if (!joined) return;
      tell(remoteUid !== null ? 'both_in' : 'alive');
    }, HEARTBEAT_MS);

    return () => {
      disposed = true;
      clearInterval(heartbeat);
      eng.unregisterEventHandler(handler);
      eng.leaveChannel();
      setActiveMic(null);
      setAgoraSpeakerphone(null);
      useAgoraIndicators.setState({ voiceLevel: 0, remoteMuted: false });
      console.log(TAG, 'left channel', media.channel);
    };
    // One join per call: a token renewed mid-call goes to the engine (renewToken), not a rejoin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, media.appId, media.channel, media.uid]);

  // Fallback start of the Android foreground service, for a call answered from a notification
  // (same as the LiveKit path). CallModals stops it when the call is over.
  useEffect(() => {
    getMicrophonePermissionStatus().then((s) => {
      if (s === 'granted') startCallForegroundService('LONI call', 'Tap to return to your call');
    }).catch(() => {});
  }, []);

  return null;
}

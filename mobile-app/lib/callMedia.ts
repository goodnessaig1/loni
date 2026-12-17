/**
 * Which service carries a call's audio, as the server says in /accept and /join: Agora (the default)
 * or LiveKit (kept for later; the server picks with CALL_PROVIDER). The ringing, accept and push
 * flow is the same for both - only the SDK that joins the call differs.
 *
 * Same file in mobile-app and loni-server-app.
 */
export type CallProvider = 'livekit' | 'agora';

export interface AgoraMedia {
  appId: string;
  /** This phone's uid in the channel (1 = caller, 2 = answerer). */
  uid: number;
  channel: string;
}

/** The media part of a /calls/{id}/accept or /join response, in the call store's shape. */
export function mediaFromResponse(data: any): { roomToken?: string; livekitUrl?: string; agora: AgoraMedia | null } {
  const agora: AgoraMedia | null =
    data?.provider === 'agora' && data.agora_app_id && data.channel && data.agora_uid != null
      ? { appId: String(data.agora_app_id), uid: Number(data.agora_uid), channel: String(data.channel) }
      : null;
  return {
    roomToken: data?.token ?? undefined,
    livekitUrl: data?.livekit_url ?? undefined,
    agora,
  };
}

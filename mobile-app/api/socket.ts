import * as SecureStore from 'expo-secure-store';
import { API_URL } from './client';
import { applyServerCallEvent } from '../lib/callEvents';
import { applyServerRideEvent } from '../lib/rideEvents';
import { FEATURES } from '../lib/features';
import { applyServerCommunityEvent } from '../lib/communityEvents';

/**
 * Real-time call signaling socket (Issue 1, 2, 8, 10, 11).
 *
 * This is the piece that was completely missing before: the app relied
 * 100% on push notifications for call state, which cannot hit the <500ms
 * "instant accept" requirement and has no delivery/ordering guarantees.
 * This socket is opened once the user is authenticated and stays open for
 * the life of the foregrounded app; FCM remains responsible only for
 * waking a backgrounded/killed app (see index.js).
 *
 * Lifecycle handled here per Issue 11's audit checklist:
 *  - Connection: single connect() call, guarded against being called again
 *    while already open/connecting (no duplicate sockets/listeners).
 *  - Disconnection: explicit disconnect() clears all timers and listeners.
 *  - Reconnect: exponential backoff (1s -> 30s cap) unless disconnect() was
 *    called explicitly (e.g. logout).
 *  - Keepalive: app-level ping/pong every 25s so a NAT-killed connection is
 *    detected and replaced quickly instead of silently going dark.
 */

let socket: WebSocket | null = null;
let pingInterval: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
let manuallyClosed = false;

// Topics the UI wants live updates for (e.g. "community" while the feed is open). Kept here so they are
// re-sent automatically after every reconnect.
const topics = new Set<string>();

let opening = false;

/**
 * Query string that authenticates the socket. A 60-second ticket from POST /calls/ws-ticket keeps the
 * long-lived login token out of the URL (URLs end up in server and proxy logs). Only a backend that
 * predates tickets (404/405) gets the old `token=`; any other failure retries later.
 */
async function socketCredential(token: string): Promise<string | null> {
  try {
    const { apiClient } = require('./client');
    const res = await apiClient.post('/calls/ws-ticket');
    if (res?.data?.ticket) return `ticket=${encodeURIComponent(res.data.ticket)}`;
  } catch (e: any) {
    const status = e?.response?.status;
    if (status === 404 || status === 405) return `token=${encodeURIComponent(token)}`;
    return null;
  }
  return `token=${encodeURIComponent(token)}`;
}

function wsBaseUrl(): string {
  return API_URL.replace(/^http/, 'ws');
}

/** After a reconnect or coming back to the foreground: refetch what missed partner events would have changed. */
function resyncPartnerSide() {
  if (require('../lib/partnerEvents').isPartnerSession()) require('../lib/partnerEvents').refreshPartnerViews();
  else require('../lib/partnerSync').resyncPartners();
}

// Coming back to the foreground: reconnect now (not after the backoff) and resync any live call.
let appStateSub: { remove: () => void } | null = null;
function watchAppState() {
  if (appStateSub) return;
  const { AppState } = require('react-native');
  appStateSub = AppState.addEventListener('change', (next: string) => {
    if (next !== 'active' || manuallyClosed) return;
    reconnectAttempts = 0;
    connectCallSocket();
    require('../lib/callSync').reconcileCall();
    resyncPartnerSide();
  });
}

export async function connectCallSocket(): Promise<void> {
  watchAppState();
  manuallyClosed = false;

  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  if (opening) return;
  const token = await SecureStore.getItemAsync('userToken');
  if (!token) return;

  let credential: string | null;
  opening = true;
  try {
    credential = await socketCredential(token);
  } finally {
    opening = false;
  }
  if (!credential) {
    scheduleReconnect();
    return;
  }
  if (manuallyClosed || (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING))) return;
  const url = `${wsBaseUrl()}/calls/ws?${credential}`;

  try {
    socket = new WebSocket(url);
  } catch (e) {
    console.warn('[CallSocket] failed to construct WebSocket', e);
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    reconnectAttempts = 0;
    require('../lib/connectivity').markOnline();
    console.log('[CallSocket] connected');
    // Anything that happened to a live call while we were disconnected.
    require('../lib/callSync').reconcileCall();
    resyncPartnerSide();
    // Community chat messages that arrived while disconnected.
    require('../lib/communityChatCache').resyncChats();
    // Ride events missed while disconnected (accepted, arrived, cancelled...): ask the server.
    if (FEATURES.rides) require('../hooks/useRides').pullActiveRide();
    topics.forEach((topic) => sendFrame({ type: 'subscribe', topic }));
    if (pingInterval) clearInterval(pingInterval);
    pingInterval = setInterval(() => {
      try {
        socket?.send(JSON.stringify({ type: 'ping' }));
      } catch (e) {
        // send failing means the socket is dead; onclose will fire next.
      }
    }, 25000);
  };

  socket.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data as string);
      if (msg.type === 'pong') return;
      if (typeof msg.type === 'string' && msg.type.startsWith('community_')) {
        applyServerCommunityEvent(msg.type, msg.data);
        return;
      }
      if (typeof msg.type === 'string' && msg.type.startsWith('ride_')) {
        if (FEATURES.rides) applyServerRideEvent(msg.type, msg.data);
        return;
      }
      // A signed-in support partner: her sharing / stage / updates (lib/partnerEvents.ts).
      const partnerEvents = require('../lib/partnerEvents');
      if (partnerEvents.isPartnerSession() && partnerEvents.isPartnerSideEvent(msg.type)) {
        partnerEvents.applyPartnerSideEvent(msg.type, msg.data);
        return;
      }
      // A mother: her partners joining or leaving (lib/partnerSync.ts).
      if (typeof msg.type === 'string' && msg.type.startsWith('partner_')) {
        require('../lib/partnerSync').applyPartnerEvent(msg.type, msg.data);
        return;
      }
      applyServerCallEvent(msg.type, msg.data);
    } catch (e) {
      console.warn('[CallSocket] malformed message', e);
    }
  };

  socket.onerror = (e) => {
    console.warn('[CallSocket] error', e);
  };

  socket.onclose = () => {
    if (pingInterval) {
      clearInterval(pingInterval);
      pingInterval = null;
    }
    socket = null;
    if (!manuallyClosed) {
      scheduleReconnect();
    }
  };
}

function scheduleReconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  const delay = Math.min(30000, 1000 * 2 ** reconnectAttempts);
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    connectCallSocket();
  }, delay);
}

export function disconnectCallSocket(): void {
  manuallyClosed = true;
  topics.clear();
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
  socket?.close();
  socket = null;
}

function sendFrame(frame: Record<string, unknown>): void {
  if (socket && socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(JSON.stringify(frame));
    } catch {
      /* the close handler will reconnect and re-subscribe */
    }
  }
}

/** Start receiving a topic's live events. Safe to call before the socket is open: it is sent on connect. */
export function subscribeTopic(topic: string): void {
  topics.add(topic);
  sendFrame({ type: 'subscribe', topic });
}

export function unsubscribeTopic(topic: string): void {
  topics.delete(topic);
  sendFrame({ type: 'unsubscribe', topic });
}

import type { ConnectDevice, Track } from '../models/cadence';
import {
  normalizeConnectRelayUrl,
  normalizeConnectTrack,
  serializeConnectTrack,
} from '../utils/cadenceLogic';

export type ConnectStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type ConnectRemoteCommand =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'toggle_play'
  | 'next'
  | 'prev'
  | 'seek';

export interface ConnectHandoffPayload {
  fromDeviceId: string;
  fromDeviceName: string;
  queue: Track[];
  queueIndex: number;
  positionMs: number;
  isPlaying: boolean;
  queueSourceLabel: string;
}

export interface ConnectClientCallbacks {
  onStatusChange: (status: ConnectStatus, error?: string) => void;
  onRoster: (remoteDevices: ConnectDevice[]) => void;
  onHandoff: (handoff: ConnectHandoffPayload) => void;
  onRemoteCommand: (fromDeviceId: string, command: ConnectRemoteCommand, positionMs?: number) => void;
}

const DEVICE_ID_STORAGE_KEY = 'cadence_connect_device_id';

export function getOrCreateConnectDeviceId(): string {
  if (typeof window === 'undefined') return 'win-server';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `win-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `win-${Date.now()}`;
  }
}

/**
 * Matches upstream Cadence AuthStore.swift connectAccountKey formula using Web Crypto SHA-256.
 * Allows pairing Windows <-> Mac/iOS/Android via an optional Room Code even without Google sign-in.
 */
export async function deriveConnectRoomKey(seed: string): Promise<string> {
  const normalized = seed.trim().toLowerCase();
  if (!normalized || typeof crypto === 'undefined' || !crypto.subtle) return '';
  const bytes = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

/**
 * Real WebSocket client for the live Cadence Connect Cloudflare Worker relay
 * (`wss://cadence-connect.sidhparikh.workers.dev`).
 * Implements exact wire compatibility with upstream `cadence-connect/src/index.ts`
 * and `CadenceConnectClient.swift`.
 */
export class CadenceConnectClient {
  public readonly deviceId: string;
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private intentionalClose = true;

  private relayUrl = '';
  private accountKey = '';
  private deviceName = 'Cadence Windows PC';
  private callbacks: ConnectClientCallbacks;

  private lastStateSignature = '';

  constructor(callbacks: ConnectClientCallbacks) {
    this.deviceId = getOrCreateConnectDeviceId();
    this.callbacks = callbacks;
  }

  public updateCallbacks(callbacks: ConnectClientCallbacks): void {
    this.callbacks = callbacks;
  }

  public connect(config: { relayUrl: string; accountKey: string; deviceName: string }): void {
    const normalizedRelay = normalizeConnectRelayUrl(config.relayUrl);
    const cleanKey = config.accountKey.trim().toLowerCase();
    const cleanName = config.deviceName.trim() || 'Cadence Windows PC';

    if (!normalizedRelay) {
      this.disconnect();
      this.callbacks.onStatusChange('error', 'Relay URL must start with wss:// or ws://');
      return;
    }

    if (cleanKey.length < 8) {
      this.disconnect();
      this.callbacks.onStatusChange('disconnected');
      return;
    }

    const sameTarget =
      this.relayUrl === normalizedRelay &&
      this.accountKey === cleanKey &&
      this.deviceName === cleanName &&
      !this.intentionalClose &&
      (this.ws?.readyState === WebSocket.OPEN || this.ws?.readyState === WebSocket.CONNECTING);

    if (sameTarget) return;

    this.relayUrl = normalizedRelay;
    this.accountKey = cleanKey;
    this.deviceName = cleanName;
    this.intentionalClose = false;
    this.reconnectAttempt = 0;
    this.openSocket();
  }

  public disconnect(): void {
    this.intentionalClose = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.lastStateSignature = '';
    this.callbacks.onRoster([]);
    this.callbacks.onStatusChange('disconnected');
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private openSocket(): void {
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    const qs = new URLSearchParams({
      accountKey: this.accountKey,
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      platform: 'windows',
    });
    const url = `${this.relayUrl}/connect?${qs.toString()}`;

    this.callbacks.onStatusChange('connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open WebSocket connection.';
      this.callbacks.onStatusChange('error', msg);
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.reconnectAttempt = 0;
      this.lastStateSignature = '';
      this.callbacks.onStatusChange('connected');
      this.pingTimer = window.setInterval(() => {
        this.sendJson({ type: 'ping' });
      }, 25_000);
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket || typeof event.data !== 'string') return;
      this.handleMessage(event.data);
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      this.callbacks.onStatusChange('error', 'Unable to reach Cadence Connect relay.');
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.clearTimers();
      this.ws = null;
      if (this.intentionalClose) return;
      this.callbacks.onRoster([]);
      if (event.code === 1008) {
        this.callbacks.onStatusChange('error', 'Relay rejected session key.');
        return;
      }
      this.callbacks.onStatusChange('connecting');
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.intentionalClose || typeof window === 'undefined') return;
    const delayMs = Math.min(15_000, 1200 * Math.pow(1.7, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.intentionalClose && this.accountKey && this.relayUrl) {
        this.openSocket();
      }
    }, Math.round(delayMs));
  }

  private handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    if (type === 'pong') return;

    if (type === 'roster' && Array.isArray(msg.devices)) {
      const remoteDevices: ConnectDevice[] = [];
      for (const rawDev of msg.devices) {
        if (!rawDev || typeof rawDev !== 'object') continue;
        const d = rawDev as Record<string, unknown>;
        const deviceId = typeof d.deviceId === 'string' ? d.deviceId : '';
        if (!deviceId || deviceId === this.deviceId) continue;
        remoteDevices.push({
          deviceId,
          deviceName: typeof d.deviceName === 'string' && d.deviceName ? d.deviceName : 'Cadence Device',
          platform: typeof d.platform === 'string' && d.platform ? d.platform : 'unknown',
          isCurrentDevice: false,
          isOnline: true,
          isActiveTarget: false,
          isPlaying: Boolean(d.isPlaying),
          trackTitle: typeof d.trackTitle === 'string' ? d.trackTitle : undefined,
          trackArtist: typeof d.trackArtist === 'string' ? d.trackArtist : undefined,
          trackId: typeof d.trackId === 'string' ? d.trackId : undefined,
          positionMs: typeof d.positionMs === 'number' ? d.positionMs : undefined,
        });
      }
      this.callbacks.onRoster(remoteDevices);
      return;
    }

    if (type === 'handoff' && msg.state && typeof msg.state === 'object') {
      const state = msg.state as Record<string, unknown>;
      const rawQueue = Array.isArray(state.queue) ? state.queue : [];
      const queue = rawQueue
        .map((t) => normalizeConnectTrack(t))
        .filter((t): t is Track => Boolean(t));
      const fallbackCurrent = normalizeConnectTrack(state.currentTrack);
      const finalQueue = queue.length > 0 ? queue : fallbackCurrent ? [fallbackCurrent] : [];
      if (finalQueue.length === 0) return;

      const rawIdx = typeof state.queueIndex === 'number' && Number.isFinite(state.queueIndex)
        ? Math.floor(state.queueIndex)
        : 0;
      const queueIndex = Math.max(0, Math.min(rawIdx, finalQueue.length - 1));
      const positionMs =
        typeof state.positionMs === 'number' && Number.isFinite(state.positionMs)
          ? Math.max(0, Math.floor(state.positionMs))
          : 0;

      this.callbacks.onHandoff({
        fromDeviceId: typeof msg.fromDeviceId === 'string' ? msg.fromDeviceId : '',
        fromDeviceName:
          typeof msg.fromDeviceName === 'string' && msg.fromDeviceName
            ? msg.fromDeviceName
            : 'Cadence Device',
        queue: finalQueue,
        queueIndex,
        positionMs,
        isPlaying: Boolean(state.isPlaying),
        queueSourceLabel:
          typeof state.queueSourceLabel === 'string' ? state.queueSourceLabel : 'Cadence Connect',
      });
      return;
    }

    if (type === 'remote_command' && typeof msg.command === 'string') {
      const cmd = msg.command as ConnectRemoteCommand;
      if (
        cmd === 'play' ||
        cmd === 'pause' ||
        cmd === 'toggle' ||
        cmd === 'toggle_play' ||
        cmd === 'next' ||
        cmd === 'prev' ||
        cmd === 'seek'
      ) {
        const positionMs =
          typeof msg.positionMs === 'number' && Number.isFinite(msg.positionMs)
            ? Math.max(0, Math.floor(msg.positionMs))
            : undefined;
        this.callbacks.onRemoteCommand(
          typeof msg.fromDeviceId === 'string' ? msg.fromDeviceId : '',
          cmd,
          positionMs,
        );
      }
    }
  }

  private sendJson(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  public sendStateUpdate(state: {
    isPlaying: boolean;
    positionMs: number;
    currentTrack: Track | null;
  }): void {
    const signature = `${state.isPlaying ? 1 : 0}|${state.currentTrack?.id || ''}|${Math.floor(state.positionMs / 4000)}`;
    if (signature === this.lastStateSignature) return;
    if (
      !this.sendJson({
        type: 'state_update',
        isPlaying: state.isPlaying,
        positionMs: Math.max(0, Math.floor(state.positionMs)),
        trackTitle: state.currentTrack?.title,
        trackArtist: state.currentTrack?.artist,
        trackId: state.currentTrack && !state.currentTrack.isLocal ? state.currentTrack.id : undefined,
      })
    ) {
      return;
    }
    this.lastStateSignature = signature;
  }

  public sendHandoff(
    targetDeviceId: string,
    payload: {
      queue: Track[];
      queueIndex: number;
      positionMs: number;
      isPlaying: boolean;
      queueSourceLabel?: string;
    },
  ): boolean {
    const transferable = payload.queue.filter((t) => !t.isLocal).slice(0, 50);
    if (transferable.length === 0) return false;
    const safeIdx = Math.max(0, Math.min(payload.queueIndex, transferable.length - 1));
    const current = transferable[safeIdx];
    return this.sendJson({
      type: 'handoff',
      targetDeviceId,
      state: {
        currentTrack: serializeConnectTrack(current),
        queue: transferable.map(serializeConnectTrack),
        queueIndex: safeIdx,
        positionMs: Math.max(0, Math.floor(payload.positionMs)),
        isPlaying: payload.isPlaying,
        queueSourceLabel: payload.queueSourceLabel || 'Cadence for Windows',
      },
    });
  }

  public sendRemoteCommand(
    targetDeviceId: string,
    command: ConnectRemoteCommand,
    positionMs?: number,
  ): boolean {
    const msg: Record<string, unknown> = {
      type: 'remote_command',
      targetDeviceId,
      command,
    };
    if (typeof positionMs === 'number' && Number.isFinite(positionMs)) {
      msg.positionMs = Math.max(0, Math.floor(positionMs));
    }
    return this.sendJson(msg);
  }
}

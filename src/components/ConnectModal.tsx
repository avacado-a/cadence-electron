import { useState } from 'react';
import {
  Check,
  Laptop,
  LogIn,
  Monitor,
  Play,
  Send,
  SkipBack,
  SkipForward,
  Smartphone,
  Speaker,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { ConnectDevice } from '../models/cadence';
import type { ConnectStatus } from '../network/cadenceConnectClient';

interface ConnectModalProps {
  devices: ConnectDevice[];
  status: ConnectStatus;
  errorMessage?: string;
  relayUrl: string;
  roomFingerprint: string;
  roomIdentityLabel: string;
  roomCode: string;
  isSignedIn: boolean;
  queueCount: number;
  activeTargetDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onSendQueue: (deviceId: string) => void;
  onSendRemoteCommand: (
    targetDeviceId: string,
    command: 'toggle_play' | 'next' | 'prev',
  ) => void;
  onApplyRoomCode: (code: string) => void;
  onOpenSignIn: () => void;
  onClose: () => void;
}

export function ConnectModal({
  devices,
  status,
  errorMessage,
  relayUrl,
  roomFingerprint,
  roomIdentityLabel,
  roomCode,
  isSignedIn,
  queueCount,
  activeTargetDeviceId,
  onSelectDevice,
  onSendQueue,
  onSendRemoteCommand,
  onApplyRoomCode,
  onOpenSignIn,
  onClose,
}: ConnectModalProps) {
  const [draftCode, setDraftCode] = useState(roomCode);

  const getIcon = (platform: string) => {
    switch (platform.toLowerCase()) {
      case 'windows':
        return Monitor;
      case 'macos':
        return Laptop;
      case 'android':
      case 'ios':
        return Smartphone;
      default:
        return Speaker;
    }
  };

  const remoteDevices = devices.filter((d) => !d.isCurrentDevice);
  const selectedRemote = remoteDevices.find((d) => d.deviceId === activeTargetDeviceId) ?? null;

  const statusMeta =
    status === 'connected'
      ? { label: 'Live Relay Connected', dot: 'bg-emerald-400', text: 'text-emerald-300' }
      : status === 'connecting'
        ? { label: 'Connecting to Relay...', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-300' }
        : status === 'error'
          ? { label: 'Relay Error', dot: 'bg-rose-400', text: 'text-rose-300' }
          : { label: 'Not Connected', dot: 'bg-white/30', text: 'text-white/55' };

  const handleRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApplyRoomCode(draftCode.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cadence Connect Devices"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#16161C] border border-white/12 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-base font-bold text-white">Cadence Connect</h2>
            <p className="text-xs text-white/55 mt-0.5">
              Real-time queue handoff &amp; remote control across your devices
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cadence Connect"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Relay Connection Status */}
        <div className="px-5 py-3 bg-white/[0.025] border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dot}`} />
            <span className={`text-xs font-semibold truncate ${statusMeta.text}`}>
              {statusMeta.label}
            </span>
          </div>
          {roomFingerprint ? (
            <span className="font-mono text-[11px] text-white/55 shrink-0">
              Room {roomFingerprint.slice(0, 8)}
            </span>
          ) : (
            <span className="text-[11px] text-white/40 shrink-0">No room joined</span>
          )}
        </div>

        {errorMessage && (
          <div className="px-5 py-2.5 bg-rose-500/12 border-b border-rose-500/25 text-xs text-rose-200">
            {errorMessage}
          </div>
        )}

        {/* Account / Manual Room Code Pairing */}
        {!isSignedIn && (
          <div className="px-5 py-3.5 border-b border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-white/65">
                Sign in with Google to auto-pair with Mac, iOS &amp; Android — or enter a shared Room Code:
              </span>
              <button
                type="button"
                onClick={onOpenSignIn}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white text-black hover:bg-white/90 text-[11px] font-bold shrink-0"
              >
                <LogIn className="w-3 h-3" />
                <span>Sign In</span>
              </button>
            </div>
            <form onSubmit={handleRoomSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={draftCode}
                onChange={(e) => setDraftCode(e.target.value)}
                placeholder="Shared room code (e.g. studio-pc-phone)"
                aria-label="Cadence Connect Room Code"
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#1F1F26] border border-white/12 text-xs text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white shrink-0"
              >
                Join
              </button>
              {roomCode.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftCode('');
                    onApplyRoomCode('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-semibold text-white/85 shrink-0"
                >
                  Leave
                </button>
              )}
            </form>
          </div>
        )}

        {isSignedIn && roomIdentityLabel && (
          <div className="px-5 py-2 border-b border-white/[0.06] text-[11px] text-white/55">
            Paired via Google account: <span className="text-white/80 font-medium">{roomIdentityLabel}</span>
          </div>
        )}

        {/* Real Online Device Roster */}
        <div className="p-3 space-y-1.5 max-h-72 overflow-y-auto" data-testid="connect-device-list">
          {devices.map((device) => {
            const Icon = getIcon(device.platform);
            const subtitle = device.isCurrentDevice
              ? 'This Windows PC'
              : device.trackTitle
                ? `${device.isPlaying ? 'Playing' : 'Paused'}: ${device.trackTitle}${device.trackArtist ? ` — ${device.trackArtist}` : ''}`
                : `${device.platform.toUpperCase()} · Online`;
            return (
              <div
                key={device.deviceId}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
                  device.isActiveTarget
                    ? 'bg-[#8C7AFF]/16 border border-[#8C7AFF]/45'
                    : 'bg-white/[0.03] border border-transparent hover:bg-white/[0.07]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectDevice(device.deviceId)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-none"
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      device.isActiveTarget
                        ? 'bg-[#8C7AFF]/25 text-[#87EDFF]'
                        : 'bg-white/[0.06] text-white/70'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {device.deviceName}
                    </div>
                    <div className="text-xs text-white/55 truncate">{subtitle}</div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!device.isCurrentDevice && queueCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onSendQueue(device.deviceId)}
                      title={`Hand off ${queueCount} tracks to ${device.deviceName}`}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] font-semibold text-white flex items-center gap-1 transition-colors"
                    >
                      <Send className="w-3 h-3" />
                      <span>Send Queue</span>
                    </button>
                  )}
                  {device.isActiveTarget && (
                    <Check className="w-4 h-4 text-[#87EDFF] shrink-0" aria-hidden="true" />
                  )}
                </div>
              </div>
            );
          })}

          {remoteDevices.length === 0 && (
            <div className="px-4 py-6 rounded-xl bg-white/[0.02] border border-dashed border-white/10 text-center space-y-1.5">
              {status === 'connected' ? (
                <Wifi className="w-5 h-5 text-emerald-400/80 mx-auto" />
              ) : (
                <WifiOff className="w-5 h-5 text-white/40 mx-auto" />
              )}
              <div className="text-xs font-semibold text-white/80">
                {status === 'connected'
                  ? 'No other Cadence devices are online in this room yet'
                  : 'Connect to discover your other Cadence devices'}
              </div>
              <p className="text-[11px] text-white/45 leading-relaxed">
                {status === 'connected'
                  ? 'Open Cadence on macOS, iOS, Android, or another Windows window signed into the same account or room code.'
                  : 'Sign in with Google or join a room code above to sync live with the relay server.'}
              </p>
            </div>
          )}
        </div>

        {selectedRemote && (
          <div className="px-5 py-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-xs text-white/65 truncate">
              Control {selectedRemote.deviceName}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onSendRemoteCommand(selectedRemote.deviceId, 'prev')}
                aria-label="Remote Previous Track"
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/14 flex items-center justify-center text-white"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSendRemoteCommand(selectedRemote.deviceId, 'toggle_play')}
                aria-label="Remote Play or Pause"
                className="w-8 h-8 rounded-lg bg-[#8C7AFF]/30 hover:bg-[#8C7AFF]/45 flex items-center justify-center text-white"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => onSendRemoteCommand(selectedRemote.deviceId, 'next')}
                aria-label="Remote Next Track"
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/14 flex items-center justify-center text-white"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="px-5 py-3 border-t border-white/[0.06] text-[11px] text-white/45 truncate">
          Relay: {relayUrl}
        </div>
      </div>
    </div>
  );
}

interface CreatePlaylistModalProps {
  onCreate: (title: string, subtitle: string) => void;
  onClose: () => void;
}

export function CreatePlaylistModal({ onCreate, onClose }: CreatePlaylistModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a playlist name to continue.');
      return;
    }
    onCreate(cleanTitle, subtitle.trim() || 'Custom Windows Desktop Playlist');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create New Playlist"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-[#16161C] border border-white/12 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="font-display text-base font-bold text-white">New Playlist</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel playlist creation"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="playlist-title-input" className="block text-xs font-medium text-white/75 mb-1.5">
              Playlist Name
            </label>
            <input
              id="playlist-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Late Night Studio Mix"
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#1F1F26] border border-white/12 text-sm text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
            />
            {error && <p className="mt-1.5 text-xs text-rose-400">{error}</p>}
          </div>

          <div>
            <label htmlFor="playlist-desc-input" className="block text-xs font-medium text-white/75 mb-1.5">
              Description (optional)
            </label>
            <input
              id="playlist-desc-input"
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Mood, genre, or notes"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#1F1F26] border border-white/12 text-sm text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-white/70 hover:text-white hover:bg-white/8 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white transition-colors"
          >
            Create Playlist
          </button>
        </div>
      </form>
    </div>
  );
}

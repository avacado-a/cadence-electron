import { useState } from 'react';
import { Check, Laptop, Monitor, Play, Send, SkipBack, SkipForward, Smartphone, Speaker, X } from 'lucide-react';
import type { ConnectDevice } from '../models/cadence';

interface ConnectModalProps {
  devices: ConnectDevice[];
  relayUrl?: string;
  queueCount?: number;
  onSelectDevice: (deviceId: string) => void;
  onSendQueue?: (deviceId: string) => void;
  onSendRemoteCommand?: (command: 'toggle-play' | 'next' | 'previous') => void;
  onClose: () => void;
}

export function ConnectModal({
  devices,
  relayUrl,
  queueCount = 0,
  onSelectDevice,
  onSendQueue,
  onSendRemoteCommand,
  onClose,
}: ConnectModalProps) {
  const getIcon = (platform: ConnectDevice['platform']) => {
    switch (platform) {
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
              Hand off your queue and control playback across Windows, macOS, and Android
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

        <div className="p-3 space-y-1.5" data-testid="connect-device-list">
          {devices.map((device) => {
            const Icon = getIcon(device.platform);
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
                    <div className="text-xs text-white/55">
                      {device.isCurrentDevice ? 'This Windows PC' : device.platform.toUpperCase()}{' '}
                      · {device.isActiveTarget ? 'Active Output' : 'Available'}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onSendQueue && !device.isCurrentDevice && queueCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onSendQueue(device.deviceId)}
                      title={`Send ${queueCount} tracks to ${device.deviceName}`}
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
        </div>

        {onSendRemoteCommand && (
          <div className="px-5 py-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-xs text-white/60">Remote Controls</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSendRemoteCommand('previous')}
                aria-label="Remote Previous Track"
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/14 flex items-center justify-center text-white"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSendRemoteCommand('toggle-play')}
                aria-label="Remote Play or Pause"
                className="w-8 h-8 rounded-lg bg-[#8C7AFF]/30 hover:bg-[#8C7AFF]/45 flex items-center justify-center text-white"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => onSendRemoteCommand('next')}
                aria-label="Remote Next Track"
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/14 flex items-center justify-center text-white"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="px-5 py-3 border-t border-white/[0.06] text-[11px] text-white/45 truncate">
          Relay: {relayUrl || 'wss://cadence-connect.sidhparikh.workers.dev'} · Local multi-window sync active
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

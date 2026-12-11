import {
  Activity,
  Heart,
  ListMusic,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Speaker,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Artwork } from './CadenceLogo';
import type { PlayerSubTab, RepeatMode, SponsorCategory, Track } from '../models/cadence';
import { formatMs } from '../utils/cadenceLogic';

interface BottomPlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isLiked: boolean;
  rightPanelTab: PlayerSubTab | null;
  connectedDevicesCount: number;
  activeAccent: string;
  sponsorBlockEnabled: boolean;
  sponsorBlockCategories: SponsorCategory[];
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (ms: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: () => void;
  onToggleRightPanel: (tab: PlayerSubTab) => void;
  onOpenStage: () => void;
  onOpenConnect: () => void;
  onOpenEqSettings: () => void;
}

export function BottomPlayerBar({
  track,
  isPlaying,
  positionMs,
  durationMs,
  volume,
  shuffle,
  repeatMode,
  isLiked,
  rightPanelTab,
  connectedDevicesCount,
  activeAccent,
  sponsorBlockEnabled,
  sponsorBlockCategories,
  onTogglePlay,
  onPrevious,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onToggleRightPanel,
  onOpenStage,
  onOpenConnect,
  onOpenEqSettings,
}: BottomPlayerBarProps) {
  const safeDuration = Math.max(1, durationMs);
  const progressPct = Math.min(100, (positionMs / safeDuration) * 100);
  const enabledSet = new Set(sponsorBlockCategories);
  const visibleSponsorSegments =
    sponsorBlockEnabled && track?.sponsorSegments
      ? track.sponsorSegments.filter((seg) => enabledSet.has(seg.category))
      : [];

  return (
    <footer
      aria-label="Playback Controls"
      className="h-[82px] px-4 bg-[#09090D] border-t border-white/[0.06] flex items-center justify-between gap-4 shrink-0 select-none"
    >
      {/* Left: Track Info */}
      <div className="flex items-center gap-2.5 w-[180px] sm:w-[220px] lg:w-[270px] min-w-0 shrink-0">
        {track ? (
          <>
            <button
              type="button"
              onClick={() => onToggleRightPanel('player')}
              aria-label={`Inspect ${track.title}`}
              className="group relative shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
            >
              <Artwork
                src={track.artworkUrl}
                alt={track.title}
                accentColor={track.accentColor}
                className="w-11 h-11 sm:w-12 sm:h-12"
                roundedClass="rounded-lg"
              />
            </button>
            <div className="min-w-0 flex-1">
              <div
                data-testid="now-playing-title"
                className="text-sm font-semibold text-white truncate"
              >
                {track.title}
              </div>
              <div className="text-xs text-white/60 truncate">
                {track.artist}
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleLike}
              aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                isLiked ? 'text-[#8C7AFF]' : 'text-white/55 hover:text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#8C7AFF]' : ''}`} />
            </button>
          </>
        ) : (
          <div className="text-xs text-white/45">Select any song to play</div>
        )}
      </div>

      {/* Center: Transport + Scrubber with SponsorBlock segment markers */}
      <div className="flex-1 max-w-[520px] flex flex-col items-center gap-1.5 min-w-0">
        <div className="flex items-center gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Toggle Shuffle"
            aria-pressed={shuffle}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
              shuffle ? 'text-[#8C7AFF]' : 'text-white/60 hover:text-white'
            }`}
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onPrevious}
            aria-label="Previous Track"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause Playback' : 'Play Playback'}
            className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next Track"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat mode: ${repeatMode}`}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
              repeatMode !== 'off' ? 'text-[#8C7AFF]' : 'text-white/60 hover:text-white'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-4 h-4" />
            ) : (
              <Repeat className="w-4 h-4" />
            )}
          </button>
        </div>

        <div className="w-full flex items-center gap-2">
          <span
            data-testid="playback-position"
            className="font-mono tabular-nums text-[11px] text-white/55 w-9 text-right shrink-0"
          >
            {formatMs(positionMs)}
          </span>

          <div className="relative flex-1 h-4 flex items-center">
            <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden relative">
              {visibleSponsorSegments.map((seg, i) => {
                const left = (seg.startMs / safeDuration) * 100;
                const width = Math.max(1.2, ((seg.endMs - seg.startMs) / safeDuration) * 100);
                return (
                  <div
                    key={i}
                    title={`SponsorBlock: ${seg.label}`}
                    className="absolute top-0 bottom-0 bg-emerald-400/75"
                    style={{ left: `${left}%`, width: `${width}%` }}
                  />
                );
              })}
              <div
                className="h-full rounded-full transition-[width] duration-100"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: '#FFFFFF',
                }}
              />
            </div>

            <input
              type="range"
              min={0}
              max={safeDuration}
              value={Math.min(positionMs, safeDuration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Seek timeline"
              className="cadence-range absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus-visible:opacity-100"
            />
          </div>

          <span className="font-mono tabular-nums text-[11px] text-white/55 w-9 text-left shrink-0">
            {formatMs(durationMs)}
          </span>
        </div>
      </div>

      {/* Right: Stage Mode, Pulse, Lyrics, Queue, EQ, Cadence Connect, Volume (Always visible!) */}
      <div className="flex items-center justify-end gap-1 shrink-0">
        <button
          type="button"
          onClick={onOpenStage}
          aria-label="Open Kinetic Stage Mode"
          title="Kinetic Stage Mode"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/75 hover:text-white hover:bg-white/8 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onToggleRightPanel('pulse')}
          aria-label="Toggle Pulse Visualizer Panel"
          aria-pressed={rightPanelTab === 'pulse'}
          title="Pulse Visualizer"
          style={rightPanelTab === 'pulse' ? { color: activeAccent } : undefined}
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            rightPanelTab === 'pulse'
              ? 'bg-white/10'
              : 'text-white/70 hover:text-white hover:bg-white/8'
          }`}
        >
          <Activity className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onToggleRightPanel('lyrics')}
          aria-label="Toggle Lyrics Panel"
          aria-pressed={rightPanelTab === 'lyrics'}
          title="Synced Lyrics"
          style={rightPanelTab === 'lyrics' ? { color: activeAccent } : undefined}
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            rightPanelTab === 'lyrics'
              ? 'bg-white/10'
              : 'text-white/70 hover:text-white hover:bg-white/8'
          }`}
        >
          <Mic2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onToggleRightPanel('upNext')}
          aria-label="Toggle Up Next Queue Panel"
          aria-pressed={rightPanelTab === 'upNext'}
          title="Up Next Queue"
          style={rightPanelTab === 'upNext' ? { color: activeAccent } : undefined}
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            rightPanelTab === 'upNext'
              ? 'bg-white/10'
              : 'text-white/70 hover:text-white hover:bg-white/8'
          }`}
        >
          <ListMusic className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenEqSettings}
          aria-label="Open 10-Band Equalizer"
          title="10-Band Equalizer"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/8 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenConnect}
          aria-label="Open Cadence Connect Devices"
          title="Cadence Connect"
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            connectedDevicesCount > 1
              ? 'text-[#87EDFF] hover:bg-white/8'
              : 'text-white/70 hover:text-white hover:bg-white/8'
          }`}
        >
          <Speaker className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 pl-0.5">
          <button
            type="button"
            onClick={() => onVolumeChange(volume > 0 ? 0 : 0.82)}
            aria-label={volume === 0 ? 'Unmute Audio' : 'Mute Audio'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-white/70 hover:text-white transition-colors"
          >
            {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <div className="hidden sm:flex relative w-16 lg:w-20 h-4 items-center">
            <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-white rounded-full"
                style={{ width: `${Math.round(volume * 100)}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Master Volume"
              className="cadence-range absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus-visible:opacity-100"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}

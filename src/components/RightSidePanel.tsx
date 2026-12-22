import {
  ArrowDown,
  ArrowUp,
  Languages,
  Loader2,
  Maximize2,
  Music,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { Artwork } from './CadenceLogo';
import { PulseHaloCanvas } from './PulseHaloCanvas';
import type { CadenceWebAudioEngine } from '../audio/cadenceAudioEngine';
import type { CadenceSettings, PlayerSubTab, Track } from '../models/cadence';
import { formatMs, getActiveLyricIndex, getActiveWordIndex } from '../utils/cadenceLogic';

interface RightSidePanelProps {
  activeTab: PlayerSubTab;
  onSelectTab: (tab: PlayerSubTab) => void;
  onClose: () => void;
  onOpenStage: () => void;
  currentTrack: Track | null;
  queue: Track[];
  currentQueueIndex: number;
  relatedTracks: Track[];
  isPlaying: boolean;
  positionMs: number;
  settings: CadenceSettings;
  engine: CadenceWebAudioEngine;
  activeAccent: string;
  isStageOpen?: boolean;
  lyricsLoading?: boolean;
  lyricsSource?: string;
  showVideoPreview?: boolean;
  onToggleVideoPreview?: () => void;
  onPlayTrack: (track: Track) => void;
  onPlayQueueIndex: (idx: number) => void;
  onReorderQueue: (from: number, to: number) => void;
  onRemoveFromQueue: (idx: number) => void;
  onAddToQueue: (track: Track) => void;
  onSeek: (ms: number) => void;
  onUpdateSettings: (patch: Partial<CadenceSettings>) => void;
}

const TABS: { id: PlayerSubTab; label: string }[] = [
  { id: 'player', label: 'Player' },
  { id: 'upNext', label: 'Up Next' },
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'related', label: 'Related' },
];

export function RightSidePanel({
  activeTab,
  onSelectTab,
  onClose,
  onOpenStage,
  currentTrack,
  queue,
  currentQueueIndex,
  relatedTracks,
  isPlaying,
  positionMs,
  settings,
  engine,
  activeAccent,
  isStageOpen = false,
  lyricsLoading = false,
  lyricsSource = '',
  showVideoPreview = false,
  onToggleVideoPreview,
  onPlayTrack,
  onPlayQueueIndex,
  onReorderQueue,
  onRemoveFromQueue,
  onAddToQueue,
  onSeek,
  onUpdateSettings,
}: RightSidePanelProps) {
  const accentPrimary =
    settings.themeAccentMode === 'dynamic' && currentTrack
      ? currentTrack.accentColor
      : '#8C7AFF';
  const accentSecondary =
    settings.themeAccentMode === 'dynamic' && currentTrack
      ? currentTrack.secondaryAccent
      : '#87EDFF';

  const lyrics = currentTrack?.lyrics ?? [];
  const activeLyricIdx = getActiveLyricIndex(lyrics, positionMs);
  const hasBilingualLyrics = lyrics.some((l) => Boolean(l.romanized || l.translated));

  return (
    <aside
      aria-label="Now Playing Side Panel"
      className="relative w-[328px] shrink-0 min-h-0 rounded-xl bg-[#121216] border border-white/[0.08] flex flex-col overflow-hidden"
    >
      {settings.animatedNowPlayingGradient && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-56"
          style={{
            background: `radial-gradient(ellipse 90% 85% at 50% -10%, ${accentPrimary}2E 0%, transparent 75%)`,
          }}
        />
      )}
      {/* Header */}
      <div className="relative z-10 flex items-center justify-between px-3.5 pt-3 pb-2 shrink-0">
        <span className="text-xs font-semibold text-white/75 tracking-wide">
          Now Playing
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenStage}
            aria-label="Launch Kinetic Stage"
            title="Launch Kinetic Stage"
            className="w-7 h-7 rounded-md flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Side Panel"
            className="w-7 h-7 rounded-md flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Now Playing Views"
        className="relative z-10 mx-3 mb-2 p-1 rounded-lg bg-black/35 border border-white/[0.06] grid grid-cols-5 gap-0.5 shrink-0"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSelectTab(tab.id)}
              className={`py-1.5 px-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                selected
                  ? 'bg-white/14 text-white font-semibold'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3.5 pb-4">
        {!currentTrack ? (
          <div className="h-full flex items-center justify-center text-center text-xs text-white/50 px-6">
            Play any song to inspect artwork, synced lyrics, queue, or the live Pulse Halo visualizer.
          </div>
        ) : activeTab === 'player' ? (
          <div className="flex flex-col items-center pt-2 text-center">
            <Artwork
              src={currentTrack.artworkUrl}
              alt={currentTrack.title}
              accentColor={accentPrimary}
              className="w-[248px] h-[248px] shadow-2xl"
              roundedClass="rounded-2xl"
            />
            <h3 className="mt-4 font-display text-lg font-bold text-white leading-snug">
              {currentTrack.title}
            </h3>
            <p className="mt-1 text-sm text-white/65">{currentTrack.artist}</p>
            <p className="mt-1 text-xs text-white/45 font-mono tabular-nums">
              {currentTrack.album} · {currentTrack.year} · {currentTrack.codec}{' '}
              {currentTrack.bitrateKbps} kbps
            </p>

            {/* Quick DSP summary */}
            <div className="mt-5 w-full rounded-xl bg-black/30 border border-white/[0.06] p-3 text-left space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/55">10-Band Equalizer</span>
                <span className="font-medium text-white">
                  {settings.eqEnabled ? settings.eqPreset : 'Bypassed'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/55">Loudness Normalization</span>
                <span className="font-medium text-white">
                  {settings.loudnessNormalization ? 'Active' : 'Off'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/55">SponsorBlock Skip</span>
                <span className="font-medium text-white">
                  {settings.sponsorBlockEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              {currentTrack.sponsorSegments && currentTrack.sponsorSegments.length > 0 && (
                <div className="pt-1 border-t border-white/[0.06] text-[11px] text-emerald-300/85">
                  {currentTrack.sponsorSegments.length} non-music segment
                  {currentTrack.sponsorSegments.length > 1 ? 's' : ''} mapped on timeline
                </div>
              )}
            </div>

            {onToggleVideoPreview && !currentTrack.localFileUrl && (
              <div
                role="group"
                aria-label="Playback Surface Mode"
                className="mt-3 mb-1 inline-flex items-center p-0.5 rounded-full bg-white/[0.08] border border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => showVideoPreview && onToggleVideoPreview()}
                  aria-pressed={!showVideoPreview}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                    !showVideoPreview
                      ? 'bg-white text-black'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Music className="w-3 h-3" />
                  <span>Song</span>
                </button>
                <button
                  type="button"
                  onClick={() => !showVideoPreview && onToggleVideoPreview()}
                  aria-pressed={showVideoPreview}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                    showVideoPreview
                      ? 'bg-white text-black'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Video className="w-3 h-3" />
                  <span>Video</span>
                </button>
              </div>
            )}

            <div className="mt-4 w-full flex flex-col gap-2">
              <button
                type="button"
                onClick={onOpenStage}
                className="w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" style={{ color: activeAccent }} />
                <span>Open Fullscreen Kinetic Stage</span>
              </button>
            </div>
          </div>
        ) : activeTab === 'upNext' ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs text-white/55 pb-1">
              <span>Queue · {queue.length} tracks</span>
              <span className="font-mono tabular-nums">
                {settings.endlessRadioEnabled ? 'Endless Radio On' : 'Manual Queue'}
              </span>
            </div>

            {queue.length === 0 ? (
              <div className="py-12 text-center text-xs text-white/50">
                Your queue is empty. Add songs from Home or Search.
              </div>
            ) : (
              <div className="space-y-1" data-testid="queue-list">
                {queue.map((item, idx) => {
                  const isCurrent = idx === currentQueueIndex;
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className={`group flex items-center gap-2 p-1.5 rounded-lg transition-colors ${
                        isCurrent ? 'bg-white/12' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayQueueIndex(idx)}
                        aria-label={`Play ${item.title} from queue`}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <Artwork
                          src={item.artworkUrl}
                          alt={item.title}
                          accentColor={item.accentColor}
                          className="w-9 h-9"
                          roundedClass="rounded-md"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-xs font-semibold truncate"
                            style={{ color: isCurrent ? activeAccent : '#FFFFFF' }}
                          >
                            {item.title}
                          </div>
                          <div className="text-[11px] text-white/55 truncate">
                            {item.artist} · {formatMs(item.durationMs)}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderQueue(idx, idx - 1)}
                          aria-label={`Move ${item.title} up in queue`}
                          className="w-6 h-6 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onReorderQueue(idx, idx + 1)}
                          aria-label={`Move ${item.title} down in queue`}
                          className="w-6 h-6 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={queue.length <= 1}
                          onClick={() => onRemoveFromQueue(idx)}
                          aria-label={`Remove ${item.title} from queue`}
                          className="w-6 h-6 rounded flex items-center justify-center text-white/55 hover:text-rose-400 hover:bg-white/10 disabled:opacity-25"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'lyrics' ? (
          <div className="flex flex-col gap-3 pt-1">
            {hasBilingualLyrics && (
              <div className="flex items-center gap-2 pb-1 border-b border-white/[0.06]">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ showRomanization: !settings.showRomanization })
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    settings.showRomanization
                      ? 'bg-white/14 text-white'
                      : 'bg-white/[0.05] text-white/55 hover:text-white'
                  }`}
                >
                  <Languages className="w-3 h-3" />
                  <span>Romanize</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ autoTranslateLyrics: !settings.autoTranslateLyrics })
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    settings.autoTranslateLyrics
                      ? 'bg-white/14 text-white'
                      : 'bg-white/[0.05] text-white/55 hover:text-white'
                  }`}
                >
                  Translate EN
                </button>
              </div>
            )}

            {lyricsSource && lyrics.length > 0 && (
              <div className="text-[11px] text-white/45 font-mono truncate px-1">
                Source · {lyricsSource}
              </div>
            )}

            {lyricsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-center text-xs text-white/60">
                <Loader2 className="w-5 h-5 animate-spin text-[#8C7AFF]" />
                <span>Fetching synced lyrics for {currentTrack.title}...</span>
              </div>
            ) : lyrics.length === 0 ? (
              <div className="py-12 text-center text-xs text-white/50">
                No synced lyrics found for &ldquo;{currentTrack.title}&rdquo;.
              </div>
            ) : (
              <div className="space-y-3" data-testid="synced-lyrics-list">
                {lyrics.map((line, idx) => {
                  const isActive = idx === activeLyricIdx;
                  const activeWord = isActive ? getActiveWordIndex(line, positionMs) : -1;
                  return (
                    <button
                      key={`${line.startMs}-${idx}`}
                      type="button"
                      onClick={() => onSeek(line.startMs)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                        isActive
                          ? 'bg-white/[0.09] text-white'
                          : 'text-white/45 hover:text-white/80 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div
                        className="font-display font-semibold leading-snug"
                        style={{ fontSize: `${Math.round(15 * settings.lyricsFontScale)}px` }}
                      >
                        {isActive && line.words && line.words.length > 0 ? (
                          line.words.map((w, wIdx) => (
                            <span
                              key={wIdx}
                              className="transition-colors duration-150"
                              style={{
                                color: wIdx <= activeWord ? '#FFFFFF' : 'rgba(255,255,255,0.48)',
                              }}
                            >
                              {w.text}{' '}
                            </span>
                          ))
                        ) : (
                          line.text
                        )}
                      </div>
                      {settings.showRomanization && line.romanized && (
                        <div className="mt-1 text-xs text-[#87EDFF]/80">{line.romanized}</div>
                      )}
                      {settings.autoTranslateLyrics && line.translated && (
                        <div className="mt-0.5 text-xs text-white/65 italic">
                          {line.translated}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'pulse' ? (
          <div className="flex flex-col h-full pt-1">
            <div className="relative w-full h-[300px] rounded-xl overflow-hidden bg-[#0B0B10] border border-white/[0.06]">
              <PulseHaloCanvas
                engine={engine}
                isPlaying={isPlaying}
                primaryColor={accentPrimary}
                accentColor={accentSecondary}
                showHaloRing={true}
                paused={isStageOpen}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <Artwork
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  accentColor={accentPrimary}
                  className="w-20 h-20 shadow-xl ring-2 ring-white/20"
                  roundedClass="rounded-full"
                />
              </div>
            </div>

            <div className="mt-4 text-center">
              <div className="text-sm font-semibold text-white truncate">
                {currentTrack.title}
              </div>
              <div className="text-xs text-white/55 mt-0.5">
                {currentTrack.artist} · 32-Band Real-Time FFT Halo
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenStage}
              className="mt-4 w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
            >
              Expand to Kinetic Stage
            </button>
          </div>
        ) : (
          <div className="space-y-1.5 pt-1">
            <div className="text-xs text-white/55 pb-1">
              Similar mood & tempo to {currentTrack.title}
            </div>
            {relatedTracks.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
              >
                <Artwork
                  src={item.artworkUrl}
                  alt={item.title}
                  accentColor={item.accentColor}
                  className="w-10 h-10"
                  roundedClass="rounded-md"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                  <div className="text-[11px] text-white/55 truncate">
                    {item.artist} · {formatMs(item.durationMs)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayTrack(item)}
                  aria-label={`Play ${item.title}`}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddToQueue(item)}
                  aria-label={`Add ${item.title} to Queue`}
                  className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-white/65 hover:text-white shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

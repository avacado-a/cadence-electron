import { useEffect } from 'react';
import {
  Languages,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { Artwork } from './CadenceLogo';
import { PulseHaloCanvas } from './PulseHaloCanvas';
import type { CadenceWebAudioEngine } from '../audio/cadenceAudioEngine';
import type { CadenceSettings, Track } from '../models/cadence';
import { formatMs, getActiveLyricIndex, getActiveWordIndex } from '../utils/cadenceLogic';

interface KineticStageModalProps {
  track: Track | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  settings: CadenceSettings;
  engine: CadenceWebAudioEngine;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (ms: number) => void;
  onUpdateSettings: (patch: Partial<CadenceSettings>) => void;
}

export function KineticStageModal({
  track,
  isPlaying,
  positionMs,
  durationMs,
  settings,
  engine,
  onClose,
  onTogglePlay,
  onPrevious,
  onNext,
  onSeek,
  onUpdateSettings,
}: KineticStageModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!track) return null;

  const primary = settings.themeAccentMode === 'dynamic' ? track.accentColor : '#8C7AFF';
  const secondary = settings.themeAccentMode === 'dynamic' ? track.secondaryAccent : '#87EDFF';
  const lyrics = track.lyrics;
  const activeIdx = Math.max(0, getActiveLyricIndex(lyrics, positionMs));
  const activeLine = lyrics[activeIdx];
  const prevLine = activeIdx > 0 ? lyrics[activeIdx - 1] : null;
  const nextLine = activeIdx + 1 < lyrics.length ? lyrics[activeIdx + 1] : null;
  const activeWord = getActiveWordIndex(activeLine, positionMs);
  const safeDuration = Math.max(1, durationMs);
  const hasBilingual = lyrics.some((l) => Boolean(l.romanized || l.translated));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kinetic Stage Mode"
      data-testid="kinetic-stage-modal"
      className="fixed inset-0 z-50 bg-[#050508] flex flex-col overflow-hidden select-none"
    >
      {/* Ambient Dynamic Mesh Background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-65"
        style={{
          background: `radial-gradient(circle at 22% 28%, ${primary}40 0%, transparent 52%), radial-gradient(circle at 78% 72%, ${secondary}28 0%, transparent 50%), linear-gradient(180deg, #07070C 0%, #020204 100%)`,
        }}
      />

      {/* Ambient Air Particles Canvas */}
      <div className="pointer-events-none absolute inset-0 opacity-80">
        <PulseHaloCanvas
          engine={engine}
          isPlaying={isPlaying}
          primaryColor={primary}
          accentColor={secondary}
          showHaloRing={false}
        />
      </div>

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between px-8 pt-6 pb-4">
        <div className="flex items-center gap-3.5">
          <Artwork
            src={track.artworkUrl}
            alt={track.title}
            accentColor={primary}
            className="w-12 h-12 shadow-xl"
            roundedClass="rounded-xl"
          />
          <div>
            <div className="font-display text-base font-bold text-white">{track.title}</div>
            <div className="text-xs text-white/65">
              {track.artist} · {track.album}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasBilingual && (
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  showRomanization: !settings.showRomanization,
                  autoTranslateLyrics: !settings.autoTranslateLyrics,
                })
              }
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{settings.autoTranslateLyrics ? 'Hide Translation' : 'Show Translation'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Kinetic Stage"
            className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-4 h-4" />
            <span>Exit Stage</span>
          </button>
        </div>
      </div>

      {/* Kinetic Typography Centerpiece */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-10 text-center max-w-5xl mx-auto w-full">
        {lyrics.length === 0 ? (
          <div className="flex flex-col items-center">
            <Artwork
              src={track.artworkUrl}
              alt={track.title}
              accentColor={primary}
              className="w-64 h-64 shadow-2xl"
              roundedClass="rounded-3xl"
            />
            <h2 className="mt-8 font-display text-4xl font-bold text-white">{track.title}</h2>
            <p className="mt-2 text-lg text-white/65">{track.artist}</p>
          </div>
        ) : (
          <div className="space-y-8 w-full">
            <div className="min-h-[28px] text-lg md:text-xl font-display font-medium text-white/30 transition-all duration-300">
              {prevLine?.text ?? ''}
            </div>

            <div className="space-y-3">
              <h2
                className="font-display font-extrabold tracking-tight leading-[1.15] text-white"
                style={{ fontSize: 'clamp(2rem, 4.4vw, 3.75rem)' }}
              >
                {activeLine?.words && activeLine.words.length > 0
                  ? activeLine.words.map((word, idx) => {
                      const lit = idx <= activeWord;
                      return (
                        <span
                          key={idx}
                          className="inline-block mr-3 transition-all duration-150"
                          style={{
                            color: lit ? '#FFFFFF' : 'rgba(255,255,255,0.34)',
                            transform: lit ? 'translateY(-2px)' : 'translateY(0)',
                          }}
                        >
                          {word.text}
                        </span>
                      );
                    })
                  : activeLine?.text}
              </h2>

              {settings.showRomanization && activeLine?.romanized && (
                <p className="text-lg font-medium text-[#87EDFF]/85">{activeLine.romanized}</p>
              )}
              {settings.autoTranslateLyrics && activeLine?.translated && (
                <p className="text-base text-white/65 italic">{activeLine.translated}</p>
              )}
            </div>

            <div className="min-h-[28px] text-lg md:text-xl font-display font-medium text-white/38 transition-all duration-300">
              {nextLine?.text ?? ''}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Stage Controls */}
      <div className="relative z-10 px-10 pb-8 pt-4 max-w-2xl mx-auto w-full space-y-4">
        <div className="flex items-center gap-3">
          <span className="font-mono tabular-nums text-xs text-white/60 w-10 text-right">
            {formatMs(positionMs)}
          </span>
          <div className="relative flex-1 h-4 flex items-center">
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, (positionMs / safeDuration) * 100)}%`,
                  background: `linear-gradient(90deg, ${primary}, ${secondary})`,
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={safeDuration}
              value={Math.min(positionMs, safeDuration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Kinetic Stage timeline"
              className="cadence-range absolute inset-0 w-full h-full opacity-0 hover:opacity-100 focus-visible:opacity-100"
            />
          </div>
          <span className="font-mono tabular-nums text-xs text-white/60 w-10">
            {formatMs(durationMs)}
          </span>
        </div>

        <div className="flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={onPrevious}
            aria-label="Previous Track"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause Stage Playback' : 'Play Stage Playback'}
            className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next Track"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>
        </div>
      </div>
    </div>
  );
}

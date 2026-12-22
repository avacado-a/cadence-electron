import { useEffect, useState } from 'react';
import {
  Clock,
  Languages,
  Monitor,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { Artwork } from './CadenceLogo';
import { PulseHaloCanvas } from './PulseHaloCanvas';
import type { CadenceWebAudioEngine } from '../audio/cadenceAudioEngine';
import type {
  CadenceSettings,
  StageFontDesign,
  StageLyricsStyle,
  StageSceneStyle,
  Track,
} from '../models/cadence';
import {
  formatMs,
  getActiveLyricIndex,
  getActiveWordIndex,
  getNextStageScene,
  STAGE_FONT_DESIGNS,
  STAGE_LYRICS_STYLES,
  STAGE_SCENES,
} from '../utils/cadenceLogic';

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

function getSceneGradient(scene: StageSceneStyle, primary: string, secondary: string): string {
  switch (scene) {
    case 'Ember':
      return `radial-gradient(circle at 20% 25%, #FF6A3D55 0%, transparent 52%), radial-gradient(circle at 80% 75%, #FF2E6340 0%, transparent 50%), linear-gradient(180deg, #120709 0%, #050203 100%)`;
    case 'Ocean':
      return `radial-gradient(circle at 25% 22%, #00C6FF48 0%, transparent 52%), radial-gradient(circle at 75% 78%, #0072FF40 0%, transparent 52%), linear-gradient(180deg, #040B14 0%, #020408 100%)`;
    case 'Midnight':
      return `radial-gradient(circle at 50% 20%, #3E3A7A44 0%, transparent 56%), radial-gradient(circle at 78% 82%, #19193055 0%, transparent 48%), linear-gradient(180deg, #06060D 0%, #010103 100%)`;
    case 'Monolith':
      return `radial-gradient(circle at 50% 45%, rgba(255,255,255,0.09) 0%, transparent 55%), linear-gradient(180deg, #0D0D0F 0%, #030304 100%)`;
    case 'Neon':
      return `radial-gradient(circle at 18% 30%, #FF3CAC4A 0%, transparent 48%), radial-gradient(circle at 82% 70%, #2B86C548 0%, transparent 50%), radial-gradient(circle at 50% 85%, #87EDFF28 0%, transparent 45%), linear-gradient(180deg, #090312 0%, #020105 100%)`;
    case 'Aurora':
    default:
      return `radial-gradient(circle at 22% 28%, ${primary}4A 0%, transparent 52%), radial-gradient(circle at 78% 72%, ${secondary}32 0%, transparent 50%), linear-gradient(180deg, #07070C 0%, #020204 100%)`;
  }
}

function getFontFamilyClass(design: StageFontDesign): string {
  switch (design) {
    case 'SERIF':
      return 'font-serif';
    case 'MONOSPACED':
      return 'font-mono';
    case 'SANS':
      return 'font-sans';
    case 'ROUNDED':
    default:
      return 'font-display';
  }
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
  const [showCustomize, setShowCustomize] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCustomize) {
          setShowCustomize(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, showCustomize]);

  // Live clock tick for upstream v4 Lock-Screen Clock overlay
  useEffect(() => {
    if (!settings.stageShowLockScreenClock) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, [settings.stageShowLockScreenClock]);

  // Upstream v3 Stage scene auto-cycling
  useEffect(() => {
    if (!settings.stageAutoCycle) return;
    const ms = Math.max(6, Math.min(30, settings.stageCycleSeconds)) * 1000;
    const id = window.setInterval(() => {
      onUpdateSettings({ stageSceneStyle: getNextStageScene(settings.stageSceneStyle) });
    }, ms);
    return () => window.clearInterval(id);
  }, [settings.stageAutoCycle, settings.stageCycleSeconds, settings.stageSceneStyle, onUpdateSettings]);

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
  const fontClass = getFontFamilyClass(settings.stageFontDesign);
  const scale = Math.max(0.75, Math.min(1.4, settings.stageLyricsScale));
  const showLyricsContent =
    settings.stageLyricsStyle !== 'HIDDEN' &&
    (!settings.desktopWallpaperEnabled || settings.desktopWallpaperShowLyrics);

  // Kinetic 3-Word window matching upstream StageLyricsStyle.kineticWord
  const renderKineticThreeWords = () => {
    if (!activeLine?.words || activeLine.words.length === 0) {
      const words = (activeLine?.text ?? '').split(/\s+/).filter(Boolean);
      const lineDur = Math.max(1000, (nextLine?.startMs ?? activeLine.startMs + 4000) - activeLine.startMs);
      const prog = Math.max(0, Math.min(0.999, (positionMs - activeLine.startMs) / lineDur));
      const approxIdx = Math.floor(prog * words.length);
      const chunkStart = Math.floor(approxIdx / 3) * 3;
      const chunk = words.slice(chunkStart, chunkStart + 3);
      return chunk.map((w, i) => {
        const globalIdx = chunkStart + i;
        const lit = globalIdx <= approxIdx;
        return (
          <span
            key={`${globalIdx}-${w}`}
            className="inline-block mr-3 transition-all duration-150"
            style={{
              color: lit ? '#FFFFFF' : 'rgba(255,255,255,0.34)',
              transform: lit ? 'translateY(-3px) scale(1.03)' : 'translateY(0) scale(1)',
            }}
          >
            {w}
          </span>
        );
      });
    }

    const chunkStart = Math.floor(Math.max(0, activeWord) / 3) * 3;
    const chunk = activeLine.words.slice(chunkStart, chunkStart + 3);
    return chunk.map((word, i) => {
      const globalIdx = chunkStart + i;
      const lit = globalIdx <= activeWord;
      return (
        <span
          key={globalIdx}
          className="inline-block mr-3 transition-all duration-150"
          style={{
            color: lit ? '#FFFFFF' : 'rgba(255,255,255,0.34)',
            transform: lit ? 'translateY(-3px) scale(1.04)' : 'translateY(0) scale(1)',
          }}
        >
          {word.text}
        </span>
      );
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kinetic Stage Mode"
      data-testid="kinetic-stage-modal"
      data-scene={settings.stageSceneStyle}
      className="fixed inset-0 z-50 bg-[#050508] flex flex-col overflow-hidden select-none"
    >
      {/* Optional Blurred Album Art Backdrop */}
      {settings.stageShowAlbumArtBackdrop && track.artworkUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center opacity-25 blur-3xl transition-all duration-700"
          style={{ backgroundImage: `url(${track.artworkUrl})` }}
        />
      )}

      {/* Scene Gradient Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-80 transition-all duration-700"
        style={{
          background: getSceneGradient(settings.stageSceneStyle, primary, secondary),
        }}
      />

      {/* Optional Wallpaper Dimming Layer */}
      {settings.desktopWallpaperEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-black"
          style={{ opacity: settings.desktopWallpaperDim }}
        />
      )}

      {/* Ambient Air Particles / Pulse Visualizer Canvas */}
      {settings.stagePulseOverlayEnabled && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{ opacity: Math.min(1, 0.35 + settings.stageBeatIntensity * 0.45) }}
        >
          <PulseHaloCanvas
            engine={engine}
            isPlaying={isPlaying}
            primaryColor={primary}
            accentColor={secondary}
            showHaloRing={settings.stageLyricsStyle === 'HIDDEN'}
          />
        </div>
      )}

      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between px-8 pt-6 pb-4">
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
              {track.artist} · {track.album} · {settings.stageSceneStyle}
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
            onClick={() => setShowCustomize((v) => !v)}
            aria-expanded={showCustomize}
            data-testid="stage-customize-button"
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              showCustomize
                ? 'bg-white text-black font-semibold'
                : 'bg-white/10 hover:bg-white/16 text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize</span>
          </button>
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

      {/* Customize Stage Popover (upstream v3/v4 Stage customizability) */}
      {showCustomize && (
        <div
          data-testid="stage-customize-panel"
          className="absolute top-[74px] right-8 z-30 w-[300px] max-h-[calc(100vh-140px)] overflow-y-auto rounded-2xl bg-[#13131A]/95 backdrop-blur-xl border border-white/15 p-4 space-y-4 shadow-2xl"
        >
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
              Scene Backdrop
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {STAGE_SCENES.map((scene) => (
                <button
                  key={scene}
                  type="button"
                  onClick={() => onUpdateSettings({ stageSceneStyle: scene })}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                    settings.stageSceneStyle === scene
                      ? 'bg-white text-black font-semibold'
                      : 'bg-white/[0.06] text-white/75 hover:bg-white/12'
                  }`}
                >
                  {scene}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
              Lyrics Style
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STAGE_LYRICS_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ stageLyricsStyle: style.id as StageLyricsStyle })
                  }
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                    settings.stageLyricsStyle === style.id
                      ? 'bg-[#8C7AFF] text-white font-semibold'
                      : 'bg-white/[0.06] text-white/75 hover:bg-white/12'
                  }`}
                >
                  {style.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
              Typography
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STAGE_FONT_DESIGNS.map((font) => (
                <button
                  key={font.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ stageFontDesign: font.id as StageFontDesign })
                  }
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                    settings.stageFontDesign === font.id
                      ? 'bg-white text-black font-semibold'
                      : 'bg-white/[0.06] text-white/75 hover:bg-white/12'
                  }`}
                >
                  {font.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-white/75">
              <span>Lyrics Scale</span>
              <span className="font-mono tabular-nums">{Math.round(scale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.4}
              step={0.05}
              value={settings.stageLyricsScale}
              onChange={(e) => onUpdateSettings({ stageLyricsScale: Number(e.target.value) })}
              aria-label="Stage lyrics scale"
              className="w-full accent-[#8C7AFF]"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-white/[0.08] text-xs">
            {[
              {
                label: 'Auto-Cycle Scenes',
                checked: settings.stageAutoCycle,
                onChange: (v: boolean) => onUpdateSettings({ stageAutoCycle: v }),
              },
              {
                label: 'Album Art Backdrop',
                checked: settings.stageShowAlbumArtBackdrop,
                onChange: (v: boolean) => onUpdateSettings({ stageShowAlbumArtBackdrop: v }),
              },
              {
                label: 'Pulse Visualizer Overlay',
                checked: settings.stagePulseOverlayEnabled,
                onChange: (v: boolean) => onUpdateSettings({ stagePulseOverlayEnabled: v }),
              },
              {
                label: 'Corner Track Badge',
                checked: settings.stageShowTrackWatermark,
                onChange: (v: boolean) => onUpdateSettings({ stageShowTrackWatermark: v }),
              },
              {
                label: 'Lock-Screen Clock',
                icon: Clock,
                checked: settings.stageShowLockScreenClock,
                onChange: (v: boolean) => onUpdateSettings({ stageShowLockScreenClock: v }),
              },
              {
                label: 'Ambient Edge Lighting',
                icon: Sparkles,
                checked: settings.ambientEdgeLightingEnabled,
                onChange: (v: boolean) => onUpdateSettings({ ambientEdgeLightingEnabled: v }),
              },
              {
                label: 'Live Wallpaper Mode',
                icon: Monitor,
                checked: settings.desktopWallpaperEnabled,
                onChange: (v: boolean) => onUpdateSettings({ desktopWallpaperEnabled: v }),
              },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center justify-between gap-3 py-1 cursor-pointer text-white/85"
              >
                <span className="flex items-center gap-1.5">
                  {item.icon && <item.icon className="w-3.5 h-3.5 text-[#87EDFF]" />}
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.onChange(e.target.checked)}
                  className="accent-[#8C7AFF] w-4 h-4 rounded"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Optional Upstream v4 Lock-Screen Clock Overlay */}
      {settings.stageShowLockScreenClock && (
        <div
          data-testid="stage-lockscreen-clock"
          className="relative z-10 flex flex-col items-center justify-center pt-4 pb-1 pointer-events-none"
        >
          <div className="text-sm font-semibold tracking-wide text-white/75">
            {now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
          </div>
          <div className={`${fontClass} font-bold text-white leading-none tracking-tight text-6xl md:text-7xl drop-shadow-2xl`}>
            {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: true }).replace(/\s?[AP]M$/i, '')}
          </div>
          <p className="mt-1 text-[10px] text-white/40">
            Desktop Clock Preview — Windows displays OS clock on the actual lock screen
          </p>
        </div>
      )}

      {/* Kinetic Typography Centerpiece */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-10 text-center max-w-5xl mx-auto w-full">
        {!showLyricsContent || lyrics.length === 0 ? (
          <div className="flex flex-col items-center">
            <Artwork
              src={track.artworkUrl}
              alt={track.title}
              accentColor={primary}
              className="w-60 h-60 shadow-2xl"
              roundedClass="rounded-3xl"
            />
            <h2 className={`mt-7 ${fontClass} text-4xl font-bold text-white`}>{track.title}</h2>
            <p className="mt-2 text-lg text-white/65">{track.artist}</p>
          </div>
        ) : settings.stageLyricsStyle === 'MINIMALIST' ? (
          <div className="space-y-4">
            <h2
              className={`${fontClass} font-bold tracking-tight leading-[1.2] text-white`}
              style={{ fontSize: `calc(clamp(1.9rem, 3.8vw, 3.2rem) * ${scale})` }}
            >
              {activeLine?.text}
            </h2>
            {settings.showRomanization && activeLine?.romanized && (
              <p className="text-lg font-medium text-[#87EDFF]/85">{activeLine.romanized}</p>
            )}
            {settings.autoTranslateLyrics && activeLine?.translated && (
              <p className="text-base text-white/65 italic">{activeLine.translated}</p>
            )}
          </div>
        ) : (
          <div className="space-y-8 w-full">
            <div className={`min-h-[28px] text-lg md:text-xl ${fontClass} font-medium text-white/30 transition-all duration-300`}>
              {prevLine?.text ?? ''}
            </div>

            <div className="space-y-3">
              <h2
                className={`${fontClass} font-extrabold tracking-tight leading-[1.15] text-white`}
                style={{ fontSize: `calc(clamp(2rem, 4.4vw, 3.75rem) * ${scale})` }}
              >
                {settings.stageLyricsStyle === 'KINETIC_WORD'
                  ? renderKineticThreeWords()
                  : activeLine?.words && activeLine.words.length > 0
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

            <div className={`min-h-[28px] text-lg md:text-xl ${fontClass} font-medium text-white/38 transition-all duration-300`}>
              {nextLine?.text ?? ''}
            </div>
          </div>
        )}
      </div>

      {/* Corner Track Watermark Badge */}
      {settings.stageShowTrackWatermark && (
        <div className="pointer-events-none fixed bottom-6 left-8 z-20 hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-black/40 backdrop-blur-md border border-white/10">
          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: isPlaying ? '#87EDFF' : '#666' }} />
          <span className="text-[11px] font-medium text-white/80">
            {track.title} — {track.artist}
          </span>
        </div>
      )}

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

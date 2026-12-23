import { Download, ExternalLink, Loader2, LogIn, RefreshCw, RotateCcw, Sparkles, UserCheck } from 'lucide-react';
import type { AuthSessionState } from '../../api/cadenceApi';
import type {
  AudioCodecPref,
  AudioQualityTier,
  CadenceSettings,
  SponsorCategory,
} from '../../models/cadence';
import { EQ_FREQUENCY_LABELS, EQ_PRESETS } from '../../utils/cadenceLogic';
import type { UpdateCheckResult, UpdateState } from '../../utils/updateLogic';

interface SettingsViewProps {
  settings: CadenceSettings;
  isElectron: boolean;
  appVersion: string;
  updateState: UpdateState;
  updateInfo: UpdateCheckResult | null;
  updatePercent: number;
  updateMessage?: string;
  onCheckForUpdates: () => void;
  onInstallUpdate: () => void;
  onOpenExternalUrl: (url: string) => void;
  authSession: AuthSessionState;
  onOpenSignIn: () => void;
  onUpdateSettings: (patch: Partial<CadenceSettings>) => void;
  onResetSettings: () => void;
  onReplayIntro: () => void;
}

const QUALITY_OPTIONS: { id: AudioQualityTier; label: string }[] = [
  { id: 'AUTO', label: 'Smart Auto (Fast Start)' },
  { id: 'MAX', label: 'Maximum (Up to 256 kbps)' },
  { id: 'HIGH', label: 'High (128–160 kbps)' },
  { id: 'MEDIUM', label: 'Balanced (96 kbps)' },
  { id: 'LOW', label: 'Data Saver (48–64 kbps)' },
];

const CODEC_OPTIONS: { id: AudioCodecPref; label: string }[] = [
  { id: 'AUTO', label: 'Auto (Best Available)' },
  { id: 'OPUS', label: 'Opus (WebM)' },
  { id: 'AAC', label: 'AAC (M4A)' },
];

const SPONSOR_CATEGORIES: { id: SponsorCategory; label: string }[] = [
  { id: 'sponsor', label: 'Sponsor Reads' },
  { id: 'intro', label: 'Non-Music Intro' },
  { id: 'outro', label: 'End Credits / Outro' },
  { id: 'music_offtopic', label: 'Off-Topic / Intermission' },
  { id: 'selfpromo', label: 'Self-Promotion' },
];

function ToggleSwitch({
  id,
  checked,
  label,
  description,
  onChange,
}: {
  id: string;
  checked: boolean;
  label: string;
  description: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-white/50 mt-0.5">{description}</div>
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
          checked ? 'bg-[#8C7AFF]' : 'bg-white/15'
        }`}
      >
        <span
          className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  settings,
  isElectron,
  appVersion,
  updateState,
  updateInfo,
  updatePercent,
  updateMessage,
  onCheckForUpdates,
  onInstallUpdate,
  onOpenExternalUrl,
  authSession,
  onOpenSignIn,
  onUpdateSettings,
  onResetSettings,
  onReplayIntro,
}: SettingsViewProps) {
  const handleSelectPreset = (presetName: string) => {
    const bands = EQ_PRESETS[presetName];
    if (!bands) return;
    onUpdateSettings({
      eqEnabled: true,
      eqPreset: presetName,
      eqBandsDb: [...bands],
    });
  };

  const handleBandChange = (index: number, dbValue: number) => {
    const nextBands = [...settings.eqBandsDb];
    nextBands[index] = dbValue;
    onUpdateSettings({
      eqEnabled: true,
      eqPreset: 'Custom',
      eqBandsDb: nextBands,
    });
  };

  const toggleSponsorCategory = (cat: SponsorCategory) => {
    const exists = settings.sponsorBlockCategories.includes(cat);
    const next = exists
      ? settings.sponsorBlockCategories.filter((c) => c !== cat)
      : [...settings.sponsorBlockCategories, cat];
    onUpdateSettings({ sponsorBlockCategories: next });
  };

  return (
    <div className="p-5 md:p-6 max-w-4xl space-y-8" data-testid="settings-view">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white">Settings</h1>
          <p className="mt-1 text-sm text-white/55">
            Google account, 10-band equalizer, SponsorBlock, lyrics, and Windows desktop integration.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetSettings}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/12 text-xs font-medium text-white/80 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      {/* 0. Google & YouTube Music Account */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {authSession.isSignedIn && authSession.accountAvatar ? (
            <img
              src={authSession.accountAvatar}
              alt={authSession.accountName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-[#8C7AFF]/20 border border-[#8C7AFF]/35 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5 text-[#8C7AFF]" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-white truncate">
              {authSession.isSignedIn ? authSession.accountName : 'Google & YouTube Music Account'}
            </h2>
            <p className="text-xs text-white/55 mt-0.5 truncate">
              {authSession.isSignedIn
                ? `${authSession.accountHandle || 'Connected'} · Personalized feed & library active`
                : 'Sign in to sync your real playlists, liked songs, and YouTube Music recommendations'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSignIn}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>{authSession.isSignedIn ? 'Manage Account' : 'Sign in with Google'}</span>
        </button>
      </section>

      {/* 1. Real 10-Band Parametric Equalizer & DSP */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              10-Band Parametric Equalizer
            </h2>
            <p className="text-xs text-white/50 mt-0.5">
              Live Web Audio API BiquadFilter chain active on all streaming and local audio playback.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.eqEnabled}
            aria-label="Enable 10-Band Equalizer"
            onClick={() => onUpdateSettings({ eqEnabled: !settings.eqEnabled })}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              settings.eqEnabled
                ? 'bg-[#8C7AFF] text-white'
                : 'bg-white/10 text-white/65 hover:text-white'
            }`}
          >
            {settings.eqEnabled ? 'EQ Active' : 'EQ Bypassed'}
          </button>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Equalizer Presets">
          {Object.keys(EQ_PRESETS).map((preset) => {
            const active = settings.eqPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'bg-white/[0.06] text-white/75 hover:text-white hover:bg-white/12'
                }`}
              >
                {preset}
              </button>
            );
          })}
          {settings.eqPreset === 'Custom' && (
            <span className="px-2.5 py-1 text-xs font-medium text-[#87EDFF]">Custom Curve</span>
          )}
        </div>

        {/* 10 Vertical Band Sliders */}
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-2">
          {EQ_FREQUENCY_LABELS.map((freqLabel, idx) => {
            const db = settings.eqBandsDb[idx] ?? 0;
            const fillPct = ((db + 12) / 24) * 100;
            return (
              <div
                key={freqLabel}
                className={`flex flex-col items-center gap-2 py-2.5 px-1 rounded-lg bg-black/30 border border-white/[0.05] ${
                  settings.eqEnabled ? 'opacity-100' : 'opacity-45'
                }`}
              >
                <span className="font-mono tabular-nums text-[10px] text-white/65">
                  {db > 0 ? `+${db.toFixed(1)}` : db.toFixed(1)}
                </span>
                <div className="relative h-28 w-6 flex items-center justify-center">
                  <div className="w-1.5 h-full rounded-full bg-white/12 relative overflow-hidden">
                    <div
                      className="absolute bottom-0 left-0 right-0 rounded-full"
                      style={{
                        height: `${fillPct}%`,
                        background: 'linear-gradient(180deg, #87EDFF 0%, #8C7AFF 100%)',
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={db}
                    onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                    aria-label={`${freqLabel} Hz equalizer gain`}
                    className="absolute w-28 h-6 -rotate-90 opacity-0 cursor-pointer"
                  />
                </div>
                <span className="font-mono tabular-nums text-[10px] text-white/50">
                  {freqLabel}
                </span>
              </div>
            );
          })}
        </div>

        {/* Bass Boost, Speed, Crossfade, Loudness */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/[0.06]">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bass-boost-slider" className="text-white/75 font-medium">
                Bass Boost
              </label>
              <span className="font-mono tabular-nums text-white/55">
                {settings.bassBoostStrength}%
              </span>
            </div>
            <input
              id="bass-boost-slider"
              type="range"
              min={0}
              max={100}
              value={settings.bassBoostStrength}
              onChange={(e) => onUpdateSettings({ bassBoostStrength: Number(e.target.value) })}
              className="w-full accent-[#8C7AFF]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="crossfade-slider" className="text-white/75 font-medium">
                Crossfade
              </label>
              <span className="font-mono tabular-nums text-white/55">
                {settings.crossfadeSeconds}s
              </span>
            </div>
            <input
              id="crossfade-slider"
              type="range"
              min={0}
              max={12}
              value={settings.crossfadeSeconds}
              onChange={(e) => onUpdateSettings({ crossfadeSeconds: Number(e.target.value) })}
              className="w-full accent-[#8C7AFF]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/75 font-medium">Playback Speed</span>
              <span className="font-mono tabular-nums text-white/55">
                {settings.playbackSpeed.toFixed(2)}x
              </span>
            </div>
            <div className="flex items-center gap-1">
              {[0.75, 1.0, 1.25, 1.5].map((speed) => (
                <button
                  key={speed}
                  type="button"
                  onClick={() => onUpdateSettings({ playbackSpeed: speed })}
                  className={`flex-1 py-1 rounded text-xs font-mono tabular-nums transition-colors ${
                    settings.playbackSpeed === speed
                      ? 'bg-white text-black font-semibold'
                      : 'bg-white/[0.06] text-white/70 hover:text-white'
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
          <ToggleSwitch
            id="loudness-norm-toggle"
            checked={settings.loudnessNormalization}
            label="Loudness Normalization"
            description="Dynamic compressor keeps perceived loudness consistent across albums"
            onChange={(v) => onUpdateSettings({ loudnessNormalization: v })}
          />
          <ToggleSwitch
            id="endless-radio-toggle"
            checked={settings.endlessRadioEnabled}
            label="Endless Radio Autoplay"
            description="Automatically queue similar tracks when your queue reaches the end"
            onChange={(v) => onUpdateSettings({ endlessRadioEnabled: v })}
          />
        </div>
      </section>

      {/* 2. Audio Quality & Codec */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4">
        <h2 className="font-display text-base font-bold text-white">Audio Quality & Codec</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="audio-quality-select" className="block text-xs font-medium text-white/70 mb-1.5">
              Streaming Quality
            </label>
            <select
              id="audio-quality-select"
              value={settings.audioQuality}
              onChange={(e) =>
                onUpdateSettings({ audioQuality: e.target.value as AudioQualityTier })
              }
              className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-white/12 text-sm text-white focus:border-[#8C7AFF] focus:outline-none"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="audio-codec-select" className="block text-xs font-medium text-white/70 mb-1.5">
              Preferred Codec
            </label>
            <select
              id="audio-codec-select"
              value={settings.codecPref}
              onChange={(e) => onUpdateSettings({ codecPref: e.target.value as AudioCodecPref })}
              className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-white/12 text-sm text-white focus:border-[#8C7AFF] focus:outline-none"
            >
              {CODEC_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* 3. SponsorBlock */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4">
        <ToggleSwitch
          id="sponsorblock-toggle"
          checked={settings.sponsorBlockEnabled}
          label="SponsorBlock Auto-Skip"
          description="Automatically skip non-music intros, sponsor reads, and end credits marked on the timeline"
          onChange={(v) => onUpdateSettings({ sponsorBlockEnabled: v })}
        />
        <div className="flex flex-wrap gap-2 pt-1">
          {SPONSOR_CATEGORIES.map((cat) => {
            const active = settings.sponsorBlockCategories.includes(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                disabled={!settings.sponsorBlockEnabled}
                onClick={() => toggleSponsorCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-40 ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                    : 'bg-white/[0.05] text-white/60 border border-transparent hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Lyrics & Appearance */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] divide-y divide-white/[0.06]">
        <div className="pb-3">
          <h2 className="font-display text-base font-bold text-white">Lyrics & Appearance</h2>
        </div>
        <ToggleSwitch
          id="romanize-toggle"
          checked={settings.showRomanization}
          label="Show Lyrics Romanization"
          description="Display phonetic romanization below Japanese/Korean synced lyrics"
          onChange={(v) => onUpdateSettings({ showRomanization: v })}
        />
        <ToggleSwitch
          id="translate-toggle"
          checked={settings.autoTranslateLyrics}
          label="Auto-Translate Lyrics to English"
          description="Display English line translations alongside foreign-language lyrics"
          onChange={(v) => onUpdateSettings({ autoTranslateLyrics: v })}
        />
        <ToggleSwitch
          id="dynamic-accent-toggle"
          checked={settings.themeAccentMode === 'dynamic'}
          label="Dynamic Album Accent Palette"
          description="Adapt Now Playing, Pulse Halo, and Kinetic Stage gradients to active cover art"
          onChange={(v) => onUpdateSettings({ themeAccentMode: v ? 'dynamic' : 'violet' })}
        />
        <ToggleSwitch
          id="animated-gradient-toggle"
          checked={settings.animatedNowPlayingGradient}
          label="Ambient Now Playing Gradient"
          description="Render album-tinted gradient atmosphere behind the right panel"
          onChange={(v) => onUpdateSettings({ animatedNowPlayingGradient: v })}
        />
        <ToggleSwitch
          id="edge-lighting-toggle"
          checked={settings.ambientEdgeLightingEnabled}
          label="Ambient Screen Edge-Lighting"
          description="Project a soft album-tinted breathing glow along the edges of the Cadence window"
          onChange={(v) => onUpdateSettings({ ambientEdgeLightingEnabled: v })}
        />
        <ToggleSwitch
          id="stage-clock-toggle"
          checked={settings.stageShowLockScreenClock}
          label="Stage Lock-Screen Clock Overlay"
          description="Display a sleek date and clock overlay inside Kinetic Stage (preview only; Windows owns the OS lock screen)"
          onChange={(v) => onUpdateSettings({ stageShowLockScreenClock: v })}
        />
        <ToggleSwitch
          id="wallpaper-mode-toggle"
          checked={settings.desktopWallpaperEnabled}
          label="Live Wallpaper Backdrop Mode"
          description="Apply dimmed ambient wallpaper styling inside fullscreen Kinetic Stage mode"
          onChange={(v) => onUpdateSettings({ desktopWallpaperEnabled: v })}
        />
        <div className="pt-3 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="connect-device-name-input" className="block text-xs font-medium text-white/75">
                Device Name
              </label>
              <input
                id="connect-device-name-input"
                type="text"
                value={settings.connectDeviceName}
                onChange={(e) => onUpdateSettings({ connectDeviceName: e.target.value })}
                placeholder="Cadence Windows PC"
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-white/12 text-xs text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="connect-room-code-input" className="block text-xs font-medium text-white/75">
                Manual Room Code (Optional)
              </label>
              <input
                id="connect-room-code-input"
                type="text"
                value={settings.connectRoomCode}
                onChange={(e) => onUpdateSettings({ connectRoomCode: e.target.value })}
                placeholder="Overrides Google room when set"
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-white/12 text-xs text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="connect-relay-input" className="block text-xs font-medium text-white/75">
              Cadence Connect Relay URL (Cross-Platform)
            </label>
            <input
              id="connect-relay-input"
              type="text"
              value={settings.connectRelayUrl}
              onChange={(e) => onUpdateSettings({ connectRelayUrl: e.target.value })}
              placeholder="wss://cadence-connect.sidhparikh.workers.dev"
              className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-white/12 text-xs font-mono text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
            />
            <p className="text-[11px] text-white/45">
              Live WebSocket relay compatible with Cadence macOS, iOS, and Android
            </p>
          </div>
        </div>
      </section>

      {/* 5. Windows Desktop & Electron Shell */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Windows Desktop Integration (Electron)
            </h2>
            <p className="text-xs text-white/50 mt-0.5">
              Runtime: {isElectron ? 'Native Windows Electron Shell' : 'Desktop Web Preview (Electron IPC Ready)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-semibold text-white transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#87EDFF]" />
            <span>Replay Startup Intro</span>
          </button>
        </div>

        <div className="divide-y divide-white/[0.06]">
          <ToggleSwitch
            id="tray-toggle"
            checked={settings.minimizeToTray}
            label="Minimize to Windows System Tray"
            description="Keep music playing in the background notification area when closing the window"
            onChange={(v) => onUpdateSettings({ minimizeToTray: v })}
          />
          <ToggleSwitch
            id="mediakeys-toggle"
            checked={settings.globalMediaKeys}
            label="Global Windows Media Keys"
            description="Bind hardware Play/Pause, Next, and Previous keys via Electron globalShortcut"
            onChange={(v) => onUpdateSettings({ globalMediaKeys: v })}
          />
          <ToggleSwitch
            id="thumbar-toggle"
            checked={settings.taskbarControls}
            label="Windows Taskbar Thumbnail Controls"
            description="Show Previous / Play-Pause / Next buttons when hovering Cadence on the Windows taskbar"
            onChange={(v) => onUpdateSettings({ taskbarControls: v })}
          />
          <ToggleSwitch
            id="startup-toggle"
            checked={settings.launchAtLogin}
            label="Launch Cadence at Windows Sign-In"
            description="Start automatically when Windows boots"
            onChange={(v) => onUpdateSettings({ launchAtLogin: v })}
          />
        </div>

        <div className="pt-2 border-t border-white/[0.06] text-xs text-white/55 space-y-1">
          <div className="font-medium text-white/80">Run or package as Windows .exe locally:</div>
          <code className="block font-mono text-[11px] bg-black/40 border border-white/[0.07] rounded-lg px-3 py-2 text-[#87EDFF] overflow-x-auto">
            npm install && npm run dist:win
          </code>
        </div>
      </section>

      {/* 6. Automatic App Updates (GitHub Releases) */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4" data-testid="updates-section">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              App Updates (GitHub Releases)
            </h2>
            <p className="text-xs text-white/55 mt-0.5">
              Installed version: <span className="font-mono text-white/80">v{appVersion}</span>
              {updateState === 'available' && updateInfo?.latestVersion && (
                <span className="text-emerald-300 font-semibold">
                  {' '}· New version v{updateInfo.latestVersion} ready
                </span>
              )}
              {updateState === 'up-to-date' && (
                <span className="text-emerald-300"> · You are up to date</span>
              )}
              {updateState === 'no-releases' && (
                <span className="text-white/50"> · No published release found</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCheckForUpdates}
              disabled={updateState === 'checking' || updateState === 'downloading' || updateState === 'installing'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-semibold text-white transition-colors disabled:opacity-50"
            >
              {updateState === 'checking' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{updateState === 'checking' ? 'Checking...' : 'Check for Updates'}</span>
            </button>

            {updateState === 'available' && (
              <button
                type="button"
                onClick={onInstallUpdate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-black transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Update to v{updateInfo?.latestVersion}</span>
              </button>
            )}
          </div>
        </div>

        {(updateState === 'downloading' || updateState === 'installing') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-emerald-200 font-medium">
                {updateMessage || (updateState === 'installing' ? 'Launching installer...' : 'Downloading update...')}
              </span>
              <span className="font-mono tabular-nums text-white/70">{updatePercent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${Math.max(4, updatePercent)}%` }}
              />
            </div>
          </div>
        )}

        {(updateState === 'error' || updateState === 'no-releases') && updateMessage && (
          <div className="px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 text-xs text-white/70">
            {updateMessage}
          </div>
        )}

        {updateInfo?.releaseNotes && (updateState === 'available' || updateState === 'up-to-date') && (
          <div className="p-3 rounded-lg bg-black/35 border border-white/[0.06] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white/80">
                Release {updateInfo.releaseTag || updateInfo.latestVersion}
              </span>
              {updateInfo.releaseUrl && (
                <button
                  type="button"
                  onClick={() => onOpenExternalUrl(updateInfo.releaseUrl!)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#87EDFF] hover:underline"
                >
                  <span>View on GitHub</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
            <pre className="text-[11px] text-white/60 whitespace-pre-wrap font-sans max-h-28 overflow-y-auto">
              {updateInfo.releaseNotes}
            </pre>
          </div>
        )}

        <div className="pt-2 border-t border-white/[0.06] space-y-3">
          <ToggleSwitch
            id="auto-check-updates-toggle"
            checked={settings.autoCheckUpdates}
            label="Automatically Check for Updates on Launch"
            description="Checks GitHub Releases silently at startup and shows an Update button when a newer build is ready"
            onChange={(v) => onUpdateSettings({ autoCheckUpdates: v })}
          />
          <div className="space-y-1.5">
            <label htmlFor="update-repo-input" className="block text-xs font-medium text-white/75">
              GitHub Repository (owner/repo)
            </label>
            <input
              id="update-repo-input"
              type="text"
              value={settings.updateRepo}
              onChange={(e) => onUpdateSettings({ updateRepo: e.target.value })}
              placeholder="avacado-a/cadence-electron"
              className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-white/12 text-xs font-mono text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none"
            />
          </div>
        </div>
      </section>
    </div>
  );
}

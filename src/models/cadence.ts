export type NavTab = 'home' | 'explore' | 'search' | 'library' | 'stats' | 'settings';

export type PlayerSubTab = 'player' | 'upNext' | 'lyrics' | 'pulse' | 'related';

export type SearchFilter = 'all' | 'songs' | 'albums' | 'artists' | 'playlists';

export type RepeatMode = 'off' | 'all' | 'one';

export type MoodCategory =
  | 'All'
  | 'Focus'
  | 'Energize'
  | 'Late Night'
  | 'Relax'
  | 'Workout'
  | 'Commute';

export type AudioQualityTier = 'AUTO' | 'MAX' | 'HIGH' | 'MEDIUM' | 'LOW';

export type AudioCodecPref = 'AUTO' | 'AAC' | 'OPUS';

export type SponsorCategory = 'sponsor' | 'intro' | 'outro' | 'music_offtopic' | 'selfpromo';

export type ThemeAccentMode = 'dynamic' | 'violet';

export type StageLyricsStyle = 'KINETIC_WORD' | 'KARAOKE_LINE' | 'MINIMALIST' | 'HIDDEN';

export type StageFontDesign = 'ROUNDED' | 'SANS' | 'SERIF' | 'MONOSPACED';

export type StageSceneStyle = 'Aurora' | 'Ember' | 'Ocean' | 'Midnight' | 'Monolith' | 'Neon';

export interface SavedPlaybackState {
  queue: Track[];
  queueIndex: number;
  positionMs: number;
  durationMs: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  volume: number;
}

export interface LyricWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LyricLine {
  startMs: number;
  endMs?: number;
  text: string;
  romanized?: string;
  translated?: string;
  words?: LyricWord[];
}

export interface SponsorSegment {
  startMs: number;
  endMs: number;
  category: SponsorCategory;
  label: string;
}

export interface SynthRecipe {
  bpm: number;
  rootMidi: number;
  scale: number[];
  chords: number[][];
  waveform: OscillatorType;
  mood: 'ambient' | 'synthwave' | 'house' | 'lofi' | 'citypop' | 'rock';
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  album: string;
  albumId: string;
  durationMs: number;
  artworkUrl: string;
  accentColor: string;
  secondaryAccent: string;
  moods: MoodCategory[];
  year: number;
  bitrateKbps: number;
  codec: 'Opus' | 'AAC' | 'FLAC' | 'MP3';
  lyrics: LyricLine[];
  sponsorSegments?: SponsorSegment[];
  synth?: SynthRecipe;
  localFileUrl?: string;
  isLocal?: boolean;
  playsCount: number;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  year: number;
  genre: string;
  artworkUrl: string;
  accentColor: string;
  secondaryAccent: string;
  description: string;
  trackIds: string[];
}

export interface Artist {
  id: string;
  name: string;
  genre: string;
  monthlyListeners: string;
  artworkUrl: string;
  accentColor: string;
  bio: string;
}

export interface Playlist {
  id: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  accentColor: string;
  trackIds: string[];
  isUserCreated?: boolean;
}

export interface ConnectDevice {
  deviceId: string;
  deviceName: string;
  platform: 'windows' | 'macos' | 'android' | 'ios' | string;
  isCurrentDevice: boolean;
  isOnline: boolean;
  isActiveTarget: boolean;
  isPlaying?: boolean;
  trackTitle?: string;
  trackArtist?: string;
  trackId?: string;
  positionMs?: number;
}

export interface ListeningSession {
  id: string;
  trackId: string;
  artistId: string;
  timestamp: number;
  durationMs: number;
  hourOfDay: number;
  qualityTier: AudioQualityTier;
}

export interface CadenceSettings {
  audioQuality: AudioQualityTier;
  codecPref: AudioCodecPref;
  eqEnabled: boolean;
  eqPreset: string;
  eqBandsDb: number[]; // 10 bands: 32..16000 Hz, range -12..+12 dB
  bassBoostStrength: number; // 0..100
  loudnessNormalization: boolean;
  crossfadeSeconds: number; // 0..12
  playbackSpeed: number; // 0.5..2.0
  sponsorBlockEnabled: boolean;
  sponsorBlockCategories: SponsorCategory[];
  endlessRadioEnabled: boolean;
  showRomanization: boolean;
  autoTranslateLyrics: boolean;
  lyricsFontScale: number; // 0.85..1.35
  themeAccentMode: ThemeAccentMode;
  animatedNowPlayingGradient: boolean;
  // Kinetic Stage, Ambient Edge-Lighting, Lock-Screen Clock & Live Wallpaper (upstream v3-v10)
  desktopWallpaperEnabled: boolean;
  desktopWallpaperDim: number; // 0..0.75
  desktopWallpaperShowLyrics: boolean;
  stageSceneStyle: StageSceneStyle;
  stageAutoCycle: boolean;
  stageCycleSeconds: number; // 6..30
  stageLyricsStyle: StageLyricsStyle;
  stageLyricsScale: number; // 0.75..1.4
  stageFontDesign: StageFontDesign;
  stageShowAlbumArtBackdrop: boolean;
  stageBeatIntensity: number; // 0..1.5
  stageShowTrackWatermark: boolean;
  stagePulseOverlayEnabled: boolean;
  stageShowLockScreenClock: boolean;
  ambientEdgeLightingEnabled: boolean;
  ambientEdgeLightingIntensity: number; // 0.2..1.0
  connectRelayUrl: string;
  connectDeviceName: string;
  connectRoomCode: string;
  updateRepo: string;
  autoCheckUpdates: boolean;
  minimizeToTray: boolean;
  globalMediaKeys: boolean;
  taskbarControls: boolean;
  launchAtLogin: boolean;
}

export type DetailRoute =
  | { type: 'album'; id: string }
  | { type: 'playlist'; id: string }
  | { type: 'artist'; id: string };

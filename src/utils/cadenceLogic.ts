import type {
  Album,
  Artist,
  AudioQualityTier,
  CadenceSettings,
  DetailRoute,
  ListeningSession,
  LyricLine,
  LyricWord,
  MoodCategory,
  NavTab,
  Playlist,
  RepeatMode,
  SearchFilter,
  SponsorCategory,
  SponsorSegment,
  Track,
} from '../models/cadence';

export interface NavHistoryEntry {
  tab: NavTab;
  detail: DetailRoute | null;
}

export interface NavHistoryState {
  entries: NavHistoryEntry[];
  index: number;
}

export function createInitialNavState(): NavHistoryState {
  return {
    entries: [{ tab: 'home', detail: null }],
    index: 0,
  };
}

export function pushNavEntry(
  state: NavHistoryState,
  tab: NavTab,
  detail: DetailRoute | null = null,
): NavHistoryState {
  const safeIndex = Math.max(0, Math.min(state.index, state.entries.length - 1));
  const current = state.entries[safeIndex];
  const sameDetail =
    current?.detail === detail ||
    (current?.detail !== null &&
      detail !== null &&
      current.detail.type === detail.type &&
      current.detail.id === detail.id);

  if (current && current.tab === tab && sameDetail) {
    return { entries: state.entries, index: safeIndex };
  }

  const sliced = state.entries.slice(0, safeIndex + 1);
  const nextEntries = [...sliced, { tab, detail }];
  return {
    entries: nextEntries,
    index: nextEntries.length - 1,
  };
}

export function navBack(state: NavHistoryState): NavHistoryState {
  if (state.index <= 0) return state;
  return { entries: state.entries, index: state.index - 1 };
}

export function navForward(state: NavHistoryState): NavHistoryState {
  if (state.index >= state.entries.length - 1) return state;
  return { entries: state.entries, index: state.index + 1 };
}

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_FREQUENCY_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [6, 5.5, 4, 2, 0.5, 0, 0, 1, 1.5, 2],
  Vocal: [-2, -1.5, -0.5, 1.5, 3.5, 4.5, 3.5, 2, 0.5, -1],
  Electronic: [4.5, 3.5, 1.5, 0, -1, 1, 2.5, 3.5, 4, 3.5],
  Acoustic: [2, 1.5, 1, 0.5, 1.5, 1.5, 2, 2.5, 2, 1],
  'Late Night': [3, 2, 0.5, -1, -1.5, -1, 0.5, 1.5, 2, 1.5],
  Studio: [1, 0.5, 0, -0.5, 0, 0.5, 1, 1.5, 1.5, 1],
};

export const CADENCE_VERSION = '1.0.0v14';

export const STAGE_SCENES = [
  'Aurora',
  'Ember',
  'Ocean',
  'Midnight',
  'Monolith',
  'Neon',
] as const;

export const STAGE_LYRICS_STYLES = [
  { id: 'KINETIC_WORD', label: 'Kinetic 3-Word' },
  { id: 'KARAOKE_LINE', label: 'Full Line Karaoke' },
  { id: 'MINIMALIST', label: 'Minimal Center' },
  { id: 'HIDDEN', label: 'Visualizer Only' },
] as const;

export const STAGE_FONT_DESIGNS = [
  { id: 'ROUNDED', label: 'Rounded' },
  { id: 'SANS', label: 'Modern Sans' },
  { id: 'SERIF', label: 'Editorial Serif' },
  { id: 'MONOSPACED', label: 'Monospace' },
] as const;

export const DEFAULT_SETTINGS: CadenceSettings = {
  audioQuality: 'MAX',
  codecPref: 'OPUS',
  eqEnabled: true,
  eqPreset: 'Studio',
  eqBandsDb: [...EQ_PRESETS.Studio],
  bassBoostStrength: 20,
  loudnessNormalization: true,
  crossfadeSeconds: 3,
  playbackSpeed: 1.0,
  sponsorBlockEnabled: true,
  sponsorBlockCategories: ['sponsor', 'intro', 'outro', 'music_offtopic', 'selfpromo'],
  endlessRadioEnabled: true,
  showRomanization: true,
  autoTranslateLyrics: false,
  lyricsFontScale: 1.0,
  themeAccentMode: 'dynamic',
  animatedNowPlayingGradient: true,
  desktopWallpaperEnabled: false,
  desktopWallpaperDim: 0.25,
  desktopWallpaperShowLyrics: true,
  stageSceneStyle: 'Aurora',
  stageAutoCycle: true,
  stageCycleSeconds: 14,
  stageLyricsStyle: 'KINETIC_WORD',
  stageLyricsScale: 1.0,
  stageFontDesign: 'ROUNDED',
  stageShowAlbumArtBackdrop: true,
  stageBeatIntensity: 1.0,
  stageShowTrackWatermark: true,
  stagePulseOverlayEnabled: true,
  stageShowLockScreenClock: false,
  ambientEdgeLightingEnabled: false,
  ambientEdgeLightingIntensity: 0.85,
  connectRelayUrl: 'wss://cadence-connect.sidhparikh.workers.dev',
  connectDeviceName: 'Cadence Windows PC',
  connectRoomCode: '',
  updateRepo: 'avacado-a/cadence-electron',
  autoCheckUpdates: true,
  minimizeToTray: true,
  globalMediaKeys: true,
  taskbarControls: true,
  launchAtLogin: false,
};

export function sanitizeSavedPlaybackState(raw: unknown): {
  queue: Track[];
  queueIndex: number;
  positionMs: number;
  durationMs: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  volume: number;
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.queue) || obj.queue.length === 0) return null;
  const validQueue = obj.queue.filter(
    (item): item is Track =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as Track).id === 'string' &&
      (item as Track).id.length > 0 &&
      typeof (item as Track).title === 'string' &&
      !(item as Track).isLocal,
  );
  if (validQueue.length === 0) return null;

  const rawIndex = typeof obj.queueIndex === 'number' && Number.isFinite(obj.queueIndex) ? Math.floor(obj.queueIndex) : 0;
  const queueIndex = Math.max(0, Math.min(rawIndex, validQueue.length - 1));
  const trackDur = Math.max(0, validQueue[queueIndex]?.durationMs || 0);
  const rawDuration = typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs) ? Math.max(0, obj.durationMs) : trackDur;
  const durationMs = rawDuration || trackDur;
  const rawPos = typeof obj.positionMs === 'number' && Number.isFinite(obj.positionMs) ? Math.max(0, obj.positionMs) : 0;
  const positionMs = durationMs > 0 ? Math.min(rawPos, durationMs) : rawPos;
  const repeatMode: RepeatMode =
    obj.repeatMode === 'off' || obj.repeatMode === 'one' || obj.repeatMode === 'all'
      ? obj.repeatMode
      : 'all';
  const shuffle = Boolean(obj.shuffle);
  const rawVol = typeof obj.volume === 'number' && Number.isFinite(obj.volume) ? obj.volume : 0.82;
  const volume = Math.max(0, Math.min(1, rawVol));

  return {
    queue: validQueue.slice(0, 80),
    queueIndex,
    positionMs,
    durationMs,
    repeatMode,
    shuffle,
    volume,
  };
}

export function getNextStageScene(
  current: (typeof STAGE_SCENES)[number],
): (typeof STAGE_SCENES)[number] {
  const idx = STAGE_SCENES.indexOf(current);
  return STAGE_SCENES[(idx + 1) % STAGE_SCENES.length];
}

export function formatMs(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.floor(ms)) : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function formatDurationLong(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins} min`;
  return `${hours} hr ${mins} min`;
}

/**
 * Port of Cadence's LrcParser.kt supporting standard [mm:ss.xx] lines
 * and enhanced word-level <mm:ss.xx> karaoke tags.
 */
export function parseLrc(rawLrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const wordRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]*)/g;

  const toMs = (min: string, sec: string, frac?: string): number => {
    const m = parseInt(min, 10);
    const s = parseInt(sec, 10);
    if (!frac) return (m * 60 + s) * 1000;
    const padded = frac.length === 1 ? frac + '00' : frac.length === 2 ? frac + '0' : frac.slice(0, 3);
    return (m * 60 + s) * 1000 + parseInt(padded, 10);
  };

  for (const rawLine of rawLrc.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    lineRegex.lastIndex = 0;
    while ((match = lineRegex.exec(trimmed)) !== null) {
      timestamps.push(toMs(match[1], match[2], match[3]));
    }
    if (timestamps.length === 0) continue;

    const body = trimmed.replace(lineRegex, '').trim();
    if (!body) continue;

    const parsedWords: LyricWord[] = [];
    wordRegex.lastIndex = 0;
    let wMatch: RegExpExecArray | null;
    while ((wMatch = wordRegex.exec(body)) !== null) {
      const startMs = toMs(wMatch[1], wMatch[2], wMatch[3]);
      const text = wMatch[4].trim();
      if (text) {
        parsedWords.push({ startMs, endMs: startMs + 450, text });
      }
    }

    for (let i = 0; i < parsedWords.length - 1; i++) {
      parsedWords[i].endMs = parsedWords[i + 1].startMs;
    }

    const cleanText = parsedWords.length > 0 ? parsedWords.map((w) => w.text).join(' ') : body;

    for (const startMs of timestamps) {
      lines.push({
        startMs,
        text: cleanText,
        words: parsedWords.length > 0 ? parsedWords.map((w) => ({ ...w })) : undefined,
      });
    }
  }

  lines.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < lines.length - 1; i++) {
    lines[i].endMs = lines[i + 1].startMs;
  }
  return lines;
}

export function getActiveLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (positionMs >= lines[i].startMs) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function getActiveWordIndex(line: LyricLine | undefined, positionMs: number): number {
  if (!line?.words || line.words.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < line.words.length; i++) {
    if (positionMs >= line.words[i].startMs) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function findActiveSponsorSegment(
  segments: SponsorSegment[] | undefined,
  positionMs: number,
  enabledCategories: SponsorCategory[],
): SponsorSegment | null {
  if (!segments || segments.length === 0 || enabledCategories.length === 0) return null;
  const allowed = new Set(enabledCategories);
  for (const seg of segments) {
    if (!allowed.has(seg.category)) continue;
    if (positionMs >= seg.startMs && positionMs < seg.endMs - 300) {
      return seg;
    }
  }
  return null;
}

export interface SearchResultBundle {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
}

export function searchCatalog(
  query: string,
  filter: SearchFilter,
  tracks: Track[],
  albums: Album[],
  artists: Artist[],
  playlists: Playlist[],
): SearchResultBundle {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { tracks: [], albums: [], artists: [], playlists: [] };
  }

  const matchedTracks =
    filter === 'all' || filter === 'songs'
      ? tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q) ||
            t.moods.some((m) => m.toLowerCase().includes(q)),
        )
      : [];

  const matchedAlbums =
    filter === 'all' || filter === 'albums'
      ? albums.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            a.artist.toLowerCase().includes(q) ||
            a.genre.toLowerCase().includes(q),
        )
      : [];

  const matchedArtists =
    filter === 'all' || filter === 'artists'
      ? artists.filter(
          (a) => a.name.toLowerCase().includes(q) || a.genre.toLowerCase().includes(q),
        )
      : [];

  const matchedPlaylists =
    filter === 'all' || filter === 'playlists'
      ? playlists.filter(
          (p) => p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q),
        )
      : [];

  return {
    tracks: matchedTracks,
    albums: matchedAlbums,
    artists: matchedArtists,
    playlists: matchedPlaylists,
  };
}

export function filterTracksByMood(tracks: Track[], mood: MoodCategory): Track[] {
  if (mood === 'All') return tracks;
  return tracks.filter((track) => track.moods.includes(mood));
}

export function reorderQueue<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function getNextTrackIndex(
  currentIndex: number,
  queueLength: number,
  repeatMode: RepeatMode,
  shuffle: boolean,
  rng: () => number = Math.random,
): number {
  if (queueLength <= 0) return -1;
  if (repeatMode === 'one') return Math.max(0, currentIndex);
  if (shuffle && queueLength > 1) {
    let candidate = Math.floor(rng() * queueLength);
    if (candidate === currentIndex) {
      candidate = (currentIndex + 1) % queueLength;
    }
    return candidate;
  }
  if (currentIndex + 1 < queueLength) return currentIndex + 1;
  return repeatMode === 'all' ? 0 : -1;
}

export function estimateBitrateKbps(tier: AudioQualityTier): number {
  switch (tier) {
    case 'MAX':
      return 256;
    case 'HIGH':
      return 160;
    case 'MEDIUM':
      return 96;
    case 'LOW':
      return 64;
    case 'AUTO':
    default:
      return 192;
  }
}

export interface ComputedStats {
  totalMs: number;
  totalTracksPlayed: number;
  estimatedDataMb: number;
  topArtists: { artistId: string; name: string; totalMs: number; playCount: number }[];
  topTracks: { trackId: string; title: string; artist: string; artworkUrl: string; playCount: number; totalMs: number }[];
  hourlyDistribution: number[]; // 24 buckets in minutes
  peakHour: number;
}

export function computeListeningStats(
  sessions: ListeningSession[],
  tracks: Track[],
): ComputedStats {
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  let totalMs = 0;
  let estimatedBytes = 0;
  const artistMap = new Map<string, { artistId: string; name: string; totalMs: number; playCount: number }>();
  const trackStatsMap = new Map<
    string,
    { trackId: string; title: string; artist: string; artworkUrl: string; playCount: number; totalMs: number }
  >();
  const hourlyMs = new Array<number>(24).fill(0);

  for (const s of sessions) {
    totalMs += s.durationMs;
    const kbps = estimateBitrateKbps(s.qualityTier);
    estimatedBytes += (s.durationMs / 1000) * ((kbps * 1000) / 8);

    const hour = Math.max(0, Math.min(23, Math.floor(s.hourOfDay)));
    hourlyMs[hour] += s.durationMs;

    const track = trackMap.get(s.trackId);
    if (track) {
      const existingArtist = artistMap.get(track.artistId);
      if (existingArtist) {
        existingArtist.totalMs += s.durationMs;
        existingArtist.playCount += 1;
      } else {
        artistMap.set(track.artistId, {
          artistId: track.artistId,
          name: track.artist,
          totalMs: s.durationMs,
          playCount: 1,
        });
      }

      const existingTrack = trackStatsMap.get(track.id);
      if (existingTrack) {
        existingTrack.totalMs += s.durationMs;
        existingTrack.playCount += 1;
      } else {
        trackStatsMap.set(track.id, {
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          artworkUrl: track.artworkUrl,
          playCount: 1,
          totalMs: s.durationMs,
        });
      }
    }
  }

  const hourlyDistribution = hourlyMs.map((ms) => Math.round(ms / 60000));
  let peakHour = 0;
  for (let i = 1; i < hourlyDistribution.length; i++) {
    if (hourlyDistribution[i] > hourlyDistribution[peakHour]) {
      peakHour = i;
    }
  }

  return {
    totalMs,
    totalTracksPlayed: sessions.length,
    estimatedDataMb: Math.round((estimatedBytes / (1024 * 1024)) * 10) / 10,
    topArtists: Array.from(artistMap.values()).sort((a, b) => b.totalMs - a.totalMs).slice(0, 6),
    topTracks: Array.from(trackStatsMap.values()).sort((a, b) => b.playCount - a.playCount).slice(0, 6),
    hourlyDistribution,
    peakHour,
  };
}

export const DEFAULT_CONNECT_RELAY_URL = 'wss://cadence-connect.sidhparikh.workers.dev';

/**
 * Validates and normalizes a Cadence Connect relay URL into ws:// or wss://.
 * Blocks unsupported schemes (javascript:, file:, data:, etc.).
 */
export function normalizeConnectRelayUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_CONNECT_RELAY_URL;
  let candidate = trimmed;
  if (/^https:\/\//i.test(candidate)) {
    candidate = `wss://${candidate.slice(8)}`;
  } else if (/^http:\/\//i.test(candidate)) {
    candidate = `ws://${candidate.slice(7)}`;
  } else if (!/^wss?:\/\//i.test(candidate)) {
    return null;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') return null;
    if (!parsed.hostname) return null;
    return `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return null;
  }
}

/**
 * Converts an incoming cross-platform Cadence Connect track (macOS, iOS, Android, or Windows)
 * into the Windows Track shape.
 */
export function normalizeConnectTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!id || !title) return null;

  let artist = '';
  if (typeof obj.artist === 'string' && obj.artist.trim()) {
    artist = obj.artist.trim();
  } else if (Array.isArray(obj.artists) && obj.artists.length > 0) {
    artist = obj.artists
      .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      .join(', ');
  }
  if (!artist) artist = 'YouTube Music';

  const durationMs =
    typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs) && obj.durationMs > 0
      ? Math.floor(obj.durationMs)
      : typeof obj.durationSeconds === 'number' &&
          Number.isFinite(obj.durationSeconds) &&
          obj.durationSeconds > 0
        ? Math.floor(obj.durationSeconds * 1000)
        : 210_000;

  const artworkUrl =
    typeof obj.artworkUrl === 'string' && obj.artworkUrl.trim()
      ? obj.artworkUrl.trim()
      : typeof obj.thumbnailUrl === 'string' && obj.thumbnailUrl.trim()
        ? obj.thumbnailUrl.trim()
        : `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;

  const accentColor =
    typeof obj.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.accentColor)
      ? obj.accentColor
      : '#8C7AFF';
  const secondaryAccent =
    typeof obj.secondaryAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.secondaryAccent)
      ? obj.secondaryAccent
      : '#87EDFF';

  return {
    id,
    title,
    artist,
    artistId: typeof obj.artistId === 'string' && obj.artistId ? obj.artistId : `ytm-artist-${id}`,
    album: typeof obj.album === 'string' && obj.album ? obj.album : 'Single',
    albumId: typeof obj.albumId === 'string' ? obj.albumId : '',
    durationMs,
    artworkUrl,
    accentColor,
    secondaryAccent,
    moods: Array.isArray(obj.moods) ? (obj.moods as MoodCategory[]) : ['All'],
    year: typeof obj.year === 'number' && Number.isFinite(obj.year) ? obj.year : 2026,
    bitrateKbps: typeof obj.bitrateKbps === 'number' ? obj.bitrateKbps : 256,
    codec: obj.codec === 'AAC' || obj.codec === 'FLAC' || obj.codec === 'MP3' ? obj.codec : 'Opus',
    lyrics: [],
    playsCount: typeof obj.playsCount === 'number' ? obj.playsCount : 0,
  };
}

/**
 * Serializes a Windows Track with BOTH Windows and upstream Apple/Android fields
 * so Mac, iOS, and Android Cadence clients decode handoffs seamlessly.
 */
export function serializeConnectTrack(track: Track): Record<string, unknown> {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    artists: track.artist
      .split(/,\s*/)
      .map((s) => s.trim())
      .filter(Boolean),
    artistId: track.artistId,
    album: track.album,
    albumId: track.albumId,
    durationMs: track.durationMs,
    durationSeconds: Math.max(0, Math.round(track.durationMs / 1000)),
    artworkUrl: track.artworkUrl,
    thumbnailUrl: track.artworkUrl,
    accentColor: track.accentColor,
    secondaryAccent: track.secondaryAccent,
    isVideo: false,
    likeStatus: 'INDIFFERENT',
    year: track.year,
    bitrateKbps: track.bitrateKbps,
    codec: track.codec,
  };
}

export function isEmbedDisabledError(ytErrorCode: number): boolean {
  return ytErrorCode === 101 || ytErrorCode === 150;
}

function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Picks the closest alternate playable YouTube upload (e.g., official lyric/audio upload)
 * when a rights-holder blocks third-party iframe embedding on the primary video ID (Error 101/150).
 */
export function pickAlternatePlayableTrack(
  target: Pick<Track, 'id' | 'title' | 'artist' | 'durationMs'>,
  candidates: Track[],
  excludeIds: ReadonlySet<string>,
): Track | null {
  const targetTitle = normalizeMatchText(target.title);
  const targetArtist = normalizeMatchText(target.artist.split(/[,&•]/)[0] || '');
  if (!targetTitle) return null;

  const targetIsLive = /\blive\b/.test(target.title.toLowerCase());
  const targetIsKaraoke = /\bkaraoke\b|\binstrumental\b|\bcover\b/.test(target.title.toLowerCase());
  const targetIsRemix = /\bremix\b|\bslowed\b|\bsped up\b/.test(target.title.toLowerCase());

  let bestTrack: Track | null = null;
  let bestScore = -1;

  for (const cand of candidates) {
    if (!cand?.id || cand.id === target.id || excludeIds.has(cand.id)) continue;
    if (!/^[A-Za-z0-9_-]{11}$/.test(cand.id)) continue;

    const candTitle = normalizeMatchText(cand.title);
    const candRawLower = cand.title.toLowerCase();
    const candArtist = normalizeMatchText(cand.artist);

    if (!candTitle) continue;
    if (!candTitle.includes(targetTitle) && !targetTitle.includes(candTitle)) continue;

    let score = 0;
    if (candTitle === targetTitle) score += 45;
    else score += 25;

    if (targetArtist && (candArtist.includes(targetArtist) || candRawLower.includes(targetArtist))) {
      score += 30;
    }

    if (/\blyrics?\b|\baudio\b/.test(candRawLower)) score += 12;
    if (!targetIsLive && /\blive\b/.test(candRawLower)) score -= 25;
    if (!targetIsKaraoke && /\bkaraoke\b|\binstrumental\b|\bcover\b/.test(candRawLower)) score -= 40;
    if (!targetIsRemix && /\bremix\b|\bslowed\b|\bsped up\b|\bnightcore\b/.test(candRawLower)) score -= 30;

    if (target.durationMs > 10_000 && cand.durationMs > 10_000) {
      const diffSec = Math.abs(target.durationMs - cand.durationMs) / 1000;
      if (diffSec <= 15) score += 15;
      else if (diffSec <= 45) score += 6;
      else if (diffSec > 120) score -= 20;
    }

    if (score >= 40 && score > bestScore) {
      bestScore = score;
      bestTrack = cand;
    }
  }

  return bestTrack;
}

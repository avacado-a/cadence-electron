import crypto from 'node:crypto';
import type {
  Album,
  Artist,
  LyricLine,
  LyricWord,
  Playlist,
  SearchFilter,
  SponsorCategory,
  SponsorSegment,
  Track,
} from '../src/models/cadence';
import { parseLrc } from '../src/utils/cadenceLogic';

type JsonDict = Record<string, unknown>;

export interface YtmAuthContext {
  cookie: string;
  sapisid: string;
  authUser: string;
  visitorData: string;
  accountName: string;
  accountHandle: string;
  accountAvatar: string;
}

export interface YtmBrowseItem {
  kind: 'song' | 'album' | 'playlist' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  track?: Track;
}

export interface YtmBrowseSection {
  title: string;
  items: YtmBrowseItem[];
}

export interface YtmMoodChip {
  title: string;
  params: string;
}

export interface YtmFeedResponse {
  sections: YtmBrowseSection[];
  chips: YtmMoodChip[];
  visitorData?: string;
}

export interface YtmDetailResponse {
  type: 'album' | 'playlist' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  tracks: Track[];
  sections?: YtmBrowseSection[];
}

export interface LyricsResponse {
  lines: LyricLine[];
  isSynced: boolean;
  hasWordTiming: boolean;
  source: string;
}

const YTM_CLIENT_CONTEXT = {
  client: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20260301.01.00',
    hl: 'en',
    gl: 'US',
  },
};

const SEARCH_FILTER_PARAMS: Record<SearchFilter, string | undefined> = {
  all: undefined,
  songs: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==',
  albums: 'EgWKAQIYAWoKEAkQBRAKEAMQBA==',
  artists: 'EgWKAQIgAWoKEAkQBRAKEAMQBA==',
  playlists: 'EgeKAQQoAEABagwQDhAKEAMQBRAJEAQ=',
};

const ACCENT_PALETTE: [string, string][] = [
  ['#8C7AFF', '#87EDFF'],
  ['#A98BFF', '#87EDFF'],
  ['#87EDFF', '#8C7AFF'],
  ['#E89B54', '#8C7AFF'],
  ['#E04F5F', '#A98BFF'],
  ['#72C4FF', '#ED87FF'],
];

function accentForId(id: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
}

export function extractSapisid(cookieHeader: string): string {
  for (const rawPair of cookieHeader.split(';')) {
    const trimmed = rawPair.trim();
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if ((key === 'SAPISID' || key === '__Secure-3PAPISID') && value.length > 0) {
      return value;
    }
  }
  return '';
}

export function computeSapisidHash(
  sapisid: string,
  origin = 'https://music.youtube.com',
  timestampSec = Math.floor(Date.now() / 1000),
): string {
  const digest = crypto
    .createHash('sha1')
    .update(`${timestampSec} ${sapisid} ${origin}`)
    .digest('hex');
  return `SAPISIDHASH ${timestampSec}_${digest}`;
}

/**
 * Matches upstream Cadence AuthStore.swift connectAccountKey formula so
 * Windows, macOS, iOS, and Android join the exact same Connect relay room.
 */
export function computeConnectAccountKey(seed: string): string {
  const normalized = seed.trim().toLowerCase();
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 32);
}

/**
 * Strictly validates that an upstream audio stream URL points to HTTPS *.googlevideo.com
 * to prevent open proxy / SSRF abuse.
 */
export function isAllowedAudioProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith('.googlevideo.com') && host.length > '.googlevideo.com'.length;
  } catch {
    return false;
  }
}

export interface ResolvedAudioStream {
  videoId: string;
  url: string;
  mimeType: string;
  bitrate: number;
  contentLength: number;
  sourceClient: string;
  userAgent: string;
  expiresAtMs: number;
}

export type ResolveAudioStreamResult =
  | { ok: true; stream: ResolvedAudioStream }
  | { ok: false; status: string; reason: string };

interface InnerTubeStreamClient {
  name: string;
  clientName: string;
  clientVersion: string;
  clientIdHeader: string;
  userAgent: string;
  osName: string;
  osVersion: string;
  deviceModel: string;
  useAuth: boolean;
}

const STREAM_CLIENTS: InnerTubeStreamClient[] = [
  {
    name: 'IOS',
    clientName: 'IOS',
    clientVersion: '20.10.4',
    clientIdHeader: '5',
    userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_2_1 like Mac OS X)',
    osName: 'iPhone',
    osVersion: '18.2.1.22D72',
    deviceModel: 'iPhone16,2',
    useAuth: false,
  },
  {
    name: 'ANDROID_VR',
    clientName: 'ANDROID_VR',
    clientVersion: '1.60.19',
    clientIdHeader: '28',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; Quest 3 Build/SQ3A.220605.009.A1) gzip',
    osName: 'Android',
    osVersion: '12L',
    deviceModel: 'Quest 3',
    useAuth: false,
  },
  {
    name: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    clientVersion: '2.0',
    clientIdHeader: '85',
    userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
    osName: 'SmartTV',
    osVersion: '1.0',
    deviceModel: 'SmartTV',
    useAuth: true,
  },
  {
    name: 'TVHTML5',
    clientName: 'TVHTML5',
    clientVersion: '7.20250101.00.00',
    clientIdHeader: '7',
    userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
    osName: 'SmartTV',
    osVersion: '1.0',
    deviceModel: 'SmartTV',
    useAuth: true,
  },
  {
    name: 'IOS_AUTH',
    clientName: 'IOS',
    clientVersion: '20.10.4',
    clientIdHeader: '5',
    userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_2_1 like Mac OS X)',
    osName: 'iPhone',
    osVersion: '18.2.1.22D72',
    deviceModel: 'iPhone16,2',
    useAuth: true,
  },
];

const streamCache = new Map<string, ResolvedAudioStream>();
const STREAM_CACHE_MAX = 80;
const STREAM_TTL_MS = 20 * 60 * 1000;

function pickBestAudioFormat(adaptiveFormats: unknown[]): {
  url: string;
  mimeType: string;
  bitrate: number;
  contentLength: number;
} | null {
  const candidates: {
    url: string;
    mimeType: string;
    bitrate: number;
    contentLength: number;
    isMp4: boolean;
  }[] = [];

  for (const raw of adaptiveFormats) {
    const fmt = asDict(raw);
    if (!fmt) continue;
    const url = typeof fmt.url === 'string' ? fmt.url : '';
    const mimeType = typeof fmt.mimeType === 'string' ? fmt.mimeType : '';
    if (!url || !mimeType.startsWith('audio/')) continue;
    if (!isAllowedAudioProxyUrl(url)) continue;

    const isMp4 = mimeType.includes('audio/mp4');
    const isWebm = mimeType.includes('audio/webm');
    if (!isMp4 && !isWebm) continue;

    const bitrate = typeof fmt.bitrate === 'number' ? fmt.bitrate : 0;
    const contentLengthRaw = fmt.contentLength;
    const contentLength =
      typeof contentLengthRaw === 'string'
        ? parseInt(contentLengthRaw, 10) || 0
        : typeof contentLengthRaw === 'number'
          ? contentLengthRaw
          : 0;

    candidates.push({ url, mimeType, bitrate, contentLength, isMp4 });
  }

  if (candidates.length === 0) return null;

  // Prefer MP4/AAC for universal Electron/Chromium <audio> playback, then highest bitrate
  candidates.sort((a, b) => {
    if (a.isMp4 !== b.isMp4) return a.isMp4 ? -1 : 1;
    return b.bitrate - a.bitrate;
  });

  const best = candidates[0];
  return {
    url: best.url,
    mimeType: best.mimeType,
    bitrate: best.bitrate,
    contentLength: best.contentLength,
  };
}

/**
 * Port of upstream Cadence StreamResolver.swift:
 * Resolves a direct googlevideo.com audio stream using InnerTube player clients
 * (IOS -> ANDROID_VR -> TVHTML5_SIMPLY_EMBEDDED_PLAYER -> TVHTML5 -> IOS_AUTH).
 */
export async function resolveYtmAudioStream(
  videoId: string,
  auth?: YtmAuthContext | null,
  forceRefresh = false,
): Promise<ResolveAudioStreamResult> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return { ok: false, status: 'INVALID_ID', reason: 'Invalid YouTube video ID.' };
  }

  const cacheKey = `${videoId}:${auth?.sapisid ? 'auth' : 'anon'}`;
  if (!forceRefresh) {
    const cached = streamCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now() + 30_000) {
      return { ok: true, stream: cached };
    }
  }

  let lastStatus = 'UNAVAILABLE';
  let lastReason = 'No playable direct audio stream found for this track.';

  for (const client of STREAM_CLIENTS) {
    if (client.useAuth && (!auth?.cookie || !auth?.sapisid)) {
      continue;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': client.userAgent,
      'X-YouTube-Client-Name': client.clientIdHeader,
      'X-YouTube-Client-Version': client.clientVersion,
    };
    if (auth?.visitorData) {
      headers['X-Goog-Visitor-Id'] = auth.visitorData;
    }
    if (client.useAuth && auth?.cookie && auth?.sapisid) {
      headers.Cookie = auth.cookie;
      headers.Authorization = computeSapisidHash(auth.sapisid, 'https://www.youtube.com');
      headers['X-Goog-AuthUser'] = auth.authUser || '0';
      headers.Origin = 'https://www.youtube.com';
    }

    const body = {
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      context: {
        client: {
          clientName: client.clientName,
          clientVersion: client.clientVersion,
          osName: client.osName,
          osVersion: client.osVersion,
          deviceModel: client.deviceModel,
          hl: 'en',
          gl: 'US',
        },
      },
    };

    try {
      const resp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(7000),
      });
      if (!resp.ok) {
        lastStatus = `HTTP_${resp.status}`;
        lastReason = `YouTube player endpoint returned HTTP ${resp.status} for ${client.name}.`;
        continue;
      }

      const json = (await resp.json()) as JsonDict;
      const playability = asDict(json.playabilityStatus);
      const status = typeof playability?.status === 'string' ? playability.status : 'UNKNOWN';
      const reason = typeof playability?.reason === 'string' ? playability.reason : '';

      if (status !== 'OK') {
        lastStatus = status;
        if (reason) lastReason = reason;
        continue;
      }

      const streamingData = asDict(json.streamingData);
      const adaptiveFormats = asArray(streamingData?.adaptiveFormats);
      const formats = asArray(streamingData?.formats);
      const best =
        pickBestAudioFormat(adaptiveFormats) ??
        pickBestAudioFormat(formats);

      if (!best) {
        lastStatus = 'NO_DIRECT_URL';
        lastReason = `No direct audio URL returned by ${client.name}.`;
        continue;
      }

      const expiresInSec =
        typeof streamingData?.expiresInSeconds === 'string'
          ? parseInt(streamingData.expiresInSeconds, 10) || 0
          : typeof streamingData?.expiresInSeconds === 'number'
            ? streamingData.expiresInSeconds
            : 0;
      const ttlMs =
        expiresInSec > 120 ? Math.min(STREAM_TTL_MS, (expiresInSec - 60) * 1000) : STREAM_TTL_MS;

      const stream: ResolvedAudioStream = {
        videoId,
        url: best.url,
        mimeType: best.mimeType,
        bitrate: best.bitrate,
        contentLength: best.contentLength,
        sourceClient: client.name,
        userAgent: client.userAgent,
        expiresAtMs: Date.now() + ttlMs,
      };

      if (streamCache.size >= STREAM_CACHE_MAX) {
        const oldestKey = streamCache.keys().next().value;
        if (oldestKey) streamCache.delete(oldestKey);
      }
      streamCache.set(cacheKey, stream);
      return { ok: true, stream };
    } catch (err) {
      lastStatus = 'NETWORK_ERROR';
      lastReason = err instanceof Error ? err.message : 'Failed to reach YouTube player endpoint.';
    }
  }

  return { ok: false, status: lastStatus, reason: lastReason };
}

function asDict(val: unknown): JsonDict | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as JsonDict) : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function walkDict(node: unknown, visit: (dict: JsonDict) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkDict(item, visit);
    return;
  }
  const dict = node as JsonDict;
  visit(dict);
  for (const val of Object.values(dict)) {
    walkDict(val, visit);
  }
}

function extractText(obj: unknown): string {
  const dict = asDict(obj);
  if (!dict) return '';
  if (typeof dict.simpleText === 'string') return dict.simpleText;
  const runs = asArray(dict.runs);
  if (runs.length > 0) {
    return runs
      .map((r) => {
        const rd = asDict(r);
        return typeof rd?.text === 'string' ? rd.text : '';
      })
      .join('');
  }
  return '';
}

function upgradeThumbUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  if (url.includes('lh3.googleusercontent.com') && /=w\d+-h\d+/.test(url)) {
    return url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj');
  }
  return url;
}

function extractThumbnail(obj: unknown): string {
  let best = '';
  let bestWidth = 0;
  walkDict(obj, (d) => {
    const thumbs = asArray(d.thumbnails);
    for (const t of thumbs) {
      const td = asDict(t);
      const url = typeof td?.url === 'string' ? td.url : '';
      const width = typeof td?.width === 'number' ? td.width : 0;
      if (url && width >= bestWidth) {
        best = url;
        bestWidth = width;
      }
    }
  });
  return upgradeThumbUrl(best);
}

function parseDurationTextToMs(text: string): number {
  const match = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return 210_000;
  if (match[3]) {
    const h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const s = parseInt(match[3], 10);
    return (h * 3600 + m * 60 + s) * 1000;
  }
  const m = parseInt(match[1], 10);
  const s = parseInt(match[2], 10);
  return (m * 60 + s) * 1000;
}

function extractFlexRuns(flexCol: unknown): { text: string; browseId?: string }[] {
  const col = asDict(flexCol);
  const renderer = asDict(col?.musicResponsiveListItemFlexColumnRenderer);
  const textDict = asDict(renderer?.text);
  const runs = asArray(textDict?.runs);
  return runs
    .map((r) => {
      const rd = asDict(r);
      const text = typeof rd?.text === 'string' ? rd.text : '';
      const nav = asDict(rd?.navigationEndpoint);
      const browse = asDict(nav?.browseEndpoint);
      const browseId = typeof browse?.browseId === 'string' ? browse.browseId : undefined;
      return { text, browseId };
    })
    .filter((r) => r.text.length > 0);
}

function buildYtmTrack(params: {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  durationMs?: number;
  artworkUrl: string;
}): Track {
  const [accentColor, secondaryAccent] = accentForId(params.id);
  const highResArt =
    params.artworkUrl || `https://i.ytimg.com/vi/${encodeURIComponent(params.id)}/hqdefault.jpg`;
  return {
    id: params.id,
    title: params.title,
    artist: params.artist || 'YouTube Music',
    artistId: params.artistId || `ytm-artist-${params.id}`,
    album: params.album || 'Single',
    albumId: params.albumId || '',
    durationMs: params.durationMs && params.durationMs > 1000 ? params.durationMs : 210_000,
    artworkUrl: highResArt,
    accentColor,
    secondaryAccent,
    moods: ['All'],
    year: 2026,
    bitrateKbps: 256,
    codec: 'Opus',
    lyrics: [],
    playsCount: 0,
  };
}

function parseResponsiveListItem(
  d: JsonDict,
  fallbackAlbum?: { id: string; title: string; artist?: string; artworkUrl?: string },
): YtmBrowseItem | null {
  const cols = asArray(d.flexColumns);
  if (cols.length === 0) return null;

  const firstRuns = extractFlexRuns(cols[0]);
  const title = firstRuns.map((r) => r.text).join('').trim();
  if (!title) return null;

  const secondRuns = cols.length > 1 ? extractFlexRuns(cols[1]) : [];
  const fixedCols = asArray(d.fixedColumns);
  const fixedText = fixedCols
    .map((fc) => {
      const fcd = asDict(fc);
      const r = asDict(fcd?.musicResponsiveListItemFixedColumnRenderer);
      return extractText(r?.text);
    })
    .join(' ');

  const subtitleParts = secondRuns.map((r) => r.text).join('').trim();
  let durationMs = parseDurationTextToMs(fixedText || subtitleParts);

  let artist = '';
  let artistId = '';
  let album = fallbackAlbum?.title || '';
  let albumId = fallbackAlbum?.id || '';

  const cleanTokens = secondRuns
    .map((r) => ({ ...r, text: r.text.trim() }))
    .filter(
      (r) =>
        r.text &&
        r.text !== '•' &&
        r.text !== '·' &&
        r.text !== ',' &&
        r.text !== '&' &&
        !/^(Song|Video|Album|Single|EP|Artist|Playlist)$/i.test(r.text) &&
        !/^\d+:\d{2}$/.test(r.text) &&
        !/plays?$/i.test(r.text) &&
        !/views?$/i.test(r.text),
    );

  for (const tok of cleanTokens) {
    if (tok.browseId?.startsWith('UC') && !artist) {
      artist = tok.text;
      artistId = tok.browseId;
    } else if ((tok.browseId?.startsWith('MPREb_') || tok.browseId?.startsWith('OLAK')) && !album) {
      album = tok.text;
      albumId = tok.browseId;
    }
  }
  if (!artist && cleanTokens.length > 0) {
    artist = cleanTokens[0].text;
  }
  if (!artist && fallbackAlbum?.artist) {
    artist = fallbackAlbum.artist;
  }

  const thumb = extractThumbnail(d.thumbnail) || fallbackAlbum?.artworkUrl || '';

  // Find videoId from overlay play button, playlistItemData, or first column navigationEndpoint
  let videoId = '';
  const playlistItemData = asDict(d.playlistItemData);
  if (typeof playlistItemData?.videoId === 'string') {
    videoId = playlistItemData.videoId;
  }
  if (!videoId) {
    const overlay = asDict(d.overlay);
    const thumbOverlay = asDict(overlay?.musicItemThumbnailOverlayRenderer);
    const content = asDict(thumbOverlay?.content);
    const playBtn = asDict(content?.musicPlayButtonRenderer);
    const navEp = asDict(playBtn?.playNavigationEndpoint);
    const watchEp = asDict(navEp?.watchEndpoint);
    if (typeof watchEp?.videoId === 'string') {
      videoId = watchEp.videoId;
    }
  }
  if (!videoId) {
    walkDict(cols[0], (dict) => {
      const watch = asDict(dict.watchEndpoint);
      if (!videoId && typeof watch?.videoId === 'string') {
        videoId = watch.videoId;
      }
    });
  }

  if (videoId) {
    const track = buildYtmTrack({
      id: videoId,
      title,
      artist,
      artistId,
      album,
      albumId,
      durationMs,
      artworkUrl: thumb,
    });
    return {
      kind: 'song',
      id: videoId,
      title,
      subtitle: `${track.artist}${album ? ` · ${album}` : ''}`,
      artworkUrl: track.artworkUrl,
      track,
    };
  }

  const nav = asDict(d.navigationEndpoint);
  const browse = asDict(nav?.browseEndpoint);
  const browseId = typeof browse?.browseId === 'string' ? browse.browseId : '';
  if (!browseId) return null;

  if (browseId.startsWith('MPREb_') || browseId.startsWith('OLAK')) {
    return { kind: 'album', id: browseId, title, subtitle: subtitleParts, artworkUrl: thumb };
  }
  if (browseId.startsWith('UC')) {
    return { kind: 'artist', id: browseId, title, subtitle: subtitleParts, artworkUrl: thumb };
  }
  return { kind: 'playlist', id: browseId, title, subtitle: subtitleParts, artworkUrl: thumb };
}

function parseTwoRowItem(d: JsonDict): YtmBrowseItem | null {
  const title = extractText(d.title).trim();
  if (!title) return null;
  const subtitle = extractText(d.subtitle).trim();
  const thumb = extractThumbnail(d.thumbnailRenderer);
  const nav = asDict(d.navigationEndpoint);
  const watch = asDict(nav?.watchEndpoint);
  if (typeof watch?.videoId === 'string') {
    const cleanArtist = subtitle.split('•')[0]?.trim() || subtitle || 'YouTube Music';
    const track = buildYtmTrack({
      id: watch.videoId,
      title,
      artist: cleanArtist,
      artworkUrl: thumb,
    });
    return {
      kind: 'song',
      id: watch.videoId,
      title,
      subtitle,
      artworkUrl: track.artworkUrl,
      track,
    };
  }

  const browse = asDict(nav?.browseEndpoint);
  const browseId = typeof browse?.browseId === 'string' ? browse.browseId : '';
  if (!browseId) return null;

  if (browseId.startsWith('MPREb_') || browseId.startsWith('OLAK')) {
    return { kind: 'album', id: browseId, title, subtitle, artworkUrl: thumb };
  }
  if (browseId.startsWith('UC')) {
    return { kind: 'artist', id: browseId, title, subtitle, artworkUrl: thumb };
  }
  return { kind: 'playlist', id: browseId, title, subtitle, artworkUrl: thumb };
}

function parseShelfItem(
  wrapper: unknown,
  fallbackAlbum?: { id: string; title: string; artist?: string; artworkUrl?: string },
): YtmBrowseItem | null {
  const w = asDict(wrapper);
  if (!w) return null;
  const twoRow = asDict(w.musicTwoRowItemRenderer);
  if (twoRow) return parseTwoRowItem(twoRow);
  const resp = asDict(w.musicResponsiveListItemRenderer);
  if (resp) return parseResponsiveListItem(resp, fallbackAlbum);
  return null;
}

function parseSections(
  root: JsonDict,
  fallbackAlbum?: { id: string; title: string; artist?: string; artworkUrl?: string },
): YtmBrowseSection[] {
  const sections: YtmBrowseSection[] = [];
  walkDict(root, (dict) => {
    const carousel = asDict(dict.musicCarouselShelfRenderer);
    if (carousel) {
      const header = asDict(asDict(carousel.header)?.musicCarouselShelfBasicHeaderRenderer);
      const title = extractText(header?.title) || 'Recommended';
      const items = asArray(carousel.contents)
        .map((c) => parseShelfItem(c, fallbackAlbum))
        .filter((x): x is YtmBrowseItem => Boolean(x));
      if (items.length > 0) sections.push({ title, items });
      return;
    }

    const shelf = asDict(dict.musicShelfRenderer);
    if (shelf) {
      const title = extractText(shelf.title) || 'Tracks';
      const items = asArray(shelf.contents)
        .map((c) => parseShelfItem(c, fallbackAlbum))
        .filter((x): x is YtmBrowseItem => Boolean(x));
      if (items.length > 0) sections.push({ title, items });
      return;
    }

    const playlistShelf = asDict(dict.musicPlaylistShelfRenderer);
    if (playlistShelf) {
      const items = asArray(playlistShelf.contents)
        .map((c) => parseShelfItem(c, fallbackAlbum))
        .filter((x): x is YtmBrowseItem => Boolean(x));
      if (items.length > 0) sections.push({ title: 'Tracks', items });
      return;
    }

    const card = asDict(dict.musicCardShelfRenderer);
    if (card) {
      const title = extractText(card.title).trim();
      const subtitle = extractText(card.subtitle).trim();
      const thumb = extractThumbnail(card.thumbnail);
      const onTap = asDict(card.onTap);
      const watch = asDict(onTap?.watchEndpoint);
      const browse = asDict(onTap?.browseEndpoint);
      const cardItems: YtmBrowseItem[] = [];

      if (title && typeof watch?.videoId === 'string') {
        const parts = subtitle
          .split(/[•·]/)
          .map((s) => s.trim())
          .filter(Boolean);
        const durationToken = parts.find((p) => /^\d{1,2}:\d{2}(?::\d{2})?$/.test(p)) ?? '';
        const durationMs = durationToken ? parseDurationTextToMs(durationToken) : 210_000;
        const artistParts = parts.filter(
          (p) =>
            !/^(Song|Video|Album|Single|EP|Artist|Playlist)$/i.test(p) &&
            !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(p) &&
            !/plays?$/i.test(p) &&
            !/views?$/i.test(p),
        );
        const cleanArtist = artistParts[0] || 'YouTube Music';
        const track = buildYtmTrack({
          id: watch.videoId,
          title,
          artist: cleanArtist,
          durationMs,
          artworkUrl: thumb,
        });
        cardItems.push({
          kind: 'song',
          id: watch.videoId,
          title,
          subtitle: cleanArtist,
          artworkUrl: track.artworkUrl,
          track,
        });
      } else if (title && typeof browse?.browseId === 'string') {
        const browseId = browse.browseId;
        const kind = browseId.startsWith('UC')
          ? 'artist'
          : browseId.startsWith('MPREb_') || browseId.startsWith('OLAK')
            ? 'album'
            : 'playlist';
        cardItems.push({ kind, id: browseId, title, subtitle, artworkUrl: thumb });
      }

      const nested = asArray(card.contents)
        .map((c) => parseShelfItem(c, fallbackAlbum))
        .filter((x): x is YtmBrowseItem => Boolean(x));
      if (cardItems.length > 0 || nested.length > 0) {
        sections.unshift({
          title: 'Top Result',
          items: [...cardItems, ...nested],
        });
      }
      return;
    }

    const itemSection = asDict(dict.itemSectionRenderer);
    if (itemSection) {
      const directItems = asArray(itemSection.contents)
        .map((c) => parseShelfItem(c, fallbackAlbum))
        .filter((x): x is YtmBrowseItem => Boolean(x));
      if (directItems.length > 0) {
        sections.push({ title: 'Results', items: directItems });
      }
    }

    const grid = asDict(dict.gridRenderer);
    if (grid) {
      const header = asDict(asDict(grid.header)?.gridHeaderRenderer);
      const title = extractText(header?.title) || 'Library';
      const items = asArray(grid.items)
        .map((c) => parseShelfItem(c, fallbackAlbum))
        .filter((x): x is YtmBrowseItem => Boolean(x));
      if (items.length > 0) sections.push({ title, items });
    }
  });
  return sections;
}

function parseChips(root: JsonDict): YtmMoodChip[] {
  const seen = new Set<string>();
  const chips: YtmMoodChip[] = [];
  walkDict(root, (dict) => {
    const chip = asDict(dict.chipCloudChipRenderer);
    if (chip) {
      const title = extractText(chip.text).trim();
      const nav = asDict(chip.navigationEndpoint);
      const browse = asDict(nav?.browseEndpoint);
      const params = typeof browse?.params === 'string' ? browse.params : '';
      if (title && params && !seen.has(title)) {
        seen.add(title);
        chips.push({ title, params });
      }
    }
  });
  return chips;
}

async function postInnerTube(
  endpoint: string,
  extraBody: JsonDict,
  auth?: YtmAuthContext | null,
): Promise<JsonDict | null> {
  const url = `https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Origin: 'https://music.youtube.com',
    'X-Origin': 'https://music.youtube.com',
    Referer: 'https://music.youtube.com/',
    'X-YouTube-Client-Name': '67',
    'X-YouTube-Client-Version': '1.20260301.01.00',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  };

  if (auth?.visitorData) {
    headers['X-Goog-Visitor-Id'] = auth.visitorData;
  }
  if (auth?.cookie && auth?.sapisid) {
    headers.Cookie = auth.cookie;
    headers.Authorization = computeSapisidHash(auth.sapisid);
    headers['X-Goog-AuthUser'] = auth.authUser || '0';
  }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ context: YTM_CLIENT_CONTEXT, ...extraBody }),
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as JsonDict;
  } catch {
    return null;
  }
}

export async function fetchYtmHome(
  params?: string,
  auth?: YtmAuthContext | null,
): Promise<YtmFeedResponse> {
  const body: JsonDict = { browseId: 'FEmusic_home' };
  if (params) body.params = params;
  const root = await postInnerTube('browse', body, auth);
  if (!root) return { sections: [], chips: [] };

  const respCtx = asDict(root.responseContext);
  const visitorData = typeof respCtx?.visitorData === 'string' ? respCtx.visitorData : undefined;
  return {
    sections: parseSections(root),
    chips: parseChips(root),
    visitorData,
  };
}

export async function fetchYtmExplore(auth?: YtmAuthContext | null): Promise<YtmFeedResponse> {
  const root = await postInnerTube('browse', { browseId: 'FEmusic_explore' }, auth);
  if (!root) return { sections: [], chips: [] };
  return {
    sections: parseSections(root),
    chips: parseChips(root),
  };
}

export async function fetchYtmLibrary(auth?: YtmAuthContext | null): Promise<YtmFeedResponse> {
  if (!auth?.cookie || !auth?.sapisid) {
    return { sections: [], chips: [] };
  }
  const root = await postInnerTube('browse', { browseId: 'FEmusic_library_landing' }, auth);
  if (!root) return { sections: [], chips: [] };
  return {
    sections: parseSections(root),
    chips: [],
  };
}

export async function fetchYtmSearch(
  query: string,
  filter: SearchFilter = 'all',
  auth?: YtmAuthContext | null,
): Promise<{ sections: YtmBrowseSection[]; tracks: Track[]; albums: Album[]; artists: Artist[]; playlists: Playlist[] }> {
  const body: JsonDict = { query };
  const filterParam = SEARCH_FILTER_PARAMS[filter];
  if (filterParam) body.params = filterParam;
  const [root, songsRoot] = await Promise.all([
    postInnerTube('search', body, auth),
    filter === 'all'
      ? postInnerTube('search', { query, params: SEARCH_FILTER_PARAMS.songs }, auth).catch(() => null)
      : Promise.resolve(null),
  ]);
  if (!root) return { sections: [], tracks: [], albums: [], artists: [], playlists: [] };

  const sections = parseSections(root);

  // Upstream Cadence v3 Combined All Search: merge extra song matches into Songs shelf right after Top Result
  if (songsRoot) {
    const songSections = parseSections(songsRoot);
    const extraSongs = songSections
      .flatMap((s) => s.items)
      .filter((item) => item.kind === 'song' && Boolean(item.track));
    if (extraSongs.length > 0) {
      const existingIdx = sections.findIndex((s) => s.title.toLowerCase() === 'songs');
      if (existingIdx >= 0) {
        const merged = [...sections[existingIdx].items];
        const existingIds = new Set(merged.map((i) => i.id));
        for (const song of extraSongs) {
          if (!existingIds.has(song.id)) {
            existingIds.add(song.id);
            merged.push(song);
          }
        }
        sections[existingIdx] = { title: sections[existingIdx].title, items: merged };
      } else {
        const insertIdx = sections[0]?.title === 'Top Result' ? 1 : 0;
        sections.splice(insertIdx, 0, { title: 'Songs', items: extraSongs });
      }
    }
  }

  const tracks: Track[] = [];
  const albums: Album[] = [];
  const artists: Artist[] = [];
  const playlists: Playlist[] = [];
  const seenTrackIds = new Set<string>();

  for (const sec of sections) {
    for (const item of sec.items) {
      if (item.kind === 'song' && item.track && !seenTrackIds.has(item.id)) {
        seenTrackIds.add(item.id);
        tracks.push(item.track);
      } else if (item.kind === 'album') {
        const [accentColor, secondaryAccent] = accentForId(item.id);
        albums.push({
          id: item.id,
          title: item.title,
          artist: item.subtitle.replace(/^Album\s*•\s*/i, '') || 'YouTube Music',
          artistId: '',
          year: 2026,
          genre: 'Album',
          artworkUrl: item.artworkUrl,
          accentColor,
          secondaryAccent,
          description: item.subtitle,
          trackIds: [],
        });
      } else if (item.kind === 'artist') {
        const [accentColor] = accentForId(item.id);
        artists.push({
          id: item.id,
          name: item.title,
          genre: 'Artist',
          monthlyListeners: item.subtitle || 'YouTube Music Artist',
          artworkUrl: item.artworkUrl,
          accentColor,
          bio: item.subtitle,
        });
      } else if (item.kind === 'playlist') {
        const [accentColor] = accentForId(item.id);
        playlists.push({
          id: item.id,
          title: item.title,
          subtitle: item.subtitle || 'YouTube Music Playlist',
          artworkUrl: item.artworkUrl,
          accentColor,
          trackIds: [],
        });
      }
    }
  }

  return { sections, tracks, albums, artists, playlists };
}

export async function fetchYtmDetail(
  browseId: string,
  auth?: YtmAuthContext | null,
): Promise<YtmDetailResponse | null> {
  const root = await postInnerTube('browse', { browseId }, auth);
  if (!root) return null;

  let title = '';
  let subtitle = '';
  let artworkUrl = '';

  walkDict(root, (d) => {
    const hdr =
      asDict(d.musicResponsiveHeaderRenderer) ||
      asDict(d.musicDetailHeaderRenderer) ||
      asDict(d.musicImmersiveHeaderRenderer) ||
      asDict(d.musicVisualHeaderRenderer);
    if (hdr && !title) {
      title = extractText(hdr.title).trim();
      subtitle =
        extractText(hdr.subtitle).trim() ||
        extractText(hdr.straplineTextOne).trim() ||
        extractText(hdr.description).trim();
      artworkUrl = extractThumbnail(hdr.thumbnail || hdr.foregroundThumbnail);
    }
  });

  const type: 'album' | 'playlist' | 'artist' = browseId.startsWith('UC')
    ? 'artist'
    : browseId.startsWith('MPREb_') || browseId.startsWith('OLAK')
      ? 'album'
      : 'playlist';

  const sections = parseSections(root, {
    id: browseId,
    title: title || 'Collection',
    artist: subtitle.split('•')[0]?.trim(),
    artworkUrl,
  });

  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const sec of sections) {
    for (const item of sec.items) {
      if (item.kind === 'song' && item.track && !seen.has(item.id)) {
        seen.add(item.id);
        tracks.push(item.track);
      }
    }
  }

  return {
    type,
    id: browseId,
    title: title || 'YouTube Music',
    subtitle: subtitle || (type === 'artist' ? 'Artist' : `${tracks.length} tracks`),
    artworkUrl: artworkUrl || tracks[0]?.artworkUrl || '',
    tracks,
    sections,
  };
}

export async function fetchYtmUpNext(
  videoId: string,
  auth?: YtmAuthContext | null,
): Promise<Track[]> {
  const root = await postInnerTube(
    'next',
    { videoId, isAudioOnly: true, enablePersistentPlaylistPanel: true },
    auth,
  );
  if (!root) return [];

  const tracks: Track[] = [];
  const seen = new Set<string>();

  walkDict(root, (d) => {
    const item = asDict(d.playlistPanelVideoRenderer);
    if (!item) return;
    const vid = typeof item.videoId === 'string' ? item.videoId : '';
    if (!vid || seen.has(vid)) return;
    const title = extractText(item.title).trim();
    if (!title) return;
    const byline = extractText(item.shortBylineText) || extractText(item.longBylineText);
    const artist = byline.split('•')[0]?.trim() || 'YouTube Music';
    const durText = extractText(item.lengthText);
    const thumb = extractThumbnail(item.thumbnail);
    seen.add(vid);
    tracks.push(
      buildYtmTrack({
        id: vid,
        title,
        artist,
        durationMs: parseDurationTextToMs(durText),
        artworkUrl: thumb,
      }),
    );
  });

  return tracks.slice(0, 25);
}

export async function fetchYtmAccountInfo(
  auth: YtmAuthContext,
): Promise<{ accountName: string; accountHandle: string; accountAvatar: string; isSignedIn: boolean }> {
  const root = await postInnerTube('account/account_menu', {}, auth);
  if (!root) {
    return { accountName: '', accountHandle: '', accountAvatar: '', isSignedIn: false };
  }

  let accountName = '';
  let accountHandle = '';
  let accountAvatar = '';

  walkDict(root, (d) => {
    const header = asDict(d.activeAccountHeaderRenderer);
    if (header && !accountName) {
      accountName = extractText(header.accountName).trim();
      accountHandle = extractText(header.channelHandle).trim() || extractText(header.email).trim();
      accountAvatar = extractThumbnail(header.accountPhoto);
    }
  });

  return {
    accountName,
    accountHandle,
    accountAvatar,
    isSignedIn: Boolean(accountName),
  };
}

function cleanTrackTitle(title: string): string {
  return title
    .replace(/\s*\((official\s*(music\s*)?video|lyric\s*video|audio|hd|4k|remastered.*?)\)/gi, '')
    .replace(/\s*\[(official\s*(music\s*)?video|lyric\s*video|audio|hd|4k)\]/gi, '')
    .replace(/\s*ft\.?\s+.+$/i, '')
    .replace(/\s*feat\.?\s+.+$/i, '')
    .trim();
}

function cleanArtistName(artist: string): string {
  return artist
    .replace(/\s*-\s*Topic$/i, '')
    .split(/[,&•]/)[0]
    .trim();
}

function synthesizeWordTiming(lines: LyricLine[]): LyricLine[] {
  return lines.map((line, idx) => {
    if (line.words && line.words.length > 0) return line;
    const tokens = line.text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return line;
    const nextStart = idx + 1 < lines.length ? lines[idx + 1].startMs : line.startMs + 3500;
    const rawEnd = line.endMs ?? nextStart;
    const windowMs = Math.max(600, Math.min(Math.max(1200, tokens.length * 420), rawEnd - line.startMs));
    const weights = tokens.map((tok) => tok.length + (/[,.!?]$/.test(tok) ? 1.5 : 0));
    const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));
    let cursor = line.startMs;
    const words: LyricWord[] = tokens.map((tok, wIdx) => {
      const dur = windowMs * (weights[wIdx] / totalWeight);
      const startMs = Math.round(cursor);
      const endMs = Math.max(startMs + 60, Math.round(cursor + dur));
      cursor += dur;
      return { startMs, endMs, text: tok };
    });
    return { ...line, words };
  });
}

/**
 * Port of Cadence's LyricsAndSponsorClient.swift:
 * 1. LyricsPlus (Apple Music / Musixmatch word-level syllable sync)
 * 2. LRCLIB (exact match + search fallback)
 */
export async function fetchRealLyrics(
  title: string,
  artist: string,
  durationSec = 0,
): Promise<LyricsResponse> {
  const cleanedTitle = cleanTrackTitle(title);
  const cleanedArtist = cleanArtistName(artist);

  // 1. LyricsPlus (Apple Music word-synced lyrics)
  try {
    const qs = new URLSearchParams({
      title: cleanedTitle,
      artist: cleanedArtist,
      source: 'apple,lyricsplus,musixmatch',
    });
    if (durationSec > 0) qs.set('duration', String(Math.round(durationSec)));
    const resp = await fetch(`https://lyricsplus.binimum.org/v2/lyrics/get?${qs.toString()}`, {
      signal: AbortSignal.timeout(5500),
    });
    if (resp.ok) {
      const root = (await resp.json()) as JsonDict;
      const arr = asArray(root.lyrics);
      if (arr.length > 0) {
        const lines: LyricLine[] = [];
        for (const rawItem of arr) {
          const item = asDict(rawItem);
          if (!item) continue;
          const startMs = typeof item.time === 'number' ? item.time : 0;
          const durMs = typeof item.duration === 'number' ? item.duration : 0;
          const text = typeof item.text === 'string' ? item.text.trim() : '';
          if (!text) continue;

          const words: LyricWord[] = [];
          const syllabus = asArray(item.syllabus);
          if (syllabus.length > 0) {
            let curWord = '';
            let curStart: number | null = null;
            let curEnd = 0;
            for (const rawSyl of syllabus) {
              const syl = asDict(rawSyl);
              if (!syl) continue;
              const sText = typeof syl.text === 'string' ? syl.text : '';
              const sStart = typeof syl.time === 'number' ? syl.time : startMs;
              const sDur = typeof syl.duration === 'number' ? syl.duration : 220;
              const trimmed = sText.trim();
              if (trimmed) {
                if (curStart === null) curStart = sStart;
                curWord += trimmed;
                curEnd = Math.max(sStart + 50, sStart + sDur);
              }
              if (sText.endsWith(' ') || sText.endsWith('\t')) {
                if (curStart !== null && curWord) {
                  words.push({ startMs: curStart, endMs: Math.max(curStart + 50, curEnd), text: curWord });
                }
                curWord = '';
                curStart = null;
                curEnd = 0;
              }
            }
            if (curStart !== null && curWord) {
              words.push({ startMs: curStart, endMs: Math.max(curStart + 50, curEnd), text: curWord });
            }
          }

          lines.push({
            startMs,
            endMs: durMs > 0 ? startMs + durMs : undefined,
            text,
            romanized: typeof item.romanizedText === 'string' ? item.romanizedText : undefined,
            words: words.length > 0 ? words : undefined,
          });
        }
        if (lines.length > 0) {
          const hasWordTiming = lines.some((l) => Boolean(l.words && l.words.length > 0));
          return {
            lines: hasWordTiming ? lines : synthesizeWordTiming(lines),
            isSynced: true,
            hasWordTiming: true,
            source: hasWordTiming ? 'Apple Music (Word-Synced)' : 'LyricsPlus',
          };
        }
      }
    }
  } catch {
    // Fall through to LRCLIB
  }

  // 2. LRCLIB exact / search
  try {
    const qs = new URLSearchParams({
      track_name: cleanedTitle,
      artist_name: cleanedArtist,
    });
    let resp = await fetch(`https://lrclib.net/api/get?${qs.toString()}`, {
      signal: AbortSignal.timeout(5500),
    });
    let match: JsonDict | null = resp.ok ? ((await resp.json()) as JsonDict) : null;

    if (!match?.syncedLyrics && !match?.plainLyrics) {
      const sqs = new URLSearchParams({ q: `${cleanedTitle} ${cleanedArtist}` });
      resp = await fetch(`https://lrclib.net/api/search?${sqs.toString()}`, {
        signal: AbortSignal.timeout(5500),
      });
      if (resp.ok) {
        const list = asArray(await resp.json());
        const best =
          list.find((x) => Boolean(asDict(x)?.syncedLyrics)) ??
          list.find((x) => Boolean(asDict(x)?.plainLyrics));
        match = asDict(best);
      }
    }

    if (match) {
      if (typeof match.syncedLyrics === 'string' && match.syncedLyrics.trim()) {
        const parsed = parseLrc(match.syncedLyrics);
        if (parsed.length > 0) {
          return {
            lines: synthesizeWordTiming(parsed),
            isSynced: true,
            hasWordTiming: true,
            source: 'LRCLIB (Synced)',
          };
        }
      }
      if (typeof match.plainLyrics === 'string' && match.plainLyrics.trim()) {
        const plainLines: LyricLine[] = match.plainLyrics
          .split(/\r?\n/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text, idx) => ({ startMs: idx * 3200, text }));
        if (plainLines.length > 0) {
          return {
            lines: plainLines,
            isSynced: false,
            hasWordTiming: false,
            source: 'LRCLIB (Plain)',
          };
        }
      }
    }
  } catch {
    // Fall through
  }

  return { lines: [], isSynced: false, hasWordTiming: false, source: 'Unavailable' };
}

const SPONSOR_LABELS: Record<string, string> = {
  sponsor: 'Sponsor Read',
  intro: 'Non-Music Intro',
  outro: 'End Credits / Outro',
  music_offtopic: 'Non-Music Section',
  selfpromo: 'Self-Promotion',
};

export async function fetchRealSponsorBlock(videoId: string): Promise<SponsorSegment[]> {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return [];
  try {
    const categories = encodeURIComponent(
      JSON.stringify(['sponsor', 'intro', 'outro', 'music_offtopic', 'selfpromo']),
    );
    const resp = await fetch(
      `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${categories}`,
      { signal: AbortSignal.timeout(4500) },
    );
    if (!resp.ok) return [];
    const arr = asArray(await resp.json());
    const out: SponsorSegment[] = [];
    for (const raw of arr) {
      const item = asDict(raw);
      const seg = asArray(item?.segment);
      const cat = typeof item?.category === 'string' ? item.category : '';
      if (seg.length === 2 && typeof seg[0] === 'number' && typeof seg[1] === 'number') {
        out.push({
          startMs: Math.round(seg[0] * 1000),
          endMs: Math.round(seg[1] * 1000),
          category: (cat in SPONSOR_LABELS ? cat : 'music_offtopic') as SponsorCategory,
          label: SPONSOR_LABELS[cat] || 'Non-Music Segment',
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

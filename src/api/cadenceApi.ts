import type {
  Album,
  Artist,
  LyricLine,
  Playlist,
  SearchFilter,
  SponsorSegment,
  Track,
} from '../models/cadence';

export interface AuthSessionState {
  isSignedIn: boolean;
  accountName: string;
  accountHandle: string;
  accountAvatar: string;
  connectAccountKey?: string;
  connectIdentityLabel?: string;
}

export type StreamResolveResult =
  | {
      ok: true;
      videoId: string;
      mimeType: string;
      bitrate: number;
      contentLength: number;
      sourceClient: string;
      playbackMode?: 'innertube' | 'webview';
      proxyUrl: string;
    }
  | {
      ok: false;
      status: string;
      reason: string;
      playbackMode?: 'innertube' | 'webview';
      clientErrors?: string[];
    };

export async function apiResolveAudioStream(
  videoId: string,
  refresh = false,
  preferWebview = false,
): Promise<StreamResolveResult> {
  const params = new URLSearchParams();
  if (refresh) params.set('refresh', '1');
  if (preferWebview) params.set('preferWebview', '1');
  const qs = params.toString() ? `?${params.toString()}` : '';
  try {
    const resp = await fetch(`/api/ytm/stream/${encodeURIComponent(videoId)}${qs}`, {
      headers: authHeaders(),
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      videoId?: string;
      mimeType?: string;
      bitrate?: number;
      contentLength?: number;
      sourceClient?: string;
      playbackMode?: 'innertube' | 'webview';
      proxyUrl?: string;
      status?: string;
      reason?: string;
      clientErrors?: string[];
    };
    if (!resp.ok || !data.ok || !data.proxyUrl) {
      return {
        ok: false,
        status: data.status || `HTTP_${resp.status}`,
        reason: data.reason || 'Direct audio stream unavailable for this track.',
        playbackMode: data.playbackMode,
        clientErrors: data.clientErrors,
      };
    }
    return {
      ok: true,
      videoId: data.videoId || videoId,
      mimeType: data.mimeType || 'audio/mp4',
      bitrate: data.bitrate || 0,
      contentLength: data.contentLength || 0,
      sourceClient: data.sourceClient || 'InnerTube',
      playbackMode: data.playbackMode,
      proxyUrl: data.proxyUrl,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'NETWORK_ERROR',
      reason: err instanceof Error ? err.message : 'Unable to reach local audio stream resolver.',
    };
  }
}

export interface LiveBrowseItem {
  kind: 'song' | 'album' | 'playlist' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  track?: Track;
}

export interface LiveBrowseSection {
  title: string;
  items: LiveBrowseItem[];
}

export interface LiveMoodChip {
  title: string;
  params: string;
}

export interface LiveFeedResponse {
  sections: LiveBrowseSection[];
  chips: LiveMoodChip[];
}

export interface LiveSearchResponse {
  sections: LiveBrowseSection[];
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
}

export interface LiveDetailResponse {
  type: 'album' | 'playlist' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  tracks: Track[];
  sections?: LiveBrowseSection[];
}

export interface LiveLyricsResponse {
  lines: LyricLine[];
  isSynced: boolean;
  hasWordTiming: boolean;
  source: string;
}

// Keep session bearer token in JS memory only (never localStorage)
let inMemoryAuthToken = '';

function authHeaders(): Record<string, string> {
  return inMemoryAuthToken ? { Authorization: `Bearer ${inMemoryAuthToken}` } : {};
}

export async function signInWithYtmCookie(
  cookie: string,
  authUser = '0',
): Promise<{ ok: true; session: AuthSessionState } | { ok: false; error: string }> {
  const resp = await fetch('/api/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cookie, authUser }),
  });
  const data = (await resp.json()) as {
    token?: string;
    isSignedIn?: boolean;
    accountName?: string;
    accountHandle?: string;
    accountAvatar?: string;
    connectAccountKey?: string;
    connectIdentityLabel?: string;
    error?: string;
  };
  if (!resp.ok || !data.token) {
    return { ok: false, error: data.error || 'Could not verify Google / YouTube Music session.' };
  }
  inMemoryAuthToken = data.token;
  return {
    ok: true,
    session: {
      isSignedIn: true,
      accountName: data.accountName || 'Google Account',
      accountHandle: data.accountHandle || '',
      accountAvatar: data.accountAvatar || '',
      connectAccountKey: data.connectAccountKey || '',
      connectIdentityLabel: data.connectIdentityLabel || data.accountHandle || data.accountName || '',
    },
  };
}

export async function signOutYtm(): Promise<void> {
  if (inMemoryAuthToken) {
    await fetch('/api/auth/session', {
      method: 'DELETE',
      headers: authHeaders(),
    }).catch(() => {});
  }
  inMemoryAuthToken = '';
}

export async function apiFetchHome(params?: string): Promise<LiveFeedResponse> {
  const qs = params ? `?params=${encodeURIComponent(params)}` : '';
  const resp = await fetch(`/api/ytm/home${qs}`, { headers: authHeaders() });
  if (!resp.ok) throw new Error('Failed to load YouTube Music home');
  return (await resp.json()) as LiveFeedResponse;
}

export async function apiFetchExplore(): Promise<LiveFeedResponse> {
  const resp = await fetch('/api/ytm/explore', { headers: authHeaders() });
  if (!resp.ok) throw new Error('Failed to load YouTube Music explore');
  return (await resp.json()) as LiveFeedResponse;
}

export async function apiFetchLibrary(): Promise<LiveFeedResponse> {
  const resp = await fetch('/api/ytm/library', { headers: authHeaders() });
  if (!resp.ok) return { sections: [], chips: [] };
  return (await resp.json()) as LiveFeedResponse;
}

export async function apiSearchYtm(
  query: string,
  filter: SearchFilter = 'all',
): Promise<LiveSearchResponse> {
  const qs = new URLSearchParams({ q: query, filter });
  const resp = await fetch(`/api/ytm/search?${qs.toString()}`, { headers: authHeaders() });
  if (!resp.ok) {
    return { sections: [], tracks: [], albums: [], artists: [], playlists: [] };
  }
  return (await resp.json()) as LiveSearchResponse;
}

export async function apiBrowseDetail(browseId: string): Promise<LiveDetailResponse | null> {
  const resp = await fetch(`/api/ytm/browse/${encodeURIComponent(browseId)}`, {
    headers: authHeaders(),
  });
  if (!resp.ok) return null;
  return (await resp.json()) as LiveDetailResponse;
}

export async function apiFetchUpNext(videoId: string): Promise<Track[]> {
  const resp = await fetch(`/api/ytm/upnext/${encodeURIComponent(videoId)}`, {
    headers: authHeaders(),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { tracks?: Track[] };
  return data.tracks ?? [];
}

export async function apiFetchLyrics(
  title: string,
  artist: string,
  durationMs: number,
): Promise<LiveLyricsResponse> {
  const qs = new URLSearchParams({
    title,
    artist,
    durationSec: String(Math.round(durationMs / 1000)),
  });
  const resp = await fetch(`/api/lyrics?${qs.toString()}`);
  if (!resp.ok) {
    return { lines: [], isSynced: false, hasWordTiming: false, source: 'Unavailable' };
  }
  return (await resp.json()) as LiveLyricsResponse;
}

export async function apiFetchSponsorBlock(videoId: string): Promise<SponsorSegment[]> {
  const resp = await fetch(`/api/sponsorblock/${encodeURIComponent(videoId)}`);
  if (!resp.ok) return [];
  const data = (await resp.json()) as { segments?: SponsorSegment[] };
  return data.segments ?? [];
}

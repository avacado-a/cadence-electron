import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { Readable } from 'node:stream';
import {
  computeConnectAccountKey,
  extractSapisid,
  fetchRealLyrics,
  fetchRealSponsorBlock,
  fetchRemoteResolverConfig,
  fetchYtmAccountInfo,
  fetchYtmDetail,
  fetchYtmExplore,
  fetchYtmHome,
  fetchYtmLibrary,
  fetchYtmSearch,
  fetchYtmUpNext,
  getCachedResolvedAudioStream,
  isAllowedAudioProxyUrl,
  resolveYtmAudioStream,
  type ResolvedAudioStream,
  type YtmAuthContext,
} from './ytmService';
import { checkGithubReleaseUpdate } from './githubUpdater';
import { DEFAULT_UPDATE_REPO, isValidGithubRepo } from '../src/utils/updateLogic';
import type { SearchFilter } from '../src/models/cadence';

const VALID_FILTERS = new Set<SearchFilter>(['all', 'songs', 'albums', 'artists', 'playlists']);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const STRICT_YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const BROWSE_ID_RE = /^[A-Za-z0-9_-]{2,80}$/;

export interface CadenceApiAppOptions {
  /** Absolute path to built Vite `dist` folder when serving static frontend files. */
  staticDistDir?: string;
}

/**
 * Creates the Express app powering Cadence's live YouTube Music proxy,
 * Google/YTM verified session auth, LyricsPlus/LRCLIB lyrics, and SponsorBlock.
 * Used both by `server.ts` (dev/web) and embedded inside `electron/main.ts` (packaged Windows .exe).
 */
export function createCadenceApiApp(options: CadenceApiAppOptions = {}): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Server-side in-memory session map keyed by opaque bearer token (cookies never echoed back to client)
  const authSessions = new Map<string, YtmAuthContext>();

  function readBearerToken(req: express.Request): string {
    const header = req.header('authorization') || '';
    if (!header.startsWith('Bearer ')) return '';
    return header.slice(7).trim();
  }

  function getSessionFromReq(req: express.Request): YtmAuthContext | null {
    const token = readBearerToken(req);
    if (!token) return null;
    return authSessions.get(token) ?? null;
  }

  // --- Health check ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // --- GitHub Releases Update Check ---
  app.get('/api/updates/check', async (req, res) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : DEFAULT_UPDATE_REPO;
    const repo = rawRepo || DEFAULT_UPDATE_REPO;
    if (!isValidGithubRepo(repo)) {
      res.status(400).json({
        status: 'error',
        currentVersion: '1.0.14',
        repo,
        message: 'GitHub repository must be in the format owner/repo.',
      });
      return;
    }
    const rawVersion = typeof req.query.currentVersion === 'string' ? req.query.currentVersion.trim() : '';
    const currentVersion = /^[0-9A-Za-z.+-]{1,40}$/.test(rawVersion) ? rawVersion : '1.0.14';
    const result = await checkGithubReleaseUpdate({ repo, currentVersion });
    res.json(result);
  });

  function buildConnectIdentity(session: YtmAuthContext): {
    connectAccountKey: string;
    connectIdentityLabel: string;
  } {
    const seed =
      session.accountHandle.trim().toLowerCase() ||
      session.accountName.trim().toLowerCase() ||
      session.sapisid;
    return {
      connectAccountKey: computeConnectAccountKey(seed),
      connectIdentityLabel: session.accountHandle || session.accountName || 'Google Account',
    };
  }

  // --- Google / YouTube Music Auth Session API ---
  app.get('/api/auth/session', (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      res.json({ isSignedIn: false });
      return;
    }
    const connect = buildConnectIdentity(session);
    res.json({
      isSignedIn: true,
      accountName: session.accountName,
      accountHandle: session.accountHandle,
      accountAvatar: session.accountAvatar,
      connectAccountKey: connect.connectAccountKey,
      connectIdentityLabel: connect.connectIdentityLabel,
    });
  });

  app.post('/api/auth/session', async (req, res) => {
    const body = req.body as { cookie?: unknown; authUser?: unknown };
    const cookie = typeof body.cookie === 'string' ? body.cookie.trim() : '';
    const authUser =
      typeof body.authUser === 'string' && /^\d{1,2}$/.test(body.authUser) ? body.authUser : '0';

    if (!cookie || cookie.length > 16_000) {
      res.status(400).json({ error: 'Provide a valid Google / YouTube Music cookie header.' });
      return;
    }

    const sapisid = extractSapisid(cookie);
    if (!sapisid) {
      res.status(400).json({
        error: 'Cookie header is missing SAPISID or __Secure-3PAPISID from music.youtube.com.',
      });
      return;
    }

    const draft: YtmAuthContext = {
      cookie,
      sapisid,
      authUser,
      visitorData: '',
      accountName: '',
      accountHandle: '',
      accountAvatar: '',
    };

    const info = await fetchYtmAccountInfo(draft);
    if (!info.isSignedIn) {
      res.status(401).json({
        error: 'Google session could not be verified with YouTube Music. Please sign in again.',
      });
      return;
    }

    draft.accountName = info.accountName;
    draft.accountHandle = info.accountHandle;
    draft.accountAvatar = info.accountAvatar;

    const token = crypto.randomBytes(32).toString('base64url');
    authSessions.set(token, draft);

    const connect = buildConnectIdentity(draft);
    res.json({
      token,
      isSignedIn: true,
      accountName: draft.accountName,
      accountHandle: draft.accountHandle,
      accountAvatar: draft.accountAvatar,
      connectAccountKey: connect.connectAccountKey,
      connectIdentityLabel: connect.connectIdentityLabel,
    });
  });

  app.delete('/api/auth/session', (req, res) => {
    const token = readBearerToken(req);
    if (token) {
      authSessions.delete(token);
    }
    res.json({ ok: true, isSignedIn: false });
  });

  // --- Live YouTube Music Innertube Proxy Routes ---
  app.get('/api/ytm/home', async (req, res) => {
    const params = typeof req.query.params === 'string' ? req.query.params.slice(0, 200) : undefined;
    const auth = getSessionFromReq(req);
    const data = await fetchYtmHome(params, auth);
    res.json(data);
  });

  app.get('/api/ytm/explore', async (req, res) => {
    const auth = getSessionFromReq(req);
    const data = await fetchYtmExplore(auth);
    res.json(data);
  });

  app.get('/api/ytm/library', async (req, res) => {
    const auth = getSessionFromReq(req);
    if (!auth) {
      res
        .status(401)
        .json({ error: 'Sign in with your Google account to load your YouTube Music library.' });
      return;
    }
    const data = await fetchYtmLibrary(auth);
    res.json(data);
  });

  app.get('/api/ytm/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 140) : '';
    const rawFilter =
      typeof req.query.filter === 'string' ? (req.query.filter as SearchFilter) : 'all';
    const filter: SearchFilter = VALID_FILTERS.has(rawFilter) ? rawFilter : 'all';
    if (!q) {
      res.json({ sections: [], tracks: [], albums: [], artists: [], playlists: [] });
      return;
    }
    const auth = getSessionFromReq(req);
    const data = await fetchYtmSearch(q, filter, auth);
    res.json(data);
  });

  app.get('/api/ytm/browse/:browseId', async (req, res) => {
    const browseId = req.params.browseId;
    if (!BROWSE_ID_RE.test(browseId)) {
      res.status(400).json({ error: 'Invalid browseId' });
      return;
    }
    const auth = getSessionFromReq(req);
    const detail = await fetchYtmDetail(browseId, auth);
    if (!detail) {
      res.status(404).json({ error: 'Could not load YouTube Music collection' });
      return;
    }
    res.json(detail);
  });

  app.get('/api/ytm/upnext/:videoId', async (req, res) => {
    const videoId = req.params.videoId;
    if (!VIDEO_ID_RE.test(videoId)) {
      res.status(400).json({ error: 'Invalid videoId' });
      return;
    }
    const auth = getSessionFromReq(req);
    const tracks = await fetchYtmUpNext(videoId, auth);
    res.json({ tracks });
  });

  // --- Direct InnerTube Audio Stream Resolver & Safe Range Proxy ---
  app.get('/api/ytm/stream/:videoId', async (req, res) => {
    const videoId = req.params.videoId;
    if (!STRICT_YT_ID_RE.test(videoId)) {
      res.status(400).json({ ok: false, status: 'INVALID_ID', reason: 'Invalid YouTube video ID.' });
      return;
    }
    const auth = getSessionFromReq(req);
    const forceRefresh = req.query.refresh === '1';
    const preferWebview = req.query.preferWebview === '1';

    if (preferWebview && !forceRefresh) {
      const cached = getCachedResolvedAudioStream(videoId, auth);
      if (cached) {
        res.json({
          ok: true,
          videoId: cached.videoId,
          mimeType: cached.mimeType,
          bitrate: cached.bitrate,
          contentLength: cached.contentLength,
          sourceClient: cached.sourceClient,
          playbackMode: cached.sourceClient === 'WEBVIEW' ? 'webview' : 'innertube',
          proxyUrl: `/api/ytm/audio-proxy/${encodeURIComponent(cached.videoId)}`,
        });
        return;
      }
      const cfg = await fetchRemoteResolverConfig(false);
      if (cfg.playbackMode === 'webview') {
        res.json({
          ok: false,
          status: 'WEBVIEW_PREFERRED',
          reason: 'Upstream resolver prefers hidden browser stream extraction.',
          playbackMode: 'webview',
          clientErrors: [],
        });
        return;
      }
    }

    const result = await resolveYtmAudioStream(videoId, auth, forceRefresh);
    if (!result.ok) {
      res.json({
        ok: false,
        status: result.status,
        reason: result.reason,
        playbackMode: result.playbackMode,
        clientErrors: result.clientErrors,
      });
      return;
    }
    res.json({
      ok: true,
      videoId: result.stream.videoId,
      mimeType: result.stream.mimeType,
      bitrate: result.stream.bitrate,
      contentLength: result.stream.contentLength,
      sourceClient: result.stream.sourceClient,
      playbackMode: result.playbackMode,
      proxyUrl: `/api/ytm/audio-proxy/${encodeURIComponent(result.stream.videoId)}`,
    });
  });

  app.get('/api/ytm/audio-proxy/:videoId', async (req, res) => {
    const videoId = req.params.videoId;
    if (!STRICT_YT_ID_RE.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    const auth = getSessionFromReq(req);
    let resolved = await resolveYtmAudioStream(videoId, auth, false);
    if (!resolved.ok) {
      res.status(502).json({ error: resolved.reason, status: resolved.status });
      return;
    }

    if (!isAllowedAudioProxyUrl(resolved.stream.url)) {
      res.status(502).json({ error: 'Resolved audio URL rejected by host policy.' });
      return;
    }

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const buildUpstreamHeaders = (stream: ResolvedAudioStream): Record<string, string> => {
      const headers: Record<string, string> = {
        'User-Agent': stream.userAgent,
        Accept: '*/*',
      };
      if (stream.origin) headers.Origin = stream.origin;
      if (stream.referer) headers.Referer = stream.referer;
      if (stream.cookieHeader) headers.Cookie = stream.cookieHeader;
      const range = req.header('range');
      if (range && /^bytes=\d*-\d*$/.test(range.trim())) {
        headers.Range = range.trim();
      }
      return headers;
    };

    try {
      let upstream = await fetch(resolved.stream.url, {
        headers: buildUpstreamHeaders(resolved.stream),
        signal: controller.signal,
      });

      // Refresh expired URL once if googlevideo returns 403/410
      if ((upstream.status === 403 || upstream.status === 410) && !controller.signal.aborted) {
        resolved = await resolveYtmAudioStream(videoId, auth, true);
        if (resolved.ok && isAllowedAudioProxyUrl(resolved.stream.url)) {
          upstream = await fetch(resolved.stream.url, {
            headers: buildUpstreamHeaders(resolved.stream),
            signal: controller.signal,
          });
        }
      }

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status === 416 ? 416 : 502).json({
          error: `Upstream audio returned HTTP ${upstream.status}.`,
        });
        return;
      }

      res.status(upstream.status);
      const copyHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      for (const h of copyHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent && !controller.signal.aborted) {
        res.status(502).json({ error: 'Audio stream connection failed.' });
      }
    }
  });

  // --- Real Synced Lyrics (LyricsPlus + LRCLIB) ---
  app.get('/api/lyrics', async (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 160) : '';
    const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 120) : '';
    const durationSec = Number(req.query.durationSec || 0);
    if (!title) {
      res.status(400).json({ error: 'Missing track title' });
      return;
    }
    const result = await fetchRealLyrics(
      title,
      artist,
      Number.isFinite(durationSec) ? durationSec : 0,
    );
    res.json(result);
  });

  // --- Real SponsorBlock Segments ---
  app.get('/api/sponsorblock/:videoId', async (req, res) => {
    const videoId = req.params.videoId;
    if (!VIDEO_ID_RE.test(videoId)) {
      res.status(400).json({ error: 'Invalid videoId' });
      return;
    }
    const segments = await fetchRealSponsorBlock(videoId);
    res.json({ segments });
  });

  // --- Optional Static Frontend Hosting (for packaged Electron & production server) ---
  if (options.staticDistDir) {
    const distDir = options.staticDistDir;
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build.');
      }
    });
  }

  return app;
}

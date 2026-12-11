import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  extractSapisid,
  fetchRealLyrics,
  fetchRealSponsorBlock,
  fetchYtmAccountInfo,
  fetchYtmDetail,
  fetchYtmExplore,
  fetchYtmHome,
  fetchYtmLibrary,
  fetchYtmSearch,
  fetchYtmUpNext,
  type YtmAuthContext,
} from './ytmService';
import type { SearchFilter } from '../src/models/cadence';

const VALID_FILTERS = new Set<SearchFilter>(['all', 'songs', 'albums', 'artists', 'playlists']);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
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

  // --- Google / YouTube Music Auth Session API ---
  app.get('/api/auth/session', (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      res.json({ isSignedIn: false });
      return;
    }
    res.json({
      isSignedIn: true,
      accountName: session.accountName,
      accountHandle: session.accountHandle,
      accountAvatar: session.accountAvatar,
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

    res.json({
      token,
      isSignedIn: true,
      accountName: draft.accountName,
      accountHandle: draft.accountHandle,
      accountAvatar: draft.accountAvatar,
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

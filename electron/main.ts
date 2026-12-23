import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  session,
  shell,
  Tray,
} from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCadenceApiApp } from '../server/apiApp';
import { checkGithubReleaseUpdate } from '../server/githubUpdater';
import {
  cleanGooglevideoUrl,
  clearResolvedAudioStream,
  fetchRemoteResolverConfig,
  registerResolvedAudioStream,
} from '../server/ytmService';
import {
  DEFAULT_UPDATE_REPO,
  isAllowedGithubDownloadUrl,
  isAllowedGithubReleaseUrl,
  isSafeInstallerFilename,
  isValidGithubRepo,
  type ReleaseAssetInfo,
  type UpdateProgressEvent,
} from '../src/utils/updateLogic';

interface LocalAudioFile {
  id: string;
  filePath: string;
  fileUrl: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  sizeBytes: number;
}

interface PlaybackOverlayPayload {
  title: string;
  artist: string;
  isPlaying: boolean;
}

const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.flac',
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.opus',
  '.webm',
]);

// Register custom streamable scheme before app is ready so local Windows audio files
// play cleanly through Web Audio API with full webSecurity and sandbox enabled.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cadence-audio',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

// Allow seamless desktop audio playback for async InnerTube streams,
// global media keys, and cross-device Cadence Connect handoffs.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const EXTERNAL_DEV_URL = process.env.ELECTRON_START_URL || '';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let embeddedServer: Server | null = null;
let embeddedBaseUrl = '';
let minimizeToTray = true;
let isQuitting = false;
let currentPlayback: PlaybackOverlayPayload = {
  title: 'Cadence',
  artist: 'Ready to play',
  isPlaying: false,
};

// Allowlist of local audio files explicitly selected by the user via native folder picker
const allowedLocalAudioMap = new Map<string, string>();

function loadAppIcon() {
  const candidates = [
    path.join(__dirname, '../build/icon.png'),
    path.join(process.resourcesPath, 'icon.png'),
  ];
  for (const iconPath of candidates) {
    if (fs.existsSync(iconPath)) {
      try {
        const img = nativeImage.createFromBuffer(fs.readFileSync(iconPath));
        if (!img.isEmpty()) return img;
      } catch {
        // try next candidate
      }
    }
  }
  return nativeImage.createEmpty();
}

function sendMediaCommand(command: 'toggle-play' | 'next' | 'previous') {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('cadence:media-command', command);
  }
}

function updateWindowsTaskbarButtons() {
  if (!mainWindow || mainWindow.isDestroyed() || process.platform !== 'win32') return;
  const icon = loadAppIcon().resize({ width: 16, height: 16 });
  if (icon.isEmpty()) return;
  mainWindow.setThumbarButtons([
    {
      tooltip: 'Previous Track',
      icon,
      click: () => sendMediaCommand('previous'),
    },
    {
      tooltip: currentPlayback.isPlaying ? 'Pause' : 'Play',
      icon,
      click: () => sendMediaCommand('toggle-play'),
    },
    {
      tooltip: 'Next Track',
      icon,
      click: () => sendMediaCommand('next'),
    },
  ]);
}

function updateTrayMenu() {
  if (!tray) return;
  const nowPlayingLabel = currentPlayback.title
    ? `${currentPlayback.title} — ${currentPlayback.artist}`
    : 'Cadence for Windows';
  const contextMenu = Menu.buildFromTemplate([
    { label: nowPlayingLabel, enabled: false },
    { type: 'separator' },
    {
      label: currentPlayback.isPlaying ? 'Pause' : 'Play',
      click: () => sendMediaCommand('toggle-play'),
    },
    { label: 'Previous Track', click: () => sendMediaCommand('previous') },
    { label: 'Next Track', click: () => sendMediaCommand('next') },
    { type: 'separator' },
    {
      label: 'Show Cadence',
      click: () => {
        if (!mainWindow) return;
        mainWindow.show();
        mainWindow.focus();
      },
    },
    {
      label: 'Quit Cadence',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setToolTip(`Cadence — ${nowPlayingLabel}`);
  tray.setContextMenu(contextMenu);
}

/**
 * Starts the self-contained local HTTP server inside the Electron main process
 * strictly bound to 127.0.0.1 on an ephemeral OS-assigned port.
 * Serves the built React frontend (dist/) + live YouTube Music, Lyrics, SponsorBlock, and Auth APIs,
 * and gives YouTube IFrame Player API a valid http://127.0.0.1 origin for full-length playback.
 */
async function startEmbeddedDesktopServer(): Promise<string> {
  if (embeddedBaseUrl) return embeddedBaseUrl;

  const distDir = path.join(__dirname, '../dist');
  const expressApp = createCadenceApiApp({ staticDistDir: distDir });

  return new Promise<string>((resolve, reject) => {
    const server = expressApp.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local Cadence desktop server'));
        return;
      }
      embeddedServer = server;
      embeddedBaseUrl = `http://127.0.0.1:${addr.port}`;
      resolve(embeddedBaseUrl);
    });
    server.on('error', reject);
  });
}

async function createWindow() {
  const targetUrl = EXTERNAL_DEV_URL || (await startEmbeddedDesktopServer());
  const windowIcon = loadAppIcon();

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#000000',
    icon: windowIcon.isEmpty() ? undefined : windowIcon,
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.webContents.setAudioMuted(false);
    mainWindow?.show();
    updateWindowsTaskbarButtons();
  });

  // Ensure YouTube IFrame embeds always receive a matching Referer header on Electron's local 127.0.0.1 origin
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://www.youtube.com/embed/*',
        'https://www.youtube-nocookie.com/embed/*',
      ],
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      if (!requestHeaders.Referer && !requestHeaders.referer) {
        try {
          requestHeaders.Referer = `${new URL(targetUrl).origin}/`;
        } catch {
          // ignore invalid URL
        }
      }
      callback({ requestHeaders });
    },
  );

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('cadence:window-state', { isMaximized: true });
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('cadence:window-state', { isMaximized: false });
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  void mainWindow.loadURL(targetUrl);
}

function parseFilenameMetadata(filePath: string): LocalAudioFile {
  const fileName = path.basename(filePath);
  const stem = fileName.replace(path.extname(fileName), '');
  const parts = stem.split(' - ');
  const artist = parts.length >= 2 ? parts[0].trim() : 'Local Library';
  const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : stem.trim();
  const stat = fs.statSync(filePath);
  const id = `local-${Buffer.from(filePath).toString('base64url').slice(0, 24)}`;
  allowedLocalAudioMap.set(id, filePath);

  return {
    id,
    filePath,
    fileUrl: `cadence-audio://track/${encodeURIComponent(id)}`,
    fileName,
    title: title || fileName,
    artist,
    album: path.basename(path.dirname(filePath)) || 'Windows Music Folder',
    sizeBytes: stat.size,
  };
}

function scanDirectoryForAudio(
  dirPath: string,
  results: LocalAudioFile[] = [],
  depth = 0,
): LocalAudioFile[] {
  if (depth > 3 || results.length >= 200) return results;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (results.length >= 200) break;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      scanDirectoryForAudio(fullPath, results, depth + 1);
    } else if (entry.isFile() && AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      results.push(parseFilenameMetadata(fullPath));
    }
  }
  return results;
}

function registerLocalAudioProtocol() {
  protocol.handle('cadence-audio', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'track') {
        return new Response('Not Found', { status: 404 });
      }
      const id = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      const allowedPath = allowedLocalAudioMap.get(id);
      if (!allowedPath || !fs.existsSync(allowedPath)) {
        return new Response('Forbidden', { status: 403 });
      }
      const fileUrl = pathToFileURL(allowedPath).toString();
      return net.fetch(fileUrl, { headers: request.headers });
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
  });
}

function detectUpdateRepoFromConfig(): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'app-update.yml'),
    path.join(__dirname, '../app-update.yml'),
  ];
  for (const file of candidates) {
    if (!file || !fs.existsSync(file)) continue;
    try {
      const content = fs.readFileSync(file, 'utf8');
      const ownerMatch = content.match(/^owner:\s*['"]?([A-Za-z0-9_.-]+)['"]?\s*$/m);
      const repoMatch = content.match(/^repo:\s*['"]?([A-Za-z0-9_.-]+)['"]?\s*$/m);
      if (ownerMatch && repoMatch) {
        const slug = `${ownerMatch[1]}/${repoMatch[1]}`;
        if (isValidGithubRepo(slug)) return slug;
      }
    } catch {
      // Ignore unreadable config
    }
  }
  return DEFAULT_UPDATE_REPO;
}

function emitUpdateStatus(payload: UpdateProgressEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('cadence:update-status', payload);
  }
}

function downloadFileWithRedirects(
  initialUrl: string,
  destPath: string,
  expectedSha256: string | undefined,
  onProgress: (transferred: number, total: number) => void,
  redirectCount = 0,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) {
      reject(new Error('Too many redirects while downloading update.'));
      return;
    }
    if (!isAllowedGithubDownloadUrl(initialUrl)) {
      reject(new Error('Update download URL was rejected by host security policy.'));
      return;
    }

    const req = https.get(
      initialUrl,
      {
        headers: {
          'User-Agent': `Cadence-Desktop/${app.getVersion()}`,
          Accept: 'application/octet-stream',
        },
        timeout: 30_000,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, initialUrl).toString();
          downloadFileWithRedirects(nextUrl, destPath, expectedSha256, onProgress, redirectCount + 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`Download failed with HTTP ${status}.`));
          return;
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let transferredBytes = 0;
        const hash = crypto.createHash('sha256');
        const out = fs.createWriteStream(destPath);

        res.on('data', (chunk: Buffer) => {
          transferredBytes += chunk.length;
          hash.update(chunk);
          onProgress(transferredBytes, totalBytes);
        });

        res.on('error', (err) => {
          out.destroy();
          fs.rmSync(destPath, { force: true });
          reject(err);
        });

        out.on('error', (err) => {
          res.destroy();
          fs.rmSync(destPath, { force: true });
          reject(err);
        });

        out.on('finish', () => {
          out.close(() => {
            if (expectedSha256) {
              const actual = hash.digest('hex').toLowerCase();
              if (actual !== expectedSha256.toLowerCase()) {
                fs.rmSync(destPath, { force: true });
                reject(new Error('Downloaded update failed SHA-256 integrity verification.'));
                return;
              }
            }
            resolve();
          });
        });

        res.pipe(out);
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Update download timed out.'));
    });
    req.on('error', (err) => {
      fs.rmSync(destPath, { force: true });
      reject(err);
    });
  });
}

let updateDownloadInFlight = false;

const STRICT_YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// Static document-start script mirroring upstream Cadence WebViewStreamResolver.swift:
// disables MediaSource so YouTube's HTML5 player assigns a direct progressive googlevideo.com URL.
const DISABLE_MSE_SCRIPT = `
(function() {
  try {
    Object.defineProperty(window, 'MediaSource', { get: function() { return undefined; }, configurable: true });
    Object.defineProperty(window, 'ManagedMediaSource', { get: function() { return undefined; }, configurable: true });
  } catch (e) {
    try { window.MediaSource = undefined; } catch (_) {}
    try { window.ManagedMediaSource = undefined; } catch (_) {}
  }
})();
`;

const POLL_STREAM_SCRIPT = `
(function() {
  var skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern');
  if (skipBtn) { try { skipBtn.click(); } catch (e) {} }
  if (document.querySelector('.ad-showing')) return null;

  var els = document.querySelectorAll('video,audio');
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    try { el.muted = true; el.volume = 0; } catch (e) {}
    var src = el.currentSrc || el.src || '';
    if (src.indexOf('https://') === 0 && src.indexOf('googlevideo.com') !== -1 && src.indexOf('/videoplayback') !== -1) {
      return src;
    }
    if (el.paused && el.play) { try { el.play(); } catch (e) {} }
  }

  try {
    var entries = performance.getEntriesByType('resource') || [];
    for (var j = entries.length - 1; j >= 0; j--) {
      var name = entries[j].name || '';
      if (
        name.indexOf('https://') === 0 &&
        name.indexOf('googlevideo.com') !== -1 &&
        name.indexOf('/videoplayback') !== -1 &&
        name.indexOf('adformat=') === -1 &&
        (name.indexOf('mime=audio') !== -1 || name.indexOf('itag=18') !== -1 || name.indexOf('itag=22') !== -1 || name.indexOf('itag=140') !== -1 || name.indexOf('itag=251') !== -1)
      ) {
        return name;
      }
    }
  } catch (e) {}
  return null;
})();
`;

let activeStreamResolverCancel: (() => void) | null = null;

async function resolveStreamViaHiddenBrowser(
  videoId: string,
  forceRefresh = false,
): Promise<
  | {
      ok: true;
      videoId: string;
      mimeType: string;
      bitrate: number;
      contentLength: number;
      sourceClient: string;
      proxyUrl: string;
    }
  | { ok: false; reason: string }
> {
  if (!STRICT_YT_ID_RE.test(videoId)) {
    return { ok: false, reason: 'Invalid YouTube video ID.' };
  }

  if (forceRefresh) {
    clearResolvedAudioStream(videoId);
  }

  // Cancel any earlier in-flight browser resolve (e.g. rapid track skip)
  if (activeStreamResolverCancel) {
    activeStreamResolverCancel();
    activeStreamResolverCancel = null;
  }

  const remoteConfig = await fetchRemoteResolverConfig(false);
  const targetUrl = remoteConfig.webViewPlayerUrlTemplate.replace('{videoId}', videoId);
  const timeoutMs = Math.max(6_000, Math.min(20_000, Math.round(remoteConfig.webViewTimeoutSec * 1000)));

  // Avoid fresh-profile consent stalls on YouTube watch pages
  try {
    await session.defaultSession.cookies.set({
      url: 'https://www.youtube.com',
      name: 'SOCS',
      value: 'CAI',
      domain: '.youtube.com',
      path: '/',
      secure: true,
    });
  } catch {
    // Non-fatal
  }

  return new Promise((resolve) => {
    let settled = false;
    let pollTimer: NodeJS.Timeout | null = null;
    let timeoutTimer: NodeJS.Timeout | null = null;

    const resolverWin = new BrowserWindow({
      width: 320,
      height: 240,
      show: false,
      focusable: false,
      skipTaskbar: true,
      backgroundColor: '#000000',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    resolverWin.webContents.setAudioMuted(true);
    const chromeUserAgent = resolverWin.webContents
      .getUserAgent()
      .replace(/\s*Electron\/[\d.]+/i, '');
    resolverWin.webContents.setUserAgent(chromeUserAgent);
    resolverWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    const finish = (
      result:
        | {
            ok: true;
            videoId: string;
            mimeType: string;
            bitrate: number;
            contentLength: number;
            sourceClient: string;
            proxyUrl: string;
          }
        | { ok: false; reason: string },
    ) => {
      if (settled) return;
      settled = true;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (activeStreamResolverCancel === cancel) {
        activeStreamResolverCancel = null;
      }
      try {
        if (!resolverWin.isDestroyed()) {
          if (resolverWin.webContents.debugger.isAttached()) {
            resolverWin.webContents.debugger.detach();
          }
          resolverWin.destroy();
        }
      } catch {
        // Ignore teardown errors
      }
      resolve(result);
    };

    const cancel = () => finish({ ok: false, reason: 'Cancelled by newer track request.' });
    activeStreamResolverCancel = cancel;

    resolverWin.on('closed', () => finish({ ok: false, reason: 'Resolver window closed.' }));

    const startPolling = () => {
      if (settled || pollTimer) return;
      pollTimer = setInterval(async () => {
        if (settled || resolverWin.isDestroyed()) return;
        try {
          const rawUrl = (await resolverWin.webContents.executeJavaScript(
            POLL_STREAM_SCRIPT,
            true,
          )) as unknown;
          if (typeof rawUrl !== 'string' || !rawUrl) return;
          const cleaned = cleanGooglevideoUrl(rawUrl);
          if (!cleaned) return;

          // Attach YouTube cookies strictly in main-process memory so /api/ytm/audio-proxy succeeds
          let cookieHeader = '';
          try {
            const ytCookies = await resolverWin.webContents.session.cookies.get({
              domain: 'youtube.com',
            });
            if (ytCookies.length > 0) {
              cookieHeader = ytCookies.map((c) => `${c.name}=${c.value}`).join('; ');
            }
          } catch {
            // Optional
          }

          const registered = registerResolvedAudioStream({
            videoId,
            url: cleaned.url,
            mimeType: cleaned.mimeType,
            bitrate: cleaned.itag === 22 ? 192000 : cleaned.itag === 18 ? 96000 : 128000,
            contentLength: cleaned.contentLength,
            sourceClient: 'WEBVIEW',
            userAgent: chromeUserAgent,
            origin: 'https://www.youtube.com',
            referer: 'https://www.youtube.com/',
            cookieHeader: cookieHeader || undefined,
            expiresAtMs: Date.now() + 2 * 60 * 60 * 1000,
          });

          if (!registered) return;

          finish({
            ok: true,
            videoId,
            mimeType: cleaned.mimeType,
            bitrate: cleaned.itag === 22 ? 192000 : cleaned.itag === 18 ? 96000 : 128000,
            contentLength: cleaned.contentLength,
            sourceClient: 'WEBVIEW',
            proxyUrl: `/api/ytm/audio-proxy/${encodeURIComponent(videoId)}`,
          });
        } catch {
          // Ignore transient script errors while page is navigating
        }
      }, 280);
    };

    timeoutTimer = setTimeout(() => {
      finish({ ok: false, reason: 'Timed out waiting for YouTube web stream URL.' });
    }, timeoutMs);

    void (async () => {
      try {
        resolverWin.webContents.debugger.attach('1.3');
        await resolverWin.webContents.debugger.sendCommand('Page.enable');
        await resolverWin.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', {
          source: DISABLE_MSE_SCRIPT,
        });
      } catch {
        // Proceed with polling even if debugger attachment is unavailable
      }
      if (settled || resolverWin.isDestroyed()) return;
      resolverWin.webContents.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
        if (isMainFrame && code !== -3) {
          finish({ ok: false, reason: `YouTube page failed to load (${desc || code}).` });
        }
      });
      startPolling();
      void resolverWin.loadURL(targetUrl);
    })();
  });
}

function registerIpcHandlers() {
  ipcMain.handle('cadence:window-minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('cadence:window-toggle-maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('cadence:window-close', () => {
    if (minimizeToTray && mainWindow) {
      mainWindow.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.handle('cadence:window-is-maximized', () => {
    return mainWindow?.isMaximized() ?? false;
  });

  ipcMain.handle(
    'cadence:set-desktop-prefs',
    (_event, prefs: { minimizeToTray?: boolean; launchAtLogin?: boolean }) => {
      if (typeof prefs.minimizeToTray === 'boolean') {
        minimizeToTray = prefs.minimizeToTray;
      }
      if (typeof prefs.launchAtLogin === 'boolean' && app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: prefs.launchAtLogin });
      }
      return { ok: true };
    },
  );

  ipcMain.handle('cadence:update-playback-state', (_event, payload: PlaybackOverlayPayload) => {
    currentPlayback = payload;
    updateTrayMenu();
    updateWindowsTaskbarButtons();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(
        payload.isPlaying
          ? `${payload.title} · ${payload.artist} — Cadence`
          : 'Cadence for Windows',
      );
    }
    return { ok: true };
  });

  ipcMain.handle('cadence:select-music-folder', async () => {
    if (!mainWindow) return { canceled: true, files: [] };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Windows Music Folder',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, files: [] };
    }
    const files = scanDirectoryForAudio(result.filePaths[0]);
    return { canceled: false, folderPath: result.filePaths[0], files };
  });

  ipcMain.handle('cadence:google-sign-in', async () => {
    if (!mainWindow) return { canceled: true };
    return new Promise<{ canceled: boolean; cookie?: string }>((resolve) => {
      let settled = false;
      const authWin = new BrowserWindow({
        width: 520,
        height: 680,
        parent: mainWindow ?? undefined,
        modal: true,
        backgroundColor: '#121216',
        title: 'Sign in with Google — Cadence',
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      // Strip the "Electron/x.y.z" token so Google Sign-In allows standard Chrome authentication
      const chromeUserAgent = authWin.webContents
        .getUserAgent()
        .replace(/\s*Electron\/[\d.]+/i, '');
      authWin.webContents.setUserAgent(chromeUserAgent);

      const tryCaptureCookies = async () => {
        if (settled) return;
        const currentUrl = authWin.webContents.getURL();
        if (!currentUrl.includes('music.youtube.com')) return;
        try {
          const ytCookies = await authWin.webContents.session.cookies.get({
            domain: 'youtube.com',
          });
          const gCookies = await authWin.webContents.session.cookies.get({
            domain: 'google.com',
          });
          const byName = new Map<string, string>();
          for (const c of gCookies) byName.set(c.name, c.value);
          for (const c of ytCookies) byName.set(c.name, c.value);
          if (byName.has('SAPISID') || byName.has('__Secure-3PAPISID')) {
            const cookie = Array.from(byName.entries())
              .map(([k, v]) => `${k}=${v}`)
              .join('; ');
            settled = true;
            authWin.close();
            resolve({ canceled: false, cookie });
          }
        } catch {
          // Ignore transient navigation read errors
        }
      };

      authWin.webContents.on('did-navigate', () => void tryCaptureCookies());
      authWin.webContents.on('did-finish-load', () => void tryCaptureCookies());
      authWin.on('closed', () => {
        if (!settled) {
          settled = true;
          resolve({ canceled: true });
        }
      });

      void authWin.loadURL(
        'https://accounts.google.com/ServiceLogin?continue=https://music.youtube.com/',
      );
    });
  });

  // --- Hidden Browser Stream Resolver (bypasses rights-holder embed blocks 101/150) ---
  ipcMain.handle(
    'cadence:resolve-stream-via-browser',
    async (_event, videoId: unknown, forceRefresh?: unknown) => {
      if (typeof videoId !== 'string') {
        return { ok: false, reason: 'Invalid YouTube video ID.' };
      }
      return resolveStreamViaHiddenBrowser(videoId, forceRefresh === true);
    },
  );

  // --- GitHub Releases Automatic Updater IPC ---
  ipcMain.handle('cadence:get-app-version', () => ({
    version: app.getVersion(),
    repo: detectUpdateRepoFromConfig(),
    isPackaged: app.isPackaged,
    isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  }));

  ipcMain.handle('cadence:check-for-updates', async (_event, customRepo?: unknown) => {
    const repo =
      typeof customRepo === 'string' && customRepo.trim()
        ? customRepo.trim()
        : detectUpdateRepoFromConfig();
    return checkGithubReleaseUpdate({
      repo,
      currentVersion: app.getVersion(),
      preferPortable: false, // Always prefer NSIS Setup installer for automatic in-place upgrade
    });
  });

  ipcMain.handle('cadence:open-external-url', async (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string' || !isAllowedGithubReleaseUrl(rawUrl)) {
      return { ok: false };
    }
    await shell.openExternal(rawUrl);
    return { ok: true };
  });

  ipcMain.handle(
    'cadence:download-and-install-update',
    async (_event, asset: ReleaseAssetInfo) => {
      if (updateDownloadInFlight) {
        return { ok: false, error: 'An update download is already in progress.' };
      }
      if (
        !asset ||
        typeof asset.name !== 'string' ||
        typeof asset.downloadUrl !== 'string' ||
        !isSafeInstallerFilename(asset.name) ||
        !isAllowedGithubDownloadUrl(asset.downloadUrl)
      ) {
        return { ok: false, error: 'Invalid or untrusted update package.' };
      }

      updateDownloadInFlight = true;
      const baseDir = path.resolve(app.getPath('temp'), 'cadence-updates');
      fs.mkdirSync(baseDir, { recursive: true });
      const safeName = path.basename(asset.name);
      const destPath = path.resolve(baseDir, safeName);
      if (!destPath.startsWith(baseDir + path.sep)) {
        updateDownloadInFlight = false;
        return { ok: false, error: 'Invalid destination path for update.' };
      }

      try {
        emitUpdateStatus({ state: 'downloading', percent: 0, message: `Downloading ${safeName}...` });
        let lastPct = -1;
        await downloadFileWithRedirects(
          asset.downloadUrl,
          destPath,
          asset.sha256,
          (transferred, total) => {
            const pct = total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;
            if (pct !== lastPct) {
              lastPct = pct;
              emitUpdateStatus({
                state: 'downloading',
                percent: pct,
                transferredBytes: transferred,
                totalBytes: total,
                message: `Downloading update (${pct}%)...`,
              });
            }
          },
        );

        emitUpdateStatus({
          state: 'installing',
          percent: 100,
          message:
            asset.kind === 'installer'
              ? 'Launching Cadence installer to upgrade in-place...'
              : 'Update downloaded. Opening folder...',
        });

        if (asset.kind === 'installer') {
          const child = spawn(destPath, ['--updated'], {
            detached: true,
            stdio: 'ignore',
            shell: false,
          });
          child.unref();
          setTimeout(() => {
            isQuitting = true;
            app.quit();
          }, 450);
          return { ok: true, mode: 'installer' as const };
        }

        shell.showItemInFolder(destPath);
        return { ok: true, mode: 'portable' as const };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to download update.';
        emitUpdateStatus({ state: 'error', message: msg });
        return { ok: false, error: msg };
      } finally {
        updateDownloadInFlight = false;
      }
    },
  );
}

function registerGlobalMediaKeys() {
  globalShortcut.register('MediaPlayPause', () => sendMediaCommand('toggle-play'));
  globalShortcut.register('MediaNextTrack', () => sendMediaCommand('next'));
  globalShortcut.register('MediaPreviousTrack', () => sendMediaCommand('previous'));
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.cadence.desktop');
    registerLocalAudioProtocol();
    registerIpcHandlers();
    await createWindow();

    const trayIcon = loadAppIcon().resize({ width: 16, height: 16 });
    tray = new Tray(trayIcon);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
    updateTrayMenu();
    registerGlobalMediaKeys();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (activeStreamResolverCancel) {
      activeStreamResolverCancel();
      activeStreamResolverCancel = null;
    }
    if (embeddedServer) {
      embeddedServer.close();
      embeddedServer = null;
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

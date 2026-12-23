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
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCadenceApiApp } from '../server/apiApp';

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

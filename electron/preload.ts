import { contextBridge, ipcRenderer } from 'electron';
import type {
  ReleaseAssetInfo,
  UpdateCheckResult,
  UpdateProgressEvent,
} from '../src/utils/updateLogic';

export type MediaCommand = 'toggle-play' | 'next' | 'previous';

export interface LocalAudioFileInfo {
  id: string;
  filePath: string;
  fileUrl: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  sizeBytes: number;
}

export interface AppVersionInfo {
  version: string;
  repo: string;
  isPackaged: boolean;
  isPortable: boolean;
}

export interface CadenceDesktopAPI {
  isElectron: true;
  platform: NodeJS.Platform;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  setDesktopPrefs: (prefs: { minimizeToTray?: boolean; launchAtLogin?: boolean }) => Promise<{ ok: boolean }>;
  updatePlaybackState: (payload: { title: string; artist: string; isPlaying: boolean }) => Promise<{ ok: boolean }>;
  selectMusicFolder: () => Promise<{ canceled: boolean; folderPath?: string; files: LocalAudioFileInfo[] }>;
  signInGoogleYtm: () => Promise<{ canceled: boolean; cookie?: string }>;
  resolveStreamViaBrowser: (
    videoId: string,
    forceRefresh?: boolean,
  ) => Promise<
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
  >;
  getAppVersion: () => Promise<AppVersionInfo>;
  checkForUpdates: (repo?: string) => Promise<UpdateCheckResult>;
  downloadAndInstallUpdate: (asset: ReleaseAssetInfo) => Promise<{ ok: boolean; mode?: 'installer' | 'portable'; error?: string }>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean }>;
  onWindowStateChange: (listener: (state: { isMaximized: boolean }) => void) => () => void;
  onMediaCommand: (listener: (command: MediaCommand) => void) => () => void;
  onUpdateStatus: (listener: (event: UpdateProgressEvent) => void) => () => void;
}

const api: CadenceDesktopAPI = {
  isElectron: true,
  platform: process.platform,
  minimize: () => ipcRenderer.invoke('cadence:window-minimize'),
  toggleMaximize: () => ipcRenderer.invoke('cadence:window-toggle-maximize'),
  close: () => ipcRenderer.invoke('cadence:window-close'),
  isMaximized: () => ipcRenderer.invoke('cadence:window-is-maximized'),
  setDesktopPrefs: (prefs) => ipcRenderer.invoke('cadence:set-desktop-prefs', prefs),
  updatePlaybackState: (payload) => ipcRenderer.invoke('cadence:update-playback-state', payload),
  selectMusicFolder: () => ipcRenderer.invoke('cadence:select-music-folder'),
  signInGoogleYtm: () => ipcRenderer.invoke('cadence:google-sign-in'),
  resolveStreamViaBrowser: (videoId, forceRefresh) =>
    ipcRenderer.invoke('cadence:resolve-stream-via-browser', videoId, forceRefresh),
  getAppVersion: () => ipcRenderer.invoke('cadence:get-app-version'),
  checkForUpdates: (repo) => ipcRenderer.invoke('cadence:check-for-updates', repo),
  downloadAndInstallUpdate: (asset) => ipcRenderer.invoke('cadence:download-and-install-update', asset),
  openExternalUrl: (url) => ipcRenderer.invoke('cadence:open-external-url', url),
  onWindowStateChange: (listener) => {
    const handler = (_event: unknown, state: { isMaximized: boolean }) => listener(state);
    ipcRenderer.on('cadence:window-state', handler);
    return () => ipcRenderer.removeListener('cadence:window-state', handler);
  },
  onMediaCommand: (listener) => {
    const handler = (_event: unknown, command: MediaCommand) => listener(command);
    ipcRenderer.on('cadence:media-command', handler);
    return () => ipcRenderer.removeListener('cadence:media-command', handler);
  },
  onUpdateStatus: (listener) => {
    const handler = (_event: unknown, payload: UpdateProgressEvent) => listener(payload);
    ipcRenderer.on('cadence:update-status', handler);
    return () => ipcRenderer.removeListener('cadence:update-status', handler);
  },
};

contextBridge.exposeInMainWorld('cadenceDesktop', api);

import {
  DEFAULT_UPDATE_REPO,
  isAllowedGithubReleaseUrl,
  type ReleaseAssetInfo,
  type UpdateCheckResult,
  type UpdateProgressEvent,
} from '../utils/updateLogic';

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
  isElectron: boolean;
  platform: string;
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

declare global {
  interface Window {
    cadenceDesktop?: CadenceDesktopAPI;
  }
}

const PREVIEW_VERSION = '1.0.14';

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.cadenceDesktop?.isElectron);
}

export function getDesktopBridge(): CadenceDesktopAPI {
  if (typeof window !== 'undefined' && window.cadenceDesktop) {
    return window.cadenceDesktop;
  }

  return {
    isElectron: false,
    platform: 'win32-preview',
    minimize: async () => {},
    toggleMaximize: async () => {
      if (typeof document === 'undefined') return false;
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          return true;
        }
        await document.exitFullscreen();
        return false;
      } catch {
        return false;
      }
    },
    close: async () => {},
    isMaximized: async () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
    setDesktopPrefs: async () => ({ ok: true }),
    updatePlaybackState: async (payload) => {
      if (typeof document !== 'undefined') {
        document.title = payload.isPlaying
          ? `${payload.title} · ${payload.artist} — Cadence`
          : 'Cadence for Windows';
      }
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: payload.title,
            artist: payload.artist,
            album: 'Cadence for Windows',
          });
          navigator.mediaSession.playbackState = payload.isPlaying ? 'playing' : 'paused';
        } catch {
          // Ignore unsupported MediaMetadata environments
        }
      }
      return { ok: true };
    },
    selectMusicFolder: async () => ({ canceled: true, files: [] }),
    signInGoogleYtm: async () => ({ canceled: true }),
    resolveStreamViaBrowser: async () => ({
      ok: false,
      reason: 'Hidden browser stream resolver runs inside the Windows desktop app.',
    }),
    getAppVersion: async () => ({
      version: PREVIEW_VERSION,
      repo: DEFAULT_UPDATE_REPO,
      isPackaged: false,
      isPortable: false,
    }),
    checkForUpdates: async (repo) => {
      const targetRepo = (repo || DEFAULT_UPDATE_REPO).trim();
      try {
        const qs = new URLSearchParams({
          repo: targetRepo,
          currentVersion: PREVIEW_VERSION,
        });
        const resp = await fetch(`/api/updates/check?${qs.toString()}`);
        return (await resp.json()) as UpdateCheckResult;
      } catch (err) {
        return {
          status: 'error',
          currentVersion: PREVIEW_VERSION,
          repo: targetRepo,
          message: err instanceof Error ? err.message : 'Unable to check for updates.',
        };
      }
    },
    downloadAndInstallUpdate: async () => ({
      ok: false,
      error: 'Automatic in-place installation runs inside the Windows desktop app.',
    }),
    openExternalUrl: async (url) => {
      if (!isAllowedGithubReleaseUrl(url)) return { ok: false };
      window.open(url, '_blank', 'noopener,noreferrer');
      return { ok: true };
    },
    onWindowStateChange: () => () => {},
    onMediaCommand: () => () => {},
    onUpdateStatus: () => () => {},
  };
}

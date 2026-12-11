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
  onWindowStateChange: (listener: (state: { isMaximized: boolean }) => void) => () => void;
  onMediaCommand: (listener: (command: MediaCommand) => void) => () => void;
}

declare global {
  interface Window {
    cadenceDesktop?: CadenceDesktopAPI;
  }
}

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
    onWindowStateChange: () => () => {},
    onMediaCommand: () => () => {},
  };
}

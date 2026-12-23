import { apiResolveAudioStream, apiSearchYtm } from '../api/cadenceApi';
import { getDesktopBridge, isElectronRuntime } from '../electron/desktopBridge';
import type { CadenceSettings, Track } from '../models/cadence';
import {
  EQ_FREQUENCIES,
  isEmbedDisabledError,
  pickAlternatePlayableTrack,
} from '../utils/cadenceLogic';

export type PlaybackSource = 'none' | 'local' | 'innertube' | 'youtube-embed';

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    elementId: string,
    config: {
      height: string;
      width: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function describeYtError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube track ID.';
    case 5:
      return 'HTML5 player error while decoding this track.';
    case 100:
      return 'Track was removed or marked private on YouTube Music.';
    case 101:
    case 150:
      return 'YouTube embed disabled by rights holder for this track.';
    case 153:
      return 'YouTube rejected the embed referrer header (Error 153).';
    default:
      return `YouTube playback error (code ${code}).`;
  }
}

/**
 * Real Dual-Path Cadence Desktop Audio Engine:
 * 1. Direct InnerTube Audio Stream (`IOS` -> `ANDROID_VR` -> `TVHTML5_SIMPLY_EMBEDDED_PLAYER` ->
 *    `TVHTML5` -> `IOS_AUTH`) proxied with Range seeking through `/api/ytm/audio-proxy/:videoId`
 *    into the Web Audio API 10-band BiquadFilter EQ, Bass Boost, Compressor, and 32-band FFT Analyser.
 * 2. Local Audio File Playback (MP3/FLAC/WAV/OGG/M4A) routed through the exact same Web Audio DSP chain.
 * 3. Official YouTube IFrame Player API (`YT.Player`) for Video Mode or automatic fallback when
 *    direct stream resolution is unavailable. Never advances fake playback time when audio is not playing.
 */
export class CadenceWebAudioEngine {
  private ctx: AudioContext | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private bassBoostFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private inputBus: GainNode | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private audioElEventsBound = false;

  private ytPlayer: YTPlayerInstance | null = null;
  private ytReady = false;
  private ytLoading = false;
  private pendingYtCommand: { videoId: string; autoPlay: boolean; startSeconds?: number } | null = null;
  private ytRetryCount = 0;
  private ytWatchdogTimer: number | null = null;

  private activeSource: PlaybackSource = 'none';
  private videoMode = false;
  private loadGeneration = 0;
  private lastStreamError: string | null = null;
  private activeVideoId = '';
  private webviewRetriedIds = new Set<string>();
  private triedAlternateIds = new Set<string>();
  private alternateAttempts = 0;

  private onPlaybackStateChange?: (playing: boolean) => void;
  private onTrackEnded?: () => void;
  private onPlaybackError?: (message: string) => void;
  private onPlaybackNotice?: (message: string) => void;
  private onSourceChange?: (source: PlaybackSource) => void;

  private currentTrack: Track | null = null;
  private lastSettings: CadenceSettings | null = null;
  private isPlaying = false;
  private ytActuallyPlaying = false;
  private volume = 0.82;
  private playbackSpeed = 1.0;

  private savedPositionMs = 0;
  private freqBins = new Uint8Array(128);
  private smoothedBands = new Float32Array(32);

  public setCallbacks(cbs: {
    onPlaybackStateChange?: (playing: boolean) => void;
    onTrackEnded?: () => void;
    onPlaybackError?: (message: string) => void;
    onPlaybackNotice?: (message: string) => void;
    onSourceChange?: (source: PlaybackSource) => void;
  }): void {
    this.onPlaybackStateChange = cbs.onPlaybackStateChange;
    this.onTrackEnded = cbs.onTrackEnded;
    this.onPlaybackError = cbs.onPlaybackError;
    this.onPlaybackNotice = cbs.onPlaybackNotice;
    this.onSourceChange = cbs.onSourceChange;
  }

  public getPlaybackSource(): PlaybackSource {
    return this.activeSource;
  }

  private setActiveSource(source: PlaybackSource): void {
    if (this.activeSource !== source) {
      this.activeSource = source;
      this.onSourceChange?.(source);
    }
  }

  private clearYtWatchdog(): void {
    if (this.ytWatchdogTimer !== null) {
      window.clearTimeout(this.ytWatchdogTimer);
      this.ytWatchdogTimer = null;
    }
  }

  private scheduleYtWatchdog(videoId: string): void {
    this.clearYtWatchdog();
    if (typeof window === 'undefined') return;
    this.ytWatchdogTimer = window.setTimeout(() => {
      if (this.activeSource !== 'youtube-embed') return;
      if (!this.currentTrack || this.currentTrack.id !== videoId) return;
      if (!this.ytReady || !this.ytPlayer) return;
      try {
        const state = this.ytPlayer.getPlayerState();
        // 1 = PLAYING
        if (state === 1) return;
        if (this.ytRetryCount < 1 && this.isPlaying) {
          this.ytRetryCount += 1;
          const resumeSec = Math.max(0, Math.floor(this.savedPositionMs / 1000));
          this.ytPlayer.loadVideoById(videoId, resumeSec);
          this.ytPlayer.unMute?.();
          this.ytPlayer.playVideo();
          this.scheduleYtWatchdog(videoId);
        } else {
          this.ytActuallyPlaying = false;
          this.isPlaying = false;
          this.onPlaybackStateChange?.(false);
          const detail = this.lastStreamError ? ` (${this.lastStreamError})` : '';
          this.onPlaybackError?.(
            `Unable to play "${this.currentTrack.title}" right now${detail}. Sign in with Google or try playing in the desktop app.`,
          );
        }
      } catch {
        this.ytActuallyPlaying = false;
        this.isPlaying = false;
        this.onPlaybackStateChange?.(false);
      }
    }, 18_000);
  }

  private isYouTubeTrack(track: Track | null): boolean {
    return Boolean(track && !track.localFileUrl && YOUTUBE_ID_RE.test(track.id));
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
      this.audioEl.crossOrigin = 'anonymous';
    }
    if (!this.audioElEventsBound) {
      this.audioElEventsBound = true;
      this.audioEl.addEventListener('playing', () => {
        if (this.activeSource !== 'local' && this.activeSource !== 'innertube') return;
        this.isPlaying = true;
        this.onPlaybackStateChange?.(true);
      });
      this.audioEl.addEventListener('pause', () => {
        if (this.activeSource !== 'local' && this.activeSource !== 'innertube') return;
        if (this.audioEl && !this.audioEl.ended) {
          this.isPlaying = false;
          this.onPlaybackStateChange?.(false);
        }
      });
      this.audioEl.addEventListener('ended', () => {
        if (this.activeSource !== 'local' && this.activeSource !== 'innertube') return;
        this.isPlaying = false;
        this.onTrackEnded?.();
      });
      this.audioEl.addEventListener('timeupdate', () => {
        if (
          this.audioEl &&
          (this.activeSource === 'local' || this.activeSource === 'innertube') &&
          Number.isFinite(this.audioEl.currentTime)
        ) {
          this.savedPositionMs = Math.floor(this.audioEl.currentTime * 1000);
        }
      });
      this.audioEl.addEventListener('error', () => {
        if (this.activeSource === 'innertube' && this.currentTrack && this.lastSettings) {
          const track = this.currentTrack;
          const settings = this.lastSettings;
          const resumeSec = Math.max(0, this.savedPositionMs / 1000);
          const videoId = this.activeVideoId || track.id;
          // Inside Electron, allow one fresh hidden-browser stream re-capture if URL expired
          if (isElectronRuntime() && !this.webviewRetriedIds.has(videoId)) {
            this.webviewRetriedIds.add(videoId);
            const gen = this.loadGeneration;
            void this.retryViaElectronBrowser(gen, track, videoId, settings, resumeSec);
            return;
          }
          this.lastStreamError = 'Direct audio stream ended or was blocked';
          this.startYouTubeEmbed(track, this.isPlaying, settings, resumeSec, videoId);
        } else if (this.activeSource === 'local' && this.currentTrack) {
          this.isPlaying = false;
          this.onPlaybackStateChange?.(false);
          this.onPlaybackError?.(`Could not decode local file "${this.currentTrack.title}".`);
        }
      });
    }
    return this.audioEl;
  }

  private attachAudioElementToWebAudio(el: HTMLAudioElement): void {
    if (this.ensureWebAudioGraph() && this.ctx && this.inputBus && !this.mediaSource) {
      try {
        this.mediaSource = this.ctx.createMediaElementSource(el);
        this.mediaSource.connect(this.inputBus);
      } catch {
        // Ignore duplicate attach
      }
    }
  }

  public initYouTubePlayer(hostElementId = 'cadence-yt-player-host'): void {
    if (typeof window === 'undefined' || this.ytPlayer || this.ytLoading) return;
    if (!document.getElementById(hostElementId)) return;
    this.ytLoading = true;

    const mountPlayer = () => {
      if (!window.YT?.Player || this.ytPlayer) return;
      try {
        this.ytPlayer = new window.YT.Player(hostElementId, {
          height: '100%',
          width: '100%',
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
            widget_referrer: window.location.href,
          },
          events: {
            onReady: () => {
              this.ytReady = true;
              try {
                if (this.volume > 0) this.ytPlayer?.unMute?.();
                this.ytPlayer?.setVolume(Math.round(this.volume * 100));
              } catch {
                // Ignore
              }
              if (this.pendingYtCommand) {
                const { videoId, autoPlay, startSeconds = 0 } = this.pendingYtCommand;
                this.pendingYtCommand = null;
                if (autoPlay && this.activeSource === 'youtube-embed') {
                  this.ytPlayer?.unMute?.();
                  this.ytPlayer?.setVolume(Math.round(this.volume * 100));
                  this.ytPlayer?.loadVideoById(videoId, startSeconds);
                  this.ytPlayer?.playVideo();
                  this.scheduleYtWatchdog(videoId);
                } else if (this.activeSource === 'youtube-embed') {
                  this.ytPlayer?.cueVideoById(videoId, startSeconds);
                }
              }
            },
            onStateChange: (event) => {
              if (this.activeSource !== 'youtube-embed') return;
              if (!this.isYouTubeTrack(this.currentTrack)) return;
              if (event.data === 1) {
                this.ytRetryCount = 0;
                this.clearYtWatchdog();
                this.ytActuallyPlaying = true;
                this.isPlaying = true;
                this.onPlaybackStateChange?.(true);
              } else if (event.data === 2) {
                this.clearYtWatchdog();
                this.ytActuallyPlaying = false;
                this.isPlaying = false;
                this.onPlaybackStateChange?.(false);
              } else if (event.data === 0) {
                this.clearYtWatchdog();
                this.ytActuallyPlaying = false;
                this.isPlaying = false;
                this.onTrackEnded?.();
              } else if (event.data === 3 && this.currentTrack && this.isPlaying) {
                if (this.ytWatchdogTimer === null) {
                  this.scheduleYtWatchdog(this.currentTrack.id);
                }
              }
            },
            onError: (event) => {
              const errCode = event?.data ?? -1;
              const ytErr = describeYtError(errCode);
              const failingId = this.activeVideoId || this.currentTrack?.id || '';
              console.error('[Cadence Audio] YT error:', errCode, ytErr, failingId);
              if (this.activeSource !== 'youtube-embed') return;
              this.clearYtWatchdog();
              this.ytActuallyPlaying = false;
              if (!this.currentTrack) return;

              // Automatically try an alternate playable upload when rights-holder disables embedding (101/150)
              if (
                isEmbedDisabledError(errCode) &&
                this.lastSettings &&
                this.alternateAttempts < 2
              ) {
                const gen = this.loadGeneration;
                const track = this.currentTrack;
                const settings = this.lastSettings;
                const resumeSec = Math.max(0, this.savedPositionMs / 1000);
                void this.tryAlternateVersionFallback(
                  gen,
                  track,
                  failingId,
                  settings,
                  resumeSec,
                  ytErr,
                );
                return;
              }

              this.isPlaying = false;
              this.onPlaybackStateChange?.(false);
              const extra =
                this.lastStreamError && this.lastStreamError.toLowerCase().includes('bot')
                  ? ' YouTube requires verification or a signed-in Google account on this network.'
                  : '';
              this.onPlaybackError?.(`Cannot play "${this.currentTrack.title}": ${ytErr}${extra}`);
            },
          },
        });
      } catch {
        this.ytLoading = false;
      }
    };

    if (window.YT?.Player) {
      mountPlayer();
      return;
    }

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      mountPlayer();
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  }

  private ensureWebAudioGraph(): boolean {
    if (typeof window === 'undefined') return false;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const inputBus = ctx.createGain();
      inputBus.gain.value = 1.0;
      this.inputBus = inputBus;

      const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
        const node = ctx.createBiquadFilter();
        node.type =
          idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        node.frequency.value = freq;
        node.Q.value = 1.25;
        node.gain.value = 0;
        return node;
      });
      this.eqFilters = filters;

      const bassBoost = ctx.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.value = 85;
      bassBoost.gain.value = 0;
      this.bassBoostFilter = bassBoost;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.16;
      this.compressor = compressor;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.volume;
      this.masterGain = masterGain;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      this.analyser = analyser;
      this.freqBins = new Uint8Array(analyser.frequencyBinCount);

      let cursor: AudioNode = inputBus;
      for (const f of filters) {
        cursor.connect(f);
        cursor = f;
      }
      cursor.connect(bassBoost);
      bassBoost.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      return true;
    } catch {
      return false;
    }
  }

  public applySettings(settings: CadenceSettings): void {
    this.lastSettings = settings;
    this.playbackSpeed = settings.playbackSpeed;
    if (this.audioEl) {
      this.audioEl.playbackRate = settings.playbackSpeed;
    }
    if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.setPlaybackRate(settings.playbackSpeed);
      } catch {
        // Ignore unsupported rates
      }
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    this.eqFilters.forEach((filter, idx) => {
      const targetGain = settings.eqEnabled ? (settings.eqBandsDb[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(targetGain, now, 0.03);
    });

    if (this.bassBoostFilter) {
      const boostDb = (settings.bassBoostStrength / 100) * 9;
      this.bassBoostFilter.gain.setTargetAtTime(boostDb, now, 0.03);
    }

    if (this.compressor) {
      this.compressor.ratio.setTargetAtTime(settings.loudnessNormalization ? 3.5 : 1.0, now, 0.05);
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
    if (this.audioEl) {
      this.audioEl.volume = 1.0; // Master GainNode controls level when routed through Web Audio
      if (!this.mediaSource) {
        this.audioEl.volume = this.volume;
      }
    }
    if (this.ytReady && this.ytPlayer) {
      try {
        if (this.volume > 0) this.ytPlayer.unMute?.();
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
      } catch {
        // Ignore
      }
    }
  }

  public setVideoMode(enabled: boolean): void {
    if (this.videoMode === enabled) return;
    this.videoMode = enabled;
    if (!this.currentTrack || !this.isYouTubeTrack(this.currentTrack) || !this.lastSettings) return;
    const posSec = Math.max(0, this.getPositionMs() / 1000);
    const shouldPlay = this.isPlaying;
    if (enabled && this.activeSource !== 'youtube-embed') {
      if (this.audioEl) this.audioEl.pause();
      this.startYouTubeEmbed(this.currentTrack, shouldPlay, this.lastSettings, posSec);
    } else if (!enabled && this.activeSource === 'youtube-embed') {
      this.loadTrack(this.currentTrack, shouldPlay, this.lastSettings, posSec);
    }
  }

  private startYouTubeEmbed(
    track: Track,
    autoPlay: boolean,
    settings: CadenceSettings,
    startSeconds: number,
    videoIdOverride?: string,
  ): void {
    const targetId = videoIdOverride || track.id;
    this.activeVideoId = targetId;
    this.setActiveSource('youtube-embed');
    this.ytActuallyPlaying = false;
    this.initYouTubePlayer();

    if (this.ytReady && this.ytPlayer) {
      try {
        if (this.volume > 0) this.ytPlayer.unMute?.();
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
        this.ytPlayer.setPlaybackRate(settings.playbackSpeed);
        if (autoPlay) {
          this.ytPlayer.loadVideoById(targetId, startSeconds);
          this.ytPlayer.playVideo();
          this.scheduleYtWatchdog(targetId);
        } else {
          this.ytPlayer.cueVideoById(targetId, startSeconds);
        }
      } catch {
        this.isPlaying = false;
        this.onPlaybackStateChange?.(false);
        this.onPlaybackError?.(`Unable to initialize YouTube player for "${track.title}".`);
      }
    } else {
      this.pendingYtCommand = { videoId: targetId, autoPlay, startSeconds };
    }
  }

  public loadTrack(
    track: Track,
    autoPlay: boolean,
    settings: CadenceSettings,
    startSeconds = 0,
  ): void {
    const gen = ++this.loadGeneration;
    this.clearYtWatchdog();
    this.ytRetryCount = 0;
    this.ytActuallyPlaying = false;
    this.lastStreamError = null;
    this.activeVideoId = track.id;
    this.webviewRetriedIds.clear();
    this.triedAlternateIds = new Set([track.id]);
    this.alternateAttempts = 0;
    this.lastSettings = settings;

    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // Ignore
      }
    }

    const safeStartSec = Math.max(0, Number.isFinite(startSeconds) ? startSeconds : 0);
    this.currentTrack = track;
    this.savedPositionMs = Math.floor(safeStartSec * 1000);
    this.isPlaying = autoPlay;

    if (track.localFileUrl) {
      this.setActiveSource('local');
      const el = this.ensureAudioElement();
      el.src = track.localFileUrl;
      el.currentTime = safeStartSec;
      el.playbackRate = settings.playbackSpeed;
      this.attachAudioElementToWebAudio(el);
      this.applySettings(settings);
      if (autoPlay) {
        void el.play().catch(() => {
          this.isPlaying = false;
          this.onPlaybackStateChange?.(false);
        });
      }
      return;
    }

    if (this.isYouTubeTrack(track)) {
      if (this.videoMode) {
        this.startYouTubeEmbed(track, autoPlay, settings, safeStartSec);
        return;
      }

      if (!autoPlay) {
        // Cued on cold start: prepare silently; resolve direct stream when user hits Play
        this.setActiveSource('none');
        this.pendingYtCommand = null;
        return;
      }

      // Primary Song Mode path: resolve direct audio stream -> Web Audio 10-band EQ + FFT Pulse Halo
      this.setActiveSource('innertube');
      this.ensureWebAudioGraph();
      void this.resolveAndPlayDirectStream(gen, track, settings, safeStartSec);
    } else {
      this.setActiveSource('none');
      this.isPlaying = false;
      this.onPlaybackStateChange?.(false);
    }
  }

  private async playProxyUrl(
    gen: number,
    track: Track,
    videoId: string,
    proxyUrl: string,
    settings: CadenceSettings,
    startSeconds: number,
  ): Promise<boolean> {
    if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return false;
    this.activeVideoId = videoId;
    const el = this.ensureAudioElement();
    this.setActiveSource('innertube');
    el.src = proxyUrl;
    el.playbackRate = settings.playbackSpeed;
    this.attachAudioElementToWebAudio(el);
    this.applySettings(settings);
    this.setVolume(this.volume);

    const startAt = () => {
      if (startSeconds > 0 && Number.isFinite(el.duration) && startSeconds < el.duration) {
        el.currentTime = startSeconds;
      }
    };
    if (el.readyState >= 1) {
      startAt();
    } else {
      el.addEventListener('loadedmetadata', startAt, { once: true });
    }

    if (!this.isPlaying) return true;
    try {
      await el.play();
      return true;
    } catch (err) {
      if (gen !== this.loadGeneration) return false;
      const msg = err instanceof Error ? err.message : 'Playback blocked by browser.';
      this.lastStreamError = msg;
      console.warn('[Cadence Audio] Direct <audio> play failed:', msg);
      return false;
    }
  }

  private async retryViaElectronBrowser(
    gen: number,
    track: Track,
    videoId: string,
    settings: CadenceSettings,
    startSeconds: number,
  ): Promise<void> {
    console.warn('[Cadence Audio] Retrying stream capture via hidden browser:', videoId);
    const refreshed = await getDesktopBridge().resolveStreamViaBrowser(videoId, true);
    if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;
    if (refreshed.ok) {
      const played = await this.playProxyUrl(
        gen,
        track,
        videoId,
        `${refreshed.proxyUrl}?t=${Date.now()}`,
        settings,
        startSeconds,
      );
      if (played) return;
    } else {
      this.lastStreamError = refreshed.reason;
    }
    this.startYouTubeEmbed(track, this.isPlaying, settings, startSeconds, videoId);
  }

  private async tryAlternateVersionFallback(
    gen: number,
    track: Track,
    failingId: string,
    settings: CadenceSettings,
    startSeconds: number,
    ytErr: string,
  ): Promise<void> {
    this.triedAlternateIds.add(failingId);
    this.alternateAttempts += 1;

    const cleanArtist = track.artist.replace(/\s*-\s*Topic$/i, '').split(/[,&•]/)[0]?.trim() || '';
    const searchQuery = `${track.title} ${cleanArtist} audio`.trim();

    try {
      const [allRes, songRes] = await Promise.all([
        apiSearchYtm(searchQuery, 'all'),
        apiSearchYtm(`${track.title} ${cleanArtist}`.trim(), 'songs'),
      ]);
      if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;

      const combined = [...allRes.tracks, ...songRes.tracks];
      const alternate = pickAlternatePlayableTrack(track, combined, this.triedAlternateIds);
      if (!alternate) {
        this.isPlaying = false;
        this.onPlaybackStateChange?.(false);
        this.onPlaybackError?.(`Cannot play "${track.title}": ${ytErr}`);
        return;
      }

      this.triedAlternateIds.add(alternate.id);
      console.warn(
        '[Cadence Audio] Embed disabled, trying alternate upload:',
        track.id,
        '->',
        alternate.id,
        alternate.title,
      );
      this.onPlaybackNotice?.(`Trying playable alternate version of "${track.title}"`);

      if (isElectronRuntime()) {
        const browserRes = await getDesktopBridge().resolveStreamViaBrowser(alternate.id, false);
        if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;
        if (browserRes.ok) {
          const played = await this.playProxyUrl(
            gen,
            track,
            alternate.id,
            browserRes.proxyUrl,
            settings,
            startSeconds,
          );
          if (played) return;
        }
      }

      this.startYouTubeEmbed(track, true, settings, startSeconds, alternate.id);
    } catch {
      if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;
      this.isPlaying = false;
      this.onPlaybackStateChange?.(false);
      this.onPlaybackError?.(`Cannot play "${track.title}": ${ytErr}`);
    }
  }

  private async resolveAndPlayDirectStream(
    gen: number,
    track: Track,
    settings: CadenceSettings,
    startSeconds: number,
  ): Promise<void> {
    const inElectron = isElectronRuntime();
    let resolved = await apiResolveAudioStream(track.id, false, inElectron);
    if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;

    if (resolved.ok) {
      const played = await this.playProxyUrl(
        gen,
        track,
        track.id,
        resolved.proxyUrl,
        settings,
        startSeconds,
      );
      if (played) return;
    }

    // In Windows Electron, match upstream Cadence WebViewStreamResolver to play tracks even when
    // InnerTube direct URLs are blocked or rights-holders disable third-party iframe embeds (101/150).
    if (inElectron) {
      console.info(
        '[Cadence Audio] Resolving stream via hidden browser:',
        track.id,
        resolved.ok ? 'play_retry' : resolved.status,
      );
      const browserRes = await getDesktopBridge().resolveStreamViaBrowser(track.id, false);
      if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;
      if (browserRes.ok) {
        const played = await this.playProxyUrl(
          gen,
          track,
          track.id,
          browserRes.proxyUrl,
          settings,
          startSeconds,
        );
        if (played) return;
      } else {
        this.lastStreamError = browserRes.reason;
        console.warn('[Cadence Audio] Hidden browser stream resolver failed:', browserRes.reason);
      }

      // If we skipped InnerTube initially because preferWebview was active, give InnerTube one quick try
      if (!resolved.ok && resolved.status === 'WEBVIEW_PREFERRED') {
        resolved = await apiResolveAudioStream(track.id, false, false);
        if (gen !== this.loadGeneration || this.currentTrack?.id !== track.id) return;
        if (resolved.ok) {
          const played = await this.playProxyUrl(
            gen,
            track,
            track.id,
            resolved.proxyUrl,
            settings,
            startSeconds,
          );
          if (played) return;
        }
      }
    }

    if (!resolved.ok) {
      this.lastStreamError = resolved.reason;
      console.warn(
        '[Cadence Audio] Direct stream unavailable, falling back to YT embed:',
        resolved.status,
        resolved.reason,
        resolved.clientErrors ?? [],
        track.id,
      );
    }

    this.startYouTubeEmbed(track, this.isPlaying, settings, startSeconds);
  }

  public play(settings: CadenceSettings): void {
    if (!this.currentTrack) return;
    this.lastSettings = settings;
    this.applySettings(settings);
    this.isPlaying = true;

    if (this.currentTrack.localFileUrl && this.audioEl && this.activeSource === 'local') {
      this.ensureWebAudioGraph();
      void this.audioEl.play().catch(() => {
        this.isPlaying = false;
        this.onPlaybackStateChange?.(false);
      });
      return;
    }

    if (this.activeSource === 'innertube' && this.audioEl && this.audioEl.src) {
      this.ensureWebAudioGraph();
      void this.audioEl.play().catch(() => {
        if (this.currentTrack) {
          this.startYouTubeEmbed(
            this.currentTrack,
            true,
            settings,
            Math.max(0, this.savedPositionMs / 1000),
          );
        }
      });
      return;
    }

    if (this.isYouTubeTrack(this.currentTrack)) {
      if (this.activeSource === 'youtube-embed' && this.ytReady && this.ytPlayer) {
        try {
          if (this.volume > 0) this.ytPlayer.unMute?.();
          this.ytPlayer.setVolume(Math.round(this.volume * 100));
          this.ytPlayer.playVideo();
          this.scheduleYtWatchdog(this.currentTrack.id);
        } catch {
          this.isPlaying = false;
          this.onPlaybackStateChange?.(false);
        }
      } else {
        this.loadTrack(
          this.currentTrack,
          true,
          settings,
          Math.max(0, this.savedPositionMs / 1000),
        );
      }
    }
  }

  public pause(): void {
    this.isPlaying = false;
    this.ytActuallyPlaying = false;
    this.clearYtWatchdog();
    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // Ignore
      }
    }
  }

  public seekTo(ms: number): void {
    if (!this.currentTrack) return;
    const maxDur = this.getDurationMs() || this.currentTrack.durationMs;
    const clamped = Math.max(0, Math.min(maxDur, ms));
    this.savedPositionMs = clamped;

    if (
      (this.activeSource === 'local' || this.activeSource === 'innertube') &&
      this.audioEl &&
      this.audioEl.src
    ) {
      this.audioEl.currentTime = clamped / 1000;
      return;
    }
    if (this.activeSource === 'youtube-embed' && this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.seekTo(clamped / 1000, true);
      } catch {
        // Ignore
      }
    }
  }

  public getPositionMs(): number {
    if (!this.currentTrack) return 0;
    if (
      (this.activeSource === 'local' || this.activeSource === 'innertube') &&
      this.audioEl &&
      Number.isFinite(this.audioEl.currentTime) &&
      this.audioEl.src
    ) {
      this.savedPositionMs = Math.floor(this.audioEl.currentTime * 1000);
      return this.savedPositionMs;
    }
    if (this.activeSource === 'youtube-embed' && this.ytReady && this.ytPlayer) {
      try {
        const ytTime = this.ytPlayer.getCurrentTime();
        const ytState = this.ytPlayer.getPlayerState();
        if (Number.isFinite(ytTime) && (ytState === 1 || ytState === 2 || ytTime > 0)) {
          this.savedPositionMs = Math.floor(ytTime * 1000);
          return this.savedPositionMs;
        }
      } catch {
        // Do not fabricate advancing time
      }
    }
    // Honest position: never advance a fake clock when nothing is actually playing
    return Math.floor(this.savedPositionMs);
  }

  public getDurationMs(): number {
    if (!this.currentTrack) return 0;
    if (
      (this.activeSource === 'local' || this.activeSource === 'innertube') &&
      this.audioEl &&
      Number.isFinite(this.audioEl.duration) &&
      this.audioEl.duration > 0
    ) {
      return Math.floor(this.audioEl.duration * 1000);
    }
    if (this.activeSource === 'youtube-embed' && this.ytReady && this.ytPlayer) {
      try {
        const ytDur = this.ytPlayer.getDuration();
        if (Number.isFinite(ytDur) && ytDur > 1) {
          return Math.floor(ytDur * 1000);
        }
      } catch {
        // Ignore
      }
    }
    return this.currentTrack.durationMs;
  }

  public getSpectrumFrame(nowSec: number): { bands: Float32Array; beat: number } {
    let realSignal = false;
    if (
      (this.activeSource === 'local' || this.activeSource === 'innertube') &&
      this.analyser &&
      this.isPlaying &&
      this.ctx?.state === 'running'
    ) {
      this.analyser.getByteFrequencyData(this.freqBins);
      let sum = 0;
      for (let i = 0; i < 32; i++) sum += this.freqBins[i];
      if (sum > 12) {
        realSignal = true;
        for (let i = 0; i < 32; i++) {
          const binIdx = Math.min(this.freqBins.length - 1, Math.floor(i * 2.2));
          const raw = this.freqBins[binIdx] / 255;
          this.smoothedBands[i] = this.smoothedBands[i] * 0.68 + raw * 0.32;
        }
      }
    }

    if (!realSignal) {
      // Only animate pulse when YouTube iframe genuinely reports PLAYING (cross-origin PCM is inaccessible)
      const animateActive = this.activeSource === 'youtube-embed' && this.ytActuallyPlaying;
      const bpm = 116;
      const beatPhase = (nowSec * (bpm / 60)) % 1;
      const kickEnv = animateActive ? Math.exp(-beatPhase * 5.2) : 0.02;
      for (let i = 0; i < 32; i++) {
        const wave = animateActive
          ? 0.14 +
            kickEnv * (i < 8 ? 0.5 : 0.22) +
            Math.max(0, Math.sin(nowSec * (2.6 + i * 0.27) + i * 0.65)) * 0.28
          : 0.04 + Math.sin(nowSec * 1.1 + i * 0.4) * 0.015;
        this.smoothedBands[i] = this.smoothedBands[i] * 0.72 + Math.min(1, wave) * 0.28;
      }
    }

    const beat = Math.min(
      1,
      (this.smoothedBands[0] +
        this.smoothedBands[1] +
        this.smoothedBands[2] +
        this.smoothedBands[3]) /
        3.4,
    );
    return { bands: this.smoothedBands, beat };
  }

  public destroy(): void {
    this.loadGeneration += 1;
    this.clearYtWatchdog();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
    }
    if (this.ytPlayer) {
      try {
        this.ytPlayer.destroy();
      } catch {
        // Ignore
      }
      this.ytPlayer = null;
      this.ytReady = false;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

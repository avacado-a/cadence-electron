import type { CadenceSettings, Track } from '../models/cadence';
import { EQ_FREQUENCIES } from '../utils/cadenceLogic';

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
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
        onError?: () => void;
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

/**
 * Dual-Mode Cadence Desktop Audio Engine:
 * 1. Real YouTube Music Full-Length Audio via Official YouTube IFrame Player API (`YT.Player`)
 *    for all YouTube Music videoIds (real songs, real duration, real seeking, real volume/speed).
 * 2. Real Local Audio File Playback (MP3/FLAC/WAV/OGG/M4A) routed through Web Audio API
 *    10-band BiquadFilterNode Equalizer, Bass Boost, Loudness Compressor, and FFT AnalyserNode.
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

  private ytPlayer: YTPlayerInstance | null = null;
  private ytReady = false;
  private ytLoading = false;
  private pendingYtCommand: { videoId: string; autoPlay: boolean; startSeconds?: number } | null = null;
  private ytRetryCount = 0;
  private ytWatchdogTimer: number | null = null;
  private onPlaybackStateChange?: (playing: boolean) => void;
  private onTrackEnded?: () => void;
  private onPlaybackError?: (message: string) => void;

  private currentTrack: Track | null = null;
  private isPlaying = false;
  private volume = 0.82;
  private playbackSpeed = 1.0;

  private virtualPositionMs = 0;
  private lastTickTime = 0;
  private freqBins = new Uint8Array(128);
  private smoothedBands = new Float32Array(32);

  public setCallbacks(cbs: {
    onPlaybackStateChange?: (playing: boolean) => void;
    onTrackEnded?: () => void;
    onPlaybackError?: (message: string) => void;
  }): void {
    this.onPlaybackStateChange = cbs.onPlaybackStateChange;
    this.onTrackEnded = cbs.onTrackEnded;
    this.onPlaybackError = cbs.onPlaybackError;
  }

  private clearYtWatchdog(): void {
    if (this.ytWatchdogTimer !== null) {
      window.clearTimeout(this.ytWatchdogTimer);
      this.ytWatchdogTimer = null;
    }
  }

  // Matches upstream v14: 25s timeout watchdog with retry chain and cold-start buffering nudge
  private scheduleYtWatchdog(videoId: string): void {
    this.clearYtWatchdog();
    if (typeof window === 'undefined') return;
    this.ytWatchdogTimer = window.setTimeout(() => {
      if (!this.isPlaying || !this.currentTrack || this.currentTrack.id !== videoId) return;
      if (!this.ytReady || !this.ytPlayer) return;
      try {
        const state = this.ytPlayer.getPlayerState();
        // 1 = PLAYING
        if (state === 1) return;
        if (this.ytRetryCount < 2) {
          this.ytRetryCount += 1;
          const resumeSec = Math.max(0, Math.floor(this.virtualPositionMs / 1000));
          // Retry nudge on cold-start/buffering stall (upstream v11/v14)
          this.ytPlayer.loadVideoById(videoId, resumeSec);
          this.ytPlayer.playVideo();
          this.scheduleYtWatchdog(videoId);
        } else {
          this.onPlaybackError?.(
            'YouTube stream timed out on this track. Check your connection or try the next song.',
          );
        }
      } catch {
        // Ignore transient iframe error
      }
    }, 25_000);
  }

  private isYouTubeTrack(track: Track | null): boolean {
    return Boolean(track && !track.localFileUrl && YOUTUBE_ID_RE.test(track.id));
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
          },
          events: {
            onReady: () => {
              this.ytReady = true;
              this.ytPlayer?.setVolume(Math.round(this.volume * 100));
              if (this.pendingYtCommand) {
                const { videoId, autoPlay, startSeconds = 0 } = this.pendingYtCommand;
                this.pendingYtCommand = null;
                if (autoPlay) {
                  this.ytPlayer?.loadVideoById(videoId, startSeconds);
                  this.scheduleYtWatchdog(videoId);
                } else {
                  this.ytPlayer?.cueVideoById(videoId, startSeconds);
                }
              }
            },
            onStateChange: (event) => {
              if (!this.isYouTubeTrack(this.currentTrack)) return;
              if (event.data === 1) {
                this.ytRetryCount = 0;
                this.clearYtWatchdog();
                this.isPlaying = true;
                this.onPlaybackStateChange?.(true);
              } else if (event.data === 2) {
                this.clearYtWatchdog();
                this.isPlaying = false;
                this.onPlaybackStateChange?.(false);
              } else if (event.data === 0) {
                this.clearYtWatchdog();
                this.isPlaying = false;
                this.onTrackEnded?.();
              } else if (event.data === 3 && this.currentTrack && this.isPlaying) {
                // Buffering: arm stall watchdog if not already running
                if (this.ytWatchdogTimer === null) {
                  this.scheduleYtWatchdog(this.currentTrack.id);
                }
              }
            },
            onError: () => {
              this.clearYtWatchdog();
              if (!this.currentTrack) return;
              if (this.ytRetryCount < 1 && this.isPlaying && this.ytPlayer) {
                this.ytRetryCount += 1;
                const resumeSec = Math.max(0, Math.floor(this.virtualPositionMs / 1000));
                try {
                  this.ytPlayer.loadVideoById(this.currentTrack.id, resumeSec);
                  this.scheduleYtWatchdog(this.currentTrack.id);
                  return;
                } catch {
                  // fall through to callback
                }
              }
              this.onPlaybackError?.(
                `Unable to stream "${this.currentTrack.title}" via YouTube embed. Skipping or try another version.`,
              );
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
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const inputBus = ctx.createGain();
      inputBus.gain.value = 1.0;
      this.inputBus = inputBus;

      const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
        const node = ctx.createBiquadFilter();
        node.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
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
    if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
      } catch {
        // Ignore
      }
    }
  }

  public loadTrack(
    track: Track,
    autoPlay: boolean,
    settings: CadenceSettings,
    startSeconds = 0,
  ): void {
    this.clearYtWatchdog();
    this.ytRetryCount = 0;

    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.ytReady && this.ytPlayer && !this.isYouTubeTrack(track)) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // Ignore
      }
    }

    const safeStartSec = Math.max(0, Number.isFinite(startSeconds) ? startSeconds : 0);
    this.currentTrack = track;
    this.virtualPositionMs = Math.floor(safeStartSec * 1000);
    this.lastTickTime = performance.now();
    this.isPlaying = autoPlay;

    if (track.localFileUrl) {
      if (!this.audioEl) {
        this.audioEl = new Audio();
        this.audioEl.crossOrigin = 'anonymous';
        this.audioEl.addEventListener('ended', () => {
          this.isPlaying = false;
          this.onTrackEnded?.();
        });
      }
      this.audioEl.src = track.localFileUrl;
      this.audioEl.currentTime = safeStartSec;
      this.audioEl.playbackRate = settings.playbackSpeed;
      if (this.ensureWebAudioGraph() && this.ctx && this.inputBus && !this.mediaSource) {
        try {
          this.mediaSource = this.ctx.createMediaElementSource(this.audioEl);
          this.mediaSource.connect(this.inputBus);
        } catch {
          // Ignore duplicate attach
        }
      }
      this.applySettings(settings);
      if (autoPlay) {
        void this.audioEl.play().catch(() => {});
      }
      return;
    }

    if (this.isYouTubeTrack(track)) {
      this.initYouTubePlayer();
      if (this.ytReady && this.ytPlayer) {
        try {
          this.ytPlayer.setVolume(Math.round(this.volume * 100));
          if (autoPlay) {
            this.ytPlayer.loadVideoById(track.id, safeStartSec);
            this.scheduleYtWatchdog(track.id);
          } else {
            this.ytPlayer.cueVideoById(track.id, safeStartSec);
          }
          this.ytPlayer.setPlaybackRate(settings.playbackSpeed);
        } catch {
          // Fallback to timer if iframe blocked
        }
      } else {
        this.pendingYtCommand = { videoId: track.id, autoPlay, startSeconds: safeStartSec };
      }
    }
  }

  public play(settings: CadenceSettings): void {
    if (!this.currentTrack) return;
    this.applySettings(settings);
    this.isPlaying = true;
    this.lastTickTime = performance.now();

    if (this.currentTrack.localFileUrl && this.audioEl) {
      this.ensureWebAudioGraph();
      void this.audioEl.play().catch(() => {});
      return;
    }

    if (this.isYouTubeTrack(this.currentTrack)) {
      this.initYouTubePlayer();
      if (this.ytReady && this.ytPlayer) {
        try {
          this.ytPlayer.playVideo();
          this.scheduleYtWatchdog(this.currentTrack.id);
        } catch {
          // Fallback timer continues
        }
      } else {
        this.pendingYtCommand = {
          videoId: this.currentTrack.id,
          autoPlay: true,
          startSeconds: Math.max(0, Math.floor(this.virtualPositionMs / 1000)),
        };
      }
    }
  }

  public pause(): void {
    this.isPlaying = false;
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
    this.virtualPositionMs = clamped;
    this.lastTickTime = performance.now();

    if (this.currentTrack.localFileUrl && this.audioEl) {
      this.audioEl.currentTime = clamped / 1000;
      return;
    }
    if (this.isYouTubeTrack(this.currentTrack) && this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.seekTo(clamped / 1000, true);
      } catch {
        // Ignore
      }
    }
  }

  public getPositionMs(): number {
    if (!this.currentTrack) return 0;
    if (this.currentTrack.localFileUrl && this.audioEl && Number.isFinite(this.audioEl.currentTime)) {
      return Math.floor(this.audioEl.currentTime * 1000);
    }
    if (this.isYouTubeTrack(this.currentTrack) && this.ytReady && this.ytPlayer) {
      try {
        const ytTime = this.ytPlayer.getCurrentTime();
        const ytState = this.ytPlayer.getPlayerState();
        if (Number.isFinite(ytTime) && (ytState === 1 || ytState === 2 || ytTime > 0)) {
          this.virtualPositionMs = Math.floor(ytTime * 1000);
          return this.virtualPositionMs;
        }
      } catch {
        // Fallback below
      }
    }
    if (this.isPlaying) {
      const now = performance.now();
      const delta = (now - this.lastTickTime) * this.playbackSpeed;
      this.lastTickTime = now;
      this.virtualPositionMs = Math.min(
        this.getDurationMs(),
        this.virtualPositionMs + delta,
      );
    }
    return Math.floor(this.virtualPositionMs);
  }

  public getDurationMs(): number {
    if (!this.currentTrack) return 0;
    if (
      this.currentTrack.localFileUrl &&
      this.audioEl &&
      Number.isFinite(this.audioEl.duration) &&
      this.audioEl.duration > 0
    ) {
      return Math.floor(this.audioEl.duration * 1000);
    }
    if (this.isYouTubeTrack(this.currentTrack) && this.ytReady && this.ytPlayer) {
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
      this.currentTrack?.localFileUrl &&
      this.analyser &&
      this.isPlaying &&
      this.ctx?.state === 'running'
    ) {
      this.analyser.getByteFrequencyData(this.freqBins);
      let sum = 0;
      for (let i = 0; i < 32; i++) sum += this.freqBins[i];
      if (sum > 24) {
        realSignal = true;
        for (let i = 0; i < 32; i++) {
          const binIdx = Math.min(this.freqBins.length - 1, Math.floor(i * 2.2));
          const raw = this.freqBins[binIdx] / 255;
          this.smoothedBands[i] = this.smoothedBands[i] * 0.68 + raw * 0.32;
        }
      }
    }

    if (!realSignal) {
      const bpm = 116;
      const beatPhase = (nowSec * (bpm / 60)) % 1;
      const kickEnv = this.isPlaying ? Math.exp(-beatPhase * 5.2) : 0.04;
      for (let i = 0; i < 32; i++) {
        const wave = this.isPlaying
          ? 0.16 +
            kickEnv * (i < 8 ? 0.56 : 0.24) +
            Math.max(0, Math.sin(nowSec * (2.6 + i * 0.27) + i * 0.65)) * 0.32
          : 0.05 + Math.sin(nowSec * 1.1 + i * 0.4) * 0.025;
        this.smoothedBands[i] = this.smoothedBands[i] * 0.72 + Math.min(1, wave) * 0.28;
      }
    }

    const beat = Math.min(
      1,
      (this.smoothedBands[0] + this.smoothedBands[1] + this.smoothedBands[2] + this.smoothedBands[3]) / 3.4,
    );
    return { bands: this.smoothedBands, beat };
  }

  public destroy(): void {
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

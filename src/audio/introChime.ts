/**
 * Synthesizes Cadence's signature D-major pentatonic harmonic intro chime
 * ported directly from cadence-apple/Shared/UI/CadenceIntroOverlay.swift.
 */
export function playCadenceIntroChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 146.83, delay: 0.02, peak: 0.12, dur: 1.4 }, // D3
      { freq: 220.0, delay: 0.22, peak: 0.08, dur: 1.3 }, // A3
      { freq: 329.63, delay: 0.42, peak: 0.07, dur: 1.25 }, // E4
      { freq: 369.99, delay: 0.78, peak: 0.09, dur: 1.2 }, // F#4
      { freq: 587.33, delay: 1.02, peak: 0.06, dur: 1.05 }, // D5
    ];

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.55, now);
    master.connect(ctx.destination);

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.delay);
      gain.gain.setValueAtTime(0.0001, now + n.delay);
      gain.gain.exponentialRampToValueAtTime(n.peak, now + n.delay + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now + n.delay);
      osc.stop(now + n.delay + n.dur + 0.05);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2400);
  } catch {
    // Ignore autoplay restriction silently
  }
}

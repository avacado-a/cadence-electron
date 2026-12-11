import { useEffect, useState } from 'react';
import { playCadenceIntroChime } from '../audio/introChime';

interface CadenceIntroOverlayProps {
  onFinish: () => void;
}

const BARS = [
  { height: 26, top: '#9E8CFF', bottom: '#6642FF', delay: 0 },
  { height: 48, top: '#BAB0FF', bottom: '#734FFF', delay: 75 },
  { height: 36, top: '#E3DEFF', bottom: '#8A70FF', delay: 145 },
  { height: 58, top: '#87EDFF', bottom: '#7A6BFF', delay: 215 },
  { height: 22, top: '#ED87FF', bottom: '#8F52FF', delay: 285 },
];

export function CadenceIntroOverlay({ onFinish }: CadenceIntroOverlayProps) {
  const [phase, setPhase] = useState<'enter' | 'reveal' | 'exit'>('enter');

  useEffect(() => {
    playCadenceIntroChime();
    const t1 = window.setTimeout(() => setPhase('reveal'), 220);
    const t2 = window.setTimeout(() => setPhase('exit'), 1550);
    const t3 = window.setTimeout(() => onFinish(), 1950);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        onFinish();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onFinish]);

  return (
    <div
      role="dialog"
      aria-label="Cadence Startup Intro"
      onClick={onFinish}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black cursor-pointer transition-opacity duration-400 ${
        phase === 'exit' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        className="pointer-events-none absolute w-[420px] h-[420px] rounded-full blur-3xl transition-opacity duration-700"
        style={{
          background:
            'radial-gradient(circle, rgba(140,122,255,0.28) 0%, rgba(135,237,255,0.12) 45%, rgba(0,0,0,0) 72%)',
          opacity: phase === 'enter' ? 0.2 : 0.9,
        }}
      />

      <div className="relative flex items-center gap-2.5 h-20">
        {BARS.map((bar, idx) => (
          <div
            key={idx}
            className="w-2.5 rounded-full transition-all duration-500 ease-out"
            style={{
              height: phase === 'enter' ? 8 : bar.height,
              opacity: phase === 'enter' ? 0 : 1,
              transitionDelay: `${bar.delay}ms`,
              background: `linear-gradient(180deg, ${bar.top} 0%, ${bar.bottom} 100%)`,
              boxShadow: `0 0 18px ${bar.top}44`,
            }}
          />
        ))}
      </div>

      <div
        className={`mt-6 flex flex-col items-center transition-all duration-500 ${
          phase === 'enter' ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
        }`}
      >
        <span className="font-display text-2xl font-bold tracking-[0.22em] text-white">
          CADENCE
        </span>
        <span className="mt-1.5 text-xs text-white/45">
          Windows Desktop Edition · Click anywhere to skip
        </span>
      </div>
    </div>
  );
}

import { useState } from 'react';

interface CadenceLogoProps {
  size?: number;
  className?: string;
}

/**
 * Signature 5-bar Cadence waveform mark from CadenceIntroOverlay.swift.
 */
export function CadenceLogo({ size = 24, className = '' }: CadenceLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="cad-b1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9E8CFF" />
          <stop offset="100%" stopColor="#6642FF" />
        </linearGradient>
        <linearGradient id="cad-b2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#BAB0FF" />
          <stop offset="100%" stopColor="#734FFF" />
        </linearGradient>
        <linearGradient id="cad-b3" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E3DEFF" />
          <stop offset="100%" stopColor="#8A70FF" />
        </linearGradient>
        <linearGradient id="cad-b4" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#87EDFF" />
          <stop offset="100%" stopColor="#7A6BFF" />
        </linearGradient>
        <linearGradient id="cad-b5" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ED87FF" />
          <stop offset="100%" stopColor="#8F52FF" />
        </linearGradient>
      </defs>
      <rect x="3" y="13" width="4" height="10" rx="2" fill="url(#cad-b1)" />
      <rect x="9.5" y="8" width="4" height="20" rx="2" fill="url(#cad-b2)" />
      <rect x="16" y="11" width="4" height="14" rx="2" fill="url(#cad-b3)" />
      <rect x="22.5" y="5" width="4" height="26" rx="2" fill="url(#cad-b4)" />
      <rect x="29" y="14" width="4" height="8" rx="2" fill="url(#cad-b5)" />
    </svg>
  );
}

interface ArtworkProps {
  src?: string;
  alt: string;
  accentColor?: string;
  className?: string;
  roundedClass?: string;
}

export function Artwork({
  src,
  alt,
  accentColor = '#8C7AFF',
  className = 'w-12 h-12',
  roundedClass = 'rounded-lg',
}: ArtworkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);

  if (!src || failed) {
    return (
      <div
        className={`${className} ${roundedClass} shrink-0 flex items-center justify-center overflow-hidden border border-white/10`}
        style={{
          background: `radial-gradient(circle at 30% 25%, ${accentColor}55, #181822 72%)`,
        }}
        aria-label={alt}
      >
        <CadenceLogo size={24} className="opacity-85" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={`${className} ${roundedClass} shrink-0 object-cover bg-[#181822]`}
    />
  );
}

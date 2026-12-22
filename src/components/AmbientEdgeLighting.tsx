interface AmbientEdgeLightingProps {
  enabled: boolean;
  isPlaying: boolean;
  intensity: number; // 0.2..1.0
  primaryColor: string;
  secondaryColor: string;
}

/**
 * Upstream Cadence v4 Ambient Screen Edge-Lighting:
 * Renders a subtle, non-interactive album-tinted breathing perimeter halo around
 * the entire Cadence desktop window edge.
 */
export function AmbientEdgeLighting({
  enabled,
  isPlaying,
  intensity,
  primaryColor,
  secondaryColor,
}: AmbientEdgeLightingProps) {
  if (!enabled) return null;

  const alpha = Math.max(0.18, Math.min(0.95, intensity)) * (isPlaying ? 0.55 : 0.28);
  const spread = Math.round(28 + intensity * 38);

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-edge-lighting"
      className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-500"
      style={{
        opacity: alpha,
        boxShadow: `inset 0 0 ${spread}px 4px ${primaryColor}, inset 0 0 ${Math.round(spread * 1.45)}px 2px ${secondaryColor}`,
      }}
    />
  );
}

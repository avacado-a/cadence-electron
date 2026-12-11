import { Play } from 'lucide-react';
import { Artwork } from '../CadenceLogo';
import type { ListeningSession, Track } from '../../models/cadence';
import { computeListeningStats, formatDurationLong } from '../../utils/cadenceLogic';

interface StatsViewProps {
  sessions: ListeningSession[];
  tracks: Track[];
  onPlayTrack: (track: Track) => void;
}

export function StatsView({ sessions, tracks, onPlayTrack }: StatsViewProps) {
  const stats = computeListeningStats(sessions, tracks);
  const maxArtistMs = Math.max(1, stats.topArtists[0]?.totalMs ?? 1);
  const maxHourMinutes = Math.max(1, ...stats.hourlyDistribution);
  const trackById = new Map(tracks.map((t) => [t.id, t]));

  const formatHour = (h: number) => {
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hr = h % 12 === 0 ? 12 : h % 12;
    return `${hr}:00 ${suffix}`;
  };

  return (
    <div className="p-6 space-y-8">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-white">
          Listening Stats
        </h1>
        <p className="mt-1 text-sm text-white/55">
          Local desktop playback history, top artists, hourly cadence, and audio bandwidth usage.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <div className="text-xs text-white/50">Total Listening Time</div>
          <div className="mt-2 font-display font-bold text-2xl text-white font-mono tabular-nums">
            {formatDurationLong(stats.totalMs)}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <div className="text-xs text-white/50">Tracks Played</div>
          <div className="mt-2 font-display font-bold text-2xl text-white font-mono tabular-nums">
            {stats.totalTracksPlayed}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <div className="text-xs text-white/50">Peak Listening Hour</div>
          <div className="mt-2 font-display font-bold text-2xl text-[#87EDFF] font-mono tabular-nums">
            {formatHour(stats.peakHour)}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          <div className="text-xs text-white/50">Estimated Stream Data</div>
          <div className="mt-2 font-display font-bold text-2xl text-white font-mono tabular-nums">
            {stats.estimatedDataMb} MB
          </div>
        </div>
      </div>

      {/* 24-Hour Listening Activity Bar Chart */}
      <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-white">
            Activity by Hour of Day
          </h2>
          <span className="text-xs text-white/45 font-mono tabular-nums">24-hour distribution</span>
        </div>

        <div className="h-36 flex items-end gap-1.5 pt-2">
          {stats.hourlyDistribution.map((mins, hour) => {
            const pct = mins > 0 ? Math.max(10, Math.round((mins / maxHourMinutes) * 100)) : 4;
            const isPeak = hour === stats.peakHour && mins > 0;
            return (
              <div
                key={hour}
                title={`${formatHour(hour)}: ${mins} min`}
                className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
              >
                <div
                  className="w-full rounded-t transition-all duration-300"
                  style={{
                    height: `${pct}%`,
                    background: isPeak
                      ? 'linear-gradient(180deg, #87EDFF 0%, #8C7AFF 100%)'
                      : mins > 0
                        ? 'rgba(140, 122, 255, 0.55)'
                        : 'rgba(255, 255, 255, 0.08)',
                  }}
                />
                {hour % 4 === 0 ? (
                  <span className="font-mono tabular-nums text-[10px] text-white/40">{hour}h</span>
                ) : (
                  <span className="text-[10px] text-transparent select-none">.</span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Top Artists + Top Tracks Two-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4">
          <h2 className="font-display text-base font-bold text-white">Top Artists</h2>
          <div className="space-y-3.5">
            {stats.topArtists.map((artist, idx) => {
              const pct = Math.max(12, Math.round((artist.totalMs / maxArtistMs) * 100));
              return (
                <div key={artist.artistId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {idx + 1}. {artist.name}
                    </span>
                    <span className="font-mono tabular-nums text-white/55">
                      {artist.playCount} plays · {formatDurationLong(artist.totalMs)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        background:
                          idx === 0
                            ? 'linear-gradient(90deg, #8C7AFF, #87EDFF)'
                            : 'rgba(140, 122, 255, 0.65)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="p-5 rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-4">
          <h2 className="font-display text-base font-bold text-white">Most Played Tracks</h2>
          <div className="divide-y divide-white/[0.05]">
            {stats.topTracks.map((item, idx) => {
              const track = trackById.get(item.trackId);
              return (
                <div
                  key={item.trackId}
                  className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="font-mono tabular-nums text-xs text-white/40 w-5 text-right">
                    {idx + 1}
                  </span>
                  <Artwork
                    src={item.artworkUrl}
                    alt={item.title}
                    className="w-9 h-9"
                    roundedClass="rounded-md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{item.title}</div>
                    <div className="text-xs text-white/55 truncate">{item.artist}</div>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-white/55">
                    {item.playCount} plays
                  </span>
                  {track && (
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      aria-label={`Play ${track.title}`}
                      className="w-7 h-7 rounded-md bg-white/8 hover:bg-white/16 flex items-center justify-center text-white"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

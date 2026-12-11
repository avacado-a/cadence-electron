import { useEffect, useState } from 'react';
import { ArrowLeft, Heart, Loader2, Play, Plus, Shuffle } from 'lucide-react';
import { Artwork } from '../CadenceLogo';
import { apiBrowseDetail, type LiveDetailResponse } from '../../api/cadenceApi';
import type { DetailRoute, Playlist, Track } from '../../models/cadence';
import { formatDurationLong, formatMs } from '../../utils/cadenceLogic';

interface DetailViewProps {
  route: DetailRoute;
  knownTracks: Track[];
  userPlaylists: Playlist[];
  likedTrackIds: Set<string>;
  currentTrackId: string | null;
  onBack: () => void;
  onPlayTrack: (track: Track, contextQueue?: Track[]) => void;
  onPlayAll: (list: Track[], shuffled: boolean) => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (trackId: string) => void;
  onOpenDetail: (route: DetailRoute) => void;
}

export function DetailView({
  route,
  knownTracks,
  userPlaylists,
  likedTrackIds,
  currentTrackId,
  onBack,
  onPlayTrack,
  onPlayAll,
  onAddToQueue,
  onToggleLike,
  onOpenDetail,
}: DetailViewProps) {
  const localPlaylist =
    route.type === 'playlist'
      ? userPlaylists.find((p) => p.id === route.id) ?? null
      : null;

  const [liveDetail, setLiveDetail] = useState<LiveDetailResponse | null>(null);
  const [loading, setLoading] = useState(!localPlaylist);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (localPlaylist) {
      setLiveDetail(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setLiveDetail(null);

    apiBrowseDetail(route.id)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setError('Could not load details from YouTube Music.');
        } else {
          setLiveDetail(res);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not reach YouTube Music.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [route.id, route.type, localPlaylist]);

  const trackMap = new Map(knownTracks.map((t) => [t.id, t]));

  const title = localPlaylist?.title ?? liveDetail?.title ?? 'Loading...';
  const subtitle = localPlaylist?.subtitle ?? liveDetail?.subtitle ?? '';
  const artworkUrl = localPlaylist?.artworkUrl ?? liveDetail?.artworkUrl ?? '';
  const accentColor = localPlaylist?.accentColor ?? '#8C7AFF';
  const isCircular = route.type === 'artist' || liveDetail?.type === 'artist';

  const listTracks: Track[] = localPlaylist
    ? localPlaylist.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t))
    : liveDetail?.tracks ?? [];

  const totalMs = listTracks.reduce((sum, t) => sum + (t.durationMs || 0), 0);
  const kindLabel =
    route.type === 'album' ? 'Album' : route.type === 'artist' ? 'Artist' : 'Playlist';
  const metaLine = [
    kindLabel,
    subtitle && route.type !== 'artist' ? subtitle : '',
    listTracks.length > 0 ? `${listTracks.length} songs` : '',
    totalMs > 0 ? formatDurationLong(totalMs) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="min-h-full" data-testid="detail-view">
      {/* Header Banner */}
      <div
        className="p-6 pb-7 border-b border-white/[0.06]"
        style={{
          background: `linear-gradient(180deg, ${accentColor}30 0%, rgba(18,18,22,0) 100%)`,
        }}
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-white/70 hover:text-white mb-5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>

        {loading ? (
          <div className="flex items-center gap-3 py-8 text-sm text-white/65">
            <Loader2 className="w-5 h-5 animate-spin text-[#8C7AFF]" />
            <span>Loading {kindLabel.toLowerCase()} from YouTube Music...</span>
          </div>
        ) : error ? (
          <div className="py-6 text-sm text-rose-300">{error}</div>
        ) : (
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
            <Artwork
              src={artworkUrl}
              alt={title}
              accentColor={accentColor}
              className="w-40 h-40 shadow-2xl"
              roundedClass={isCircular ? 'rounded-full' : 'rounded-2xl'}
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-xs text-white/65">{metaLine}</div>
              <h1 className="font-display text-3xl md:text-4xl font-extrabold text-white tracking-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-sm text-white/65 max-w-2xl leading-relaxed line-clamp-3">
                  {subtitle}
                </p>
              )}

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={listTracks.length === 0}
                  onClick={() => onPlayAll(listTracks, false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white text-black text-xs font-bold hover:bg-white/90 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  disabled={listTracks.length === 0}
                  onClick={() => onPlayAll(listTracks, true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/16 text-white text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>Shuffle</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Track Table & Related Sections */}
      {!loading && !error && (
        <div className="p-6 space-y-8">
          {listTracks.length === 0 ? (
            <div className="py-12 text-center rounded-xl bg-white/[0.025] border border-white/[0.06]">
              <p className="text-sm font-semibold text-white">No tracks listed in this collection</p>
              <p className="mt-1 text-xs text-white/50">
                Try another album, playlist, or artist from Home or Search.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] overflow-hidden">
              <div className="grid grid-cols-[36px_1fr_64px_76px] items-center gap-3 px-4 py-2.5 text-[11px] font-medium text-white/45 border-b border-white/[0.06]">
                <span className="text-right">#</span>
                <span>Title</span>
                <span className="text-right">Time</span>
                <span className="text-right">Actions</span>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {listTracks.map((track, idx) => {
                  const isCurrent = track.id === currentTrackId;
                  const isLiked = likedTrackIds.has(track.id);
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      className={`grid grid-cols-[36px_1fr_64px_76px] items-center gap-3 px-4 py-2.5 transition-colors ${
                        isCurrent ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="font-mono tabular-nums text-xs text-white/45 text-right">
                        {idx + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, listTracks)}
                        aria-label={`Play ${track.title}`}
                        className="flex items-center gap-3 min-w-0 text-left"
                      >
                        <Artwork
                          src={track.artworkUrl || artworkUrl}
                          alt={track.title}
                          accentColor={track.accentColor}
                          className="w-9 h-9"
                          roundedClass="rounded-md"
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold truncate ${
                              isCurrent ? 'text-[#8C7AFF]' : 'text-white'
                            }`}
                          >
                            {track.title}
                          </div>
                          <div className="text-xs text-white/55 truncate">{track.artist}</div>
                        </div>
                      </button>

                      <span className="font-mono tabular-nums text-xs text-white/55 text-right">
                        {track.durationMs > 0 ? formatMs(track.durationMs) : '—'}
                      </span>

                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleLike(track.id)}
                          aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
                          className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
                            isLiked ? 'text-[#8C7AFF]' : 'text-white/45 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-[#8C7AFF]' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(track)}
                          aria-label={`Add ${track.title} to Queue`}
                          className="w-7 h-7 rounded-md flex items-center justify-center text-white/45 hover:text-white hover:bg-white/10"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Artist Discography / Related Shelves */}
          {liveDetail?.sections &&
            liveDetail.sections.map((sec, sIdx) => (
              <section key={`${sec.title}-${sIdx}`} className="space-y-3">
                <h2 className="font-display text-lg font-bold text-white">{sec.title}</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {sec.items.slice(0, 10).map((item) => (
                    <button
                      key={`${sIdx}-${item.id}`}
                      type="button"
                      onClick={() => {
                        if (item.kind === 'song' && item.track) {
                          onPlayTrack(item.track);
                        } else if (item.kind === 'album') {
                          onOpenDetail({ type: 'album', id: item.id });
                        } else if (item.kind === 'artist') {
                          onOpenDetail({ type: 'artist', id: item.id });
                        } else {
                          onOpenDetail({ type: 'playlist', id: item.id });
                        }
                      }}
                      className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-left transition-colors"
                    >
                      <Artwork
                        src={item.artworkUrl}
                        alt={item.title}
                        className="w-full aspect-square"
                        roundedClass={item.kind === 'artist' ? 'rounded-full' : 'rounded-lg'}
                      />
                      <div className="mt-2.5 text-sm font-semibold text-white truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-white/55 truncate">{item.subtitle}</div>
                    </button>
                  ))}
                </div>
              </section>
            ))}
        </div>
      )}
    </div>
  );
}

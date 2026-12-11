import { Heart, Loader2, Play, Plus, RefreshCw } from 'lucide-react';
import { Artwork } from '../CadenceLogo';
import type { LiveBrowseItem, LiveBrowseSection } from '../../api/cadenceApi';
import type { DetailRoute, Track } from '../../models/cadence';
import { formatMs } from '../../utils/cadenceLogic';

interface ExploreViewProps {
  sections: LiveBrowseSection[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  likedTrackIds: Set<string>;
  currentTrackId: string | null;
  onPlayTrack: (track: Track, contextQueue?: Track[]) => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (trackId: string) => void;
  onOpenDetail: (route: DetailRoute) => void;
  onQuickSearch: (term: string) => void;
}

const GENRE_SHORTCUTS: { label: string; subtitle: string; gradient: string }[] = [
  { label: 'Pop Hits', subtitle: 'Chart-topping global singles', gradient: 'from-[#3B3080] to-[#171726]' },
  { label: 'Hip-Hop', subtitle: 'New rap releases & classics', gradient: 'from-[#6B2532] to-[#18141A]' },
  { label: 'Electronic', subtitle: 'House, synthwave & club mixes', gradient: 'from-[#1D5463] to-[#131820]' },
  { label: 'Lo-Fi Focus', subtitle: 'Deep work & study instrumentals', gradient: 'from-[#2A3E63] to-[#151520]' },
  { label: 'Indie & Alt', subtitle: 'Fresh alternative records', gradient: 'from-[#5A4435] to-[#18161B]' },
  { label: 'R&B & Soul', subtitle: 'Late-night grooves & vocals', gradient: 'from-[#384664] to-[#141720]' },
];

export function ExploreView({
  sections,
  isLoading,
  error,
  onRetry,
  likedTrackIds,
  currentTrackId,
  onPlayTrack,
  onAddToQueue,
  onToggleLike,
  onOpenDetail,
  onQuickSearch,
}: ExploreViewProps) {
  const handleItemClick = (item: LiveBrowseItem, sectionSongs: Track[]) => {
    if (item.kind === 'song' && item.track) {
      onPlayTrack(item.track, sectionSongs.length > 0 ? sectionSongs : undefined);
      return;
    }
    if (item.kind === 'album') {
      onOpenDetail({ type: 'album', id: item.id });
    } else if (item.kind === 'artist') {
      onOpenDetail({ type: 'artist', id: item.id });
    } else {
      onOpenDetail({ type: 'playlist', id: item.id });
    }
  };

  return (
    <div className="p-5 md:p-6 space-y-8" data-testid="explore-view">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
          Explore
        </h1>
        <p className="mt-1 text-sm text-white/55">
          Live YouTube Music new releases, trending songs, charts, and genres.
        </p>
      </div>

      {/* Genre & Mood Shortcuts */}
      <section aria-labelledby="explore-genres-heading" className="space-y-3">
        <h2 id="explore-genres-heading" className="font-display text-lg font-bold text-white">
          Browse Moods &amp; Genres
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {GENRE_SHORTCUTS.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onQuickSearch(card.label)}
              className={`p-4 rounded-xl bg-gradient-to-br ${card.gradient} border border-white/[0.08] text-left hover:border-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]`}
            >
              <div className="font-display text-base font-bold text-white">{card.label}</div>
              <div className="mt-1 text-xs text-white/65">{card.subtitle}</div>
            </button>
          ))}
        </div>
      </section>

      {isLoading && sections.length === 0 ? (
        <div className="space-y-6" aria-busy="true">
          <div className="flex items-center gap-2 text-xs text-white/60">
            <Loader2 className="w-4 h-4 animate-spin text-[#8C7AFF]" />
            <span>Loading YouTube Music Explore charts &amp; new releases...</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-square rounded-xl bg-white/[0.04] border border-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : error && sections.length === 0 ? (
        <div className="py-12 px-6 text-center rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-3">
          <p className="text-sm font-semibold text-white">Could not load Explore feed</p>
          <p className="text-xs text-white/55">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        sections.map((section, sectionIdx) => {
          const songTracks = section.items
            .filter((i): i is LiveBrowseItem & { track: Track } => i.kind === 'song' && Boolean(i.track))
            .map((i) => i.track);
          const isSongChart = songTracks.length >= Math.ceil(section.items.length * 0.6);

          return (
            <section key={`${section.title}-${sectionIdx}`} className="space-y-3">
              <h2 className="font-display text-lg font-bold text-white">{section.title}</h2>

              {isSongChart ? (
                <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.05]">
                  {section.items.slice(0, 10).map((item, idx) => {
                    const track = item.track;
                    if (!track) return null;
                    const isCurrent = track.id === currentTrackId;
                    const isLiked = likedTrackIds.has(track.id);
                    return (
                      <div
                        key={`${sectionIdx}-${track.id}`}
                        className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${
                          isCurrent ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'
                        }`}
                      >
                        <span className="font-mono tabular-nums text-xs text-white/45 w-6 text-right shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(track, songTracks)}
                          aria-label={`Play ${track.title}`}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <Artwork
                            src={track.artworkUrl}
                            alt={track.title}
                            accentColor={track.accentColor}
                            className="w-10 h-10"
                            roundedClass="rounded-md"
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm font-semibold truncate ${
                                isCurrent ? 'text-[#8C7AFF]' : 'text-white'
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="text-xs text-white/55 truncate">
                              {track.artist}
                              {track.album ? ` · ${track.album}` : ''}
                            </div>
                          </div>
                        </button>
                        {track.durationMs > 0 && (
                          <span className="font-mono tabular-nums text-xs text-white/50 shrink-0">
                            {formatMs(track.durationMs)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleLike(track.id)}
                          aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                            isLiked ? 'text-[#8C7AFF]' : 'text-white/45 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#8C7AFF]' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(track)}
                          aria-label={`Add ${track.title} to Queue`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/45 hover:text-white hover:bg-white/10 shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {section.items.slice(0, 10).map((item) => (
                    <button
                      key={`${sectionIdx}-${item.id}`}
                      type="button"
                      onClick={() => handleItemClick(item, songTracks)}
                      className="group p-2.5 rounded-xl bg-white/[0.025] hover:bg-white/[0.075] border border-white/[0.05] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-lg">
                        <Artwork
                          src={item.artworkUrl}
                          alt={item.title}
                          accentColor={item.track?.accentColor}
                          className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                          roundedClass={item.kind === 'artist' ? 'rounded-full' : 'rounded-lg'}
                        />
                        {item.kind === 'song' && (
                          <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/75 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 text-sm font-semibold text-white truncate">
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-xs text-white/55 truncate">
                        {item.subtitle || 'YouTube Music'}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

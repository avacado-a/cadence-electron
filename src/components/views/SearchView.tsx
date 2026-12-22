import { Loader2, Play, Plus, Search as SearchIcon } from 'lucide-react';
import { Artwork } from '../CadenceLogo';
import type { LiveSearchResponse } from '../../api/cadenceApi';
import type { DetailRoute, SearchFilter, Track } from '../../models/cadence';
import { formatMs } from '../../utils/cadenceLogic';

interface SearchViewProps {
  query: string;
  filter: SearchFilter;
  onFilterChange: (f: SearchFilter) => void;
  onQueryChange: (q: string) => void;
  results: LiveSearchResponse;
  isLoading: boolean;
  recentSearches: string[];
  onPlayTrack: (track: Track, contextQueue?: Track[]) => void;
  onAddToQueue: (track: Track) => void;
  onOpenDetail: (route: DetailRoute) => void;
}

const FILTERS: { id: SearchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'songs', label: 'Songs' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'playlists', label: 'Playlists' },
];

const SUGGESTED_SEARCHES = [
  'The Weeknd',
  'Daft Punk',
  'Billie Eilish',
  'Kendrick Lamar',
  'Sabrina Carpenter',
  'Lofi Beats',
];

export function SearchView({
  query,
  filter,
  onFilterChange,
  onQueryChange,
  results,
  isLoading,
  recentSearches,
  onPlayTrack,
  onAddToQueue,
  onOpenDetail,
}: SearchViewProps) {
  const showSongs = filter === 'all' || filter === 'songs';
  const showAlbums = filter === 'all' || filter === 'albums';
  const showArtists = filter === 'all' || filter === 'artists';
  const showPlaylists = filter === 'all' || filter === 'playlists';

  const visibleTracks = showSongs ? results.tracks : [];
  const visibleAlbums = showAlbums ? results.albums : [];
  const visibleArtists = showArtists ? results.artists : [];
  const visiblePlaylists = showPlaylists ? results.playlists : [];

  const totalCount =
    visibleTracks.length +
    visibleAlbums.length +
    visibleArtists.length +
    visiblePlaylists.length;

  return (
    <div className="p-5 md:p-6 space-y-6" data-testid="search-view">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Search YouTube Music</h1>
            <p className="mt-1 text-sm text-white/55">
              {query.trim()
                ? isLoading
                  ? `Searching live catalog for "${query.trim()}"...`
                  : `${totalCount} live ${totalCount === 1 ? 'result' : 'results'} for "${query.trim()}"`
                : 'Search any real song, album, artist, or playlist on YouTube Music.'}
            </p>
          </div>
        </div>

        {/* Inline Search Box inside Search View (so typing here works directly too) */}
        <div className="relative max-w-xl">
          <SearchIcon
            className="w-4 h-4 text-white/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Type any artist, song, or album (e.g. Blinding Lights, Daft Punk)..."
            aria-label="Search YouTube Music catalog"
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-white/40 focus:border-[#8C7AFF] focus:outline-none transition-colors"
          />
        </div>

        {/* Filter Segmented Bar */}
        <div
          role="tablist"
          aria-label="Search result filters"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(f.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'bg-white/[0.06] text-white/75 hover:text-white hover:bg-white/12'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {!query.trim() ? (
        <div className="space-y-4 pt-2">
          <h2 className="text-sm font-semibold text-white/70">Trending &amp; Recent Searches</h2>
          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...recentSearches, ...SUGGESTED_SEARCHES]))
              .slice(0, 10)
              .map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onQueryChange(term)}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.05] hover:bg-white/12 text-xs font-medium text-white/85 transition-colors"
                >
                  <SearchIcon className="w-3.5 h-3.5 text-white/50" />
                  <span>{term}</span>
                </button>
              ))}
          </div>
        </div>
      ) : isLoading && totalCount === 0 ? (
        <div className="py-16 flex items-center justify-center gap-2.5 text-sm text-white/65">
          <Loader2 className="w-5 h-5 animate-spin text-[#8C7AFF]" />
          <span>Fetching live YouTube Music results for &ldquo;{query.trim()}&rdquo;...</span>
        </div>
      ) : totalCount === 0 ? (
        <div className="py-16 text-center rounded-xl bg-white/[0.025] border border-white/[0.06]">
          <p className="text-sm font-semibold text-white">No matches for &ldquo;{query.trim()}&rdquo;</p>
          <p className="mt-1 text-xs text-white/50">
            Try switching to the All filter or checking your spelling.
          </p>
        </div>
      ) : (
        <div className="space-y-8" data-testid="search-results">
          {filter === 'all' && results.sections[0]?.title === 'Top Result' && results.sections[0].items[0] && (() => {
            const top = results.sections[0].items[0];
            return (
              <section className="space-y-2.5" data-testid="search-top-result">
                <h2 className="font-display text-base font-bold text-white">Top Result</h2>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-4 p-4 rounded-2xl bg-gradient-to-br from-white/[0.08] via-white/[0.04] to-transparent border border-white/[0.09]">
                  <Artwork
                    src={top.artworkUrl}
                    alt={top.title}
                    accentColor={top.track?.accentColor || '#8C7AFF'}
                    className="w-20 h-20 shadow-xl shrink-0"
                    roundedClass={top.kind === 'artist' ? 'rounded-full' : 'rounded-xl'}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#87EDFF]">
                      {top.kind === 'song' ? 'Song' : top.kind === 'artist' ? 'Artist' : top.kind === 'album' ? 'Album' : 'Playlist'}
                    </div>
                    <div className="font-display text-xl font-bold text-white truncate">
                      {top.title}
                    </div>
                    <div className="text-sm text-white/65 truncate">{top.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {top.kind === 'song' && top.track ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(top.track!, visibleTracks)}
                          className="px-4 py-2 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(top.track!)}
                          aria-label={`Add ${top.title} to Queue`}
                          className="p-2 rounded-lg bg-white/10 hover:bg-white/16 text-white transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDetail({
                            type: top.kind === 'artist' ? 'artist' : top.kind === 'album' ? 'album' : 'playlist',
                            id: top.id,
                          })
                        }
                        className="px-4 py-2 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-colors"
                      >
                        Open
                      </button>
                    )}
                  </div>
                </div>
              </section>
            );
          })()}

          {visibleTracks.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-display text-base font-bold text-white">Songs</h2>
              <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] divide-y divide-white/[0.05]">
                {visibleTracks.map((track) => (
                  <div
                    key={track.id}
                    className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, visibleTracks)}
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
                        <div className="text-sm font-semibold text-white truncate">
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
                      onClick={() => onPlayTrack(track, visibleTracks)}
                      aria-label={`Play ${track.title} now`}
                      className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-white shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToQueue(track)}
                      aria-label={`Add ${track.title} to Queue`}
                      className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/65 hover:text-white shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {visibleAlbums.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-display text-base font-bold text-white">Albums</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {visibleAlbums.map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => onOpenDetail({ type: 'album', id: album.id })}
                    className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-left transition-colors"
                  >
                    <Artwork
                      src={album.artworkUrl}
                      alt={album.title}
                      accentColor={album.accentColor}
                      className="w-full aspect-square"
                      roundedClass="rounded-lg"
                    />
                    <div className="mt-2.5 text-sm font-semibold text-white truncate">
                      {album.title}
                    </div>
                    <div className="text-xs text-white/55 truncate">
                      {album.artist}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {visibleArtists.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-display text-base font-bold text-white">Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {visibleArtists.map((artist) => (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => onOpenDetail({ type: 'artist', id: artist.id })}
                    className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-center transition-colors"
                  >
                    <Artwork
                      src={artist.artworkUrl}
                      alt={artist.name}
                      accentColor={artist.accentColor}
                      className="w-20 h-20 mx-auto"
                      roundedClass="rounded-full"
                    />
                    <div className="mt-2.5 text-sm font-semibold text-white truncate">
                      {artist.name}
                    </div>
                    <div className="text-xs text-white/50 truncate">{artist.monthlyListeners}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {visiblePlaylists.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-display text-base font-bold text-white">Playlists</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {visiblePlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onOpenDetail({ type: 'playlist', id: pl.id })}
                    className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-left transition-colors"
                  >
                    <Artwork
                      src={pl.artworkUrl}
                      alt={pl.title}
                      accentColor={pl.accentColor}
                      className="w-14 h-14"
                      roundedClass="rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">{pl.title}</div>
                      <div className="text-xs text-white/55 truncate">{pl.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

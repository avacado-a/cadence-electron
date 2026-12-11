import { FolderOpen, Loader2, Play, Plus, RefreshCw } from 'lucide-react';
import { Artwork } from '../CadenceLogo';
import type { LiveBrowseItem, LiveBrowseSection, LiveMoodChip } from '../../api/cadenceApi';
import type { DetailRoute, Track } from '../../models/cadence';
import { formatMs } from '../../utils/cadenceLogic';

interface HomeViewProps {
  sections: LiveBrowseSection[];
  chips: LiveMoodChip[];
  activeChipParams: string | null;
  isLoading: boolean;
  error: string | null;
  onSelectChip: (params: string | null) => void;
  onRetry: () => void;
  localTracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  accountName: string | null;
  onPlayTrack: (track: Track, contextQueue?: Track[]) => void;
  onAddToQueue: (track: Track) => void;
  onOpenDetail: (route: DetailRoute) => void;
  onImportLocalClick: () => void;
}

function getGreeting(accountName: string | null): string {
  const hr = new Date().getHours();
  const base = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  return accountName ? `${base}, ${accountName.split(' ')[0]}` : base;
}

export function HomeView({
  sections,
  chips,
  activeChipParams,
  isLoading,
  error,
  onSelectChip,
  onRetry,
  localTracks,
  currentTrackId,
  isPlaying,
  accountName,
  onPlayTrack,
  onAddToQueue,
  onOpenDetail,
  onImportLocalClick,
}: HomeViewProps) {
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
    <div className="p-5 md:p-6 space-y-8">
      {/* Greeting + Mood Chips from YouTube Music */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
              {getGreeting(accountName)}
            </h1>
            <p className="mt-1 text-sm text-white/55">
              Live YouTube Music catalog · Real synced lyrics · SponsorBlock · Windows Desktop DSP
            </p>
          </div>
          <button
            type="button"
            onClick={onImportLocalClick}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#87EDFF]" />
            <span>Import Local Audio</span>
          </button>
        </div>

        {/* Live YouTube Music Mood / Filter Chips */}
        <div
          role="tablist"
          aria-label="YouTube Music Moods"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeChipParams === null}
            onClick={() => onSelectChip(null)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
              activeChipParams === null
                ? 'bg-white text-black font-semibold'
                : 'bg-white/[0.06] text-white/75 hover:text-white hover:bg-white/12'
            }`}
          >
            All
          </button>
          {chips.map((chip) => {
            const active = activeChipParams === chip.params;
            return (
              <button
                key={chip.params}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectChip(active ? null : chip.params)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'bg-white/[0.06] text-white/75 hover:text-white hover:bg-white/12'
                }`}
              >
                {chip.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading State */}
      {isLoading && sections.length === 0 ? (
        <div className="space-y-8" aria-busy="true">
          <div className="flex items-center gap-2 text-xs text-white/60">
            <Loader2 className="w-4 h-4 animate-spin text-[#8C7AFF]" />
            <span>Loading live YouTube Music catalog...</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-16 rounded-xl bg-white/[0.04] border border-white/[0.05] animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-square rounded-xl bg-white/[0.04] border border-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : error && sections.length === 0 ? (
        <div className="py-14 px-6 text-center rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-3">
          <p className="text-sm font-semibold text-white">Unable to reach YouTube Music</p>
          <p className="text-xs text-white/55 max-w-md mx-auto">{error}</p>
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
        <div className="space-y-9" data-testid="home-live-sections">
          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-[#87EDFF]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Refreshing feed...</span>
            </div>
          )}

          {sections.map((section, sectionIdx) => {
            const songTracks = section.items
              .filter((i): i is LiveBrowseItem & { track: Track } => i.kind === 'song' && Boolean(i.track))
              .map((i) => i.track);
            const isSongShelf = songTracks.length >= Math.ceil(section.items.length * 0.6);

            return (
              <section key={`${section.title}-${sectionIdx}`} className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-white">{section.title}</h2>
                  <span className="text-xs text-white/40 font-mono tabular-nums">
                    {section.items.length} items
                  </span>
                </div>

                {isSongShelf ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {section.items.slice(0, 12).map((item) => {
                      const track = item.track;
                      const isCurrent = track && track.id === currentTrackId;
                      return (
                        <div
                          key={`${sectionIdx}-${item.id}`}
                          className={`group flex items-center gap-3 p-2 rounded-xl border transition-colors ${
                            isCurrent
                              ? 'bg-white/[0.11] border-white/16'
                              : 'bg-white/[0.03] border-white/[0.05] hover:bg-white/[0.08]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleItemClick(item, songTracks)}
                            aria-label={`Play ${item.title}`}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-none"
                          >
                            <div className="relative shrink-0">
                              <Artwork
                                src={item.artworkUrl}
                                alt={item.title}
                                accentColor={track?.accentColor}
                                className="w-12 h-12"
                                roundedClass="rounded-lg"
                              />
                              <span
                                className={`absolute inset-0 rounded-lg bg-black/45 flex items-center justify-center transition-opacity ${
                                  isCurrent && isPlaying
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-sm font-semibold truncate ${
                                  isCurrent ? 'text-[#8C7AFF]' : 'text-white'
                                }`}
                              >
                                {item.title}
                              </div>
                              <div className="text-xs text-white/55 truncate">
                                {item.subtitle}
                                {track && track.durationMs > 0 ? ` · ${formatMs(track.durationMs)}` : ''}
                              </div>
                            </div>
                          </button>

                          {track && (
                            <button
                              type="button"
                              onClick={() => onAddToQueue(track)}
                              aria-label={`Add ${track.title} to Queue`}
                              title="Add to Queue"
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-white/45 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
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
                        className="group text-left p-2.5 rounded-xl bg-white/[0.025] hover:bg-white/[0.075] border border-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
                      >
                        <div className="relative aspect-square w-full overflow-hidden rounded-lg">
                          <Artwork
                            src={item.artworkUrl}
                            alt={item.title}
                            accentColor={item.track?.accentColor}
                            className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                            roundedClass={item.kind === 'artist' ? 'rounded-full' : 'rounded-lg'}
                          />
                        </div>
                        <div className="mt-2.5 text-sm font-semibold text-white truncate">
                          {item.title}
                        </div>
                        <div className="mt-0.5 text-xs text-white/55 truncate">
                          {item.subtitle || (item.kind === 'artist' ? 'Artist' : 'YouTube Music')}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Local Windows Audio Library (appears when local files are imported) */}
      {localTracks.length > 0 && (
        <section aria-labelledby="local-audio-heading" className="space-y-3">
          <h2 id="local-audio-heading" className="font-display text-lg font-bold text-white">
            Imported Local Windows Audio
          </h2>
          <div className="divide-y divide-white/[0.06] rounded-xl bg-white/[0.025] border border-white/[0.06]">
            {localTracks.map((track) => (
              <div
                key={track.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, localTracks)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <Play className="w-3.5 h-3.5 text-[#87EDFF] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{track.title}</div>
                    <div className="text-xs text-white/50 truncate">
                      {track.artist} · {track.album}
                    </div>
                  </div>
                </button>
                <span className="font-mono tabular-nums text-xs text-white/45">{track.codec}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

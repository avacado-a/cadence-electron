import { useState } from 'react';
import { FolderOpen, Heart, Loader2, LogIn, Play, Plus } from 'lucide-react';
import { Artwork } from '../CadenceLogo';
import type { AuthSessionState, LiveBrowseItem, LiveBrowseSection } from '../../api/cadenceApi';
import type { DetailRoute, Playlist, Track } from '../../models/cadence';
import { formatMs } from '../../utils/cadenceLogic';

interface LibraryViewProps {
  tracks: Track[];
  playlists: Playlist[];
  likedTrackIds: Set<string>;
  currentTrackId: string | null;
  authSession: AuthSessionState;
  ytmLibrarySections: LiveBrowseSection[];
  isLoadingYtmLibrary: boolean;
  onOpenSignIn: () => void;
  onPlayTrack: (track: Track, contextQueue?: Track[]) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onOpenDetail: (route: DetailRoute) => void;
  onOpenCreatePlaylist: () => void;
  onImportLocalClick: () => void;
}

type LibraryTab = 'ytm' | 'liked' | 'playlists' | 'local';

export function LibraryView({
  tracks,
  playlists,
  likedTrackIds,
  currentTrackId,
  authSession,
  ytmLibrarySections,
  isLoadingYtmLibrary,
  onOpenSignIn,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onOpenDetail,
  onOpenCreatePlaylist,
  onImportLocalClick,
}: LibraryViewProps) {
  const [subTab, setSubTab] = useState<LibraryTab>(authSession.isSignedIn ? 'ytm' : 'liked');

  const likedTracks = tracks.filter((t) => likedTrackIds.has(t.id));
  const localTracks = tracks.filter((t) => t.isLocal);

  const handleBrowseItem = (item: LiveBrowseItem) => {
    if (item.kind === 'song' && item.track) {
      onPlayTrack(item.track);
    } else if (item.kind === 'album') {
      onOpenDetail({ type: 'album', id: item.id });
    } else if (item.kind === 'artist') {
      onOpenDetail({ type: 'artist', id: item.id });
    } else {
      onOpenDetail({ type: 'playlist', id: item.id });
    }
  };

  return (
    <div className="p-5 md:p-6 space-y-6" data-testid="library-view">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white">Your Library</h1>
          <p className="mt-1 text-sm text-white/55">
            {authSession.isSignedIn
              ? `Synced with ${authSession.accountName}`
              : 'Sign in with Google to sync your YouTube Music library'}
            {' · '}
            {likedTracks.length} liked · {playlists.length} playlists · {localTracks.length} local files
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onImportLocalClick}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#87EDFF]" />
            <span>Import Audio</span>
          </button>
          <button
            type="button"
            onClick={onOpenCreatePlaylist}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Playlist</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div
        role="tablist"
        aria-label="Library Sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {(
          [
            { id: 'ytm', label: 'YouTube Music' },
            { id: 'liked', label: `Liked Songs (${likedTracks.length})` },
            { id: 'playlists', label: `Playlists (${playlists.length})` },
            { id: 'local', label: `Local Files (${localTracks.length})` },
          ] as { id: LibraryTab; label: string }[]
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-black font-semibold'
                  : 'bg-white/[0.06] text-white/75 hover:text-white hover:bg-white/12'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'ytm' && (
        <div>
          {!authSession.isSignedIn ? (
            <div className="py-14 px-6 text-center rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-3">
              <p className="text-sm font-semibold text-white">
                Connect your Google / YouTube Music account
              </p>
              <p className="text-xs text-white/55 max-w-md mx-auto">
                Sign in to access your real YouTube Music playlists, liked songs, saved albums, and
                personalized recommendations right inside Cadence for Windows.
              </p>
              <button
                type="button"
                onClick={onOpenSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : isLoadingYtmLibrary ? (
            <div className="py-14 flex items-center justify-center gap-2 text-sm text-white/65">
              <Loader2 className="w-4 h-4 animate-spin text-[#8C7AFF]" />
              <span>Loading your YouTube Music library...</span>
            </div>
          ) : ytmLibrarySections.length === 0 ? (
            <div className="py-14 text-center rounded-xl bg-white/[0.025] border border-white/[0.06] text-xs text-white/55">
              Signed in as {authSession.accountName}. No saved YouTube Music library shelves were
              returned yet.
            </div>
          ) : (
            <div className="space-y-8">
              {ytmLibrarySections.map((sec, idx) => (
                <section key={`${sec.title}-${idx}`} className="space-y-3">
                  <h2 className="font-display text-base font-bold text-white">{sec.title}</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                    {sec.items.map((item) => (
                      <button
                        key={`${idx}-${item.id}`}
                        type="button"
                        onClick={() => handleBrowseItem(item)}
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
      )}

      {subTab === 'liked' && (
        <div className="space-y-3">
          {likedTracks.length === 0 ? (
            <div className="py-16 text-center rounded-xl bg-white/[0.025] border border-white/[0.06]">
              <p className="text-sm font-semibold text-white">No liked songs yet</p>
              <p className="mt-1 text-xs text-white/50">
                Click the heart icon on any playing song to save it here.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] divide-y divide-white/[0.05]">
              {likedTracks.map((track) => {
                const isCurrent = track.id === currentTrackId;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${
                      isCurrent ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, likedTracks)}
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
                    <span className="font-mono tabular-nums text-xs text-white/50">
                      {formatMs(track.durationMs)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleLike(track.id)}
                      aria-label={`Remove ${track.title} from Liked Songs`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C7AFF] hover:bg-white/10"
                    >
                      <Heart className="w-4 h-4 fill-[#8C7AFF]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToQueue(track)}
                      aria-label={`Add ${track.title} to Queue`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'playlists' && (
        <div>
          {playlists.length === 0 ? (
            <div className="py-16 text-center rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-3">
              <p className="text-sm font-semibold text-white">No local playlists created yet</p>
              <button
                type="button"
                onClick={onOpenCreatePlaylist}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Playlist</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onOpenDetail({ type: 'playlist', id: pl.id })}
                  className="flex items-center gap-3.5 p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-left transition-colors"
                >
                  <Artwork
                    src={pl.artworkUrl}
                    alt={pl.title}
                    accentColor={pl.accentColor}
                    className="w-16 h-16"
                    roundedClass="rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white truncate">{pl.title}</div>
                    <div className="text-xs text-white/55 line-clamp-2 mt-0.5">{pl.subtitle}</div>
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-white/45">
                      {pl.trackIds.length} songs
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'local' && (
        <div>
          {localTracks.length === 0 ? (
            <div className="py-16 px-6 text-center rounded-xl bg-white/[0.025] border border-white/[0.06] space-y-3">
              <p className="text-sm font-semibold text-white">
                Play your local Windows MP3, FLAC, WAV, OGG, or M4A library
              </p>
              <p className="text-xs text-white/55 max-w-md mx-auto">
                Imported files run directly through Cadence&rsquo;s 10-band Web Audio equalizer,
                loudness normalizer, and live 32-band Pulse Halo visualizer.
              </p>
              <button
                type="button"
                onClick={onImportLocalClick}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Choose Audio Files</span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] divide-y divide-white/[0.05]">
              {localTracks.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/[0.05]"
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, localTracks)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <Play className="w-4 h-4 text-[#87EDFF] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{track.title}</div>
                      <div className="text-xs text-white/55 truncate">
                        {track.artist} · {track.album}
                      </div>
                    </div>
                  </button>
                  <span className="font-mono tabular-nums text-xs text-white/50">
                    {track.codec}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Home,
  Loader2,
  LogIn,
  Minus,
  Search,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { Artwork, CadenceLogo } from './CadenceLogo';
import type { AuthSessionState } from '../api/cadenceApi';
import type { Album, NavTab, Track } from '../models/cadence';
import { formatMs } from '../utils/cadenceLogic';
import type { UpdateCheckResult, UpdateState } from '../utils/updateLogic';

interface TitleBarProps {
  activeTab: NavTab;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onSelectTab: (tab: NavTab) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSearchSubmit: () => void;
  quickTracks: Track[];
  quickAlbums: Album[];
  isSearchingQuick: boolean;
  showDropdown: boolean;
  onShowDropdownChange: (open: boolean) => void;
  onPlayTrack: (track: Track) => void;
  onOpenAlbum: (albumId: string) => void;
  authSession: AuthSessionState;
  onOpenSignIn: () => void;
  updateState?: UpdateState;
  updateInfo?: UpdateCheckResult | null;
  updatePercent?: number;
  onTriggerUpdate?: () => void;
  isMaximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export function TitleBar({
  activeTab,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onSelectTab,
  searchQuery,
  onSearchQueryChange,
  onSearchSubmit,
  quickTracks,
  quickAlbums,
  isSearchingQuick,
  showDropdown,
  onShowDropdownChange,
  onPlayTrack,
  onOpenAlbum,
  authSession,
  onOpenSignIn,
  updateState = 'idle',
  updateInfo = null,
  updatePercent = 0,
  onTriggerUpdate,
  isMaximized,
  onMinimize,
  onToggleMaximize,
  onClose,
  searchInputRef,
}: TitleBarProps) {
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        onShowDropdownChange(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [onShowDropdownChange]);

  const trimmed = searchQuery.trim();
  const hasQuickMatches = quickTracks.length > 0 || quickAlbums.length > 0;

  return (
    <header className="electron-drag relative z-30 flex items-center justify-between gap-3 h-12 px-3 bg-black select-none shrink-0">
      {/* Left: Brand Wordmark + Back/Forward History */}
      <div className="electron-no-drag flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white/6 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] whitespace-nowrap shrink-0"
          aria-label="Cadence Home"
        >
          <CadenceLogo size={22} />
          <span className="font-display text-sm font-bold tracking-tight text-white">
            Cadence
          </span>
        </button>

        <div className="flex items-center gap-0.5 ml-0.5">
          <button
            type="button"
            onClick={onBack}
            disabled={!canGoBack}
            aria-label="Go Back"
            className="w-7 h-7 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onForward}
            disabled={!canGoForward}
            aria-label="Go Forward"
            className="w-7 h-7 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center: Home Button + Centered Search Bar with Live YouTube Music Dropdown */}
      <div
        ref={dropdownRef}
        className="electron-no-drag relative flex items-center gap-2 flex-1 max-w-[500px] min-w-0 justify-center"
      >
        <button
          type="button"
          onClick={() => {
            onShowDropdownChange(false);
            onSelectTab('home');
          }}
          aria-label="Home"
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            activeTab === 'home'
              ? 'bg-[#262630] text-white'
              : 'bg-[#1F1F26] text-white/70 hover:text-white hover:bg-[#262630]'
          }`}
        >
          <Home className="w-4 h-4" />
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onShowDropdownChange(false);
            onSearchSubmit();
          }}
          className="relative flex-1 min-w-0 max-w-[440px]"
        >
          <Search
            className="w-4 h-4 text-white/55 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => {
              if (trimmed.length > 0) onShowDropdownChange(true);
            }}
            onChange={(e) => {
              const val = e.target.value;
              onSearchQueryChange(val);
              onShowDropdownChange(val.trim().length > 0);
            }}
            placeholder="Search real songs, artists, albums... (Ctrl+K)"
            aria-label="Search YouTube Music songs, albums, artists, or playlists"
            className="w-full h-9 pl-10 pr-9 rounded-full bg-[#1F1F26] text-sm text-white placeholder:text-white/45 border border-white/8 focus:border-white/30 focus:bg-[#24242D] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                onSearchQueryChange('');
                onShowDropdownChange(false);
              }}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-white/50 hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>

        {/* Live Search Dropdown */}
        {showDropdown && trimmed.length > 0 && (
          <div
            role="listbox"
            aria-label="Quick search results"
            className="absolute left-11 right-0 top-11 z-50 rounded-xl bg-[#18181F] border border-white/12 shadow-2xl overflow-hidden"
          >
            {isSearchingQuick && !hasQuickMatches ? (
              <div className="px-4 py-4 flex items-center gap-2 text-xs text-white/60">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C7AFF]" />
                <span>Searching YouTube Music for &ldquo;{trimmed}&rdquo;...</span>
              </div>
            ) : !hasQuickMatches ? (
              <div className="px-4 py-4 text-xs text-white/55">
                Press Enter to search YouTube Music for &ldquo;{trimmed}&rdquo;.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto py-1.5">
                {quickTracks.slice(0, 5).map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      onShowDropdownChange(false);
                      onPlayTrack(track);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/8 transition-colors"
                  >
                    <Artwork
                      src={track.artworkUrl}
                      alt={track.title}
                      accentColor={track.accentColor}
                      className="w-9 h-9"
                      roundedClass="rounded-md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white truncate">
                        {track.title}
                      </div>
                      <div className="text-xs text-white/55 truncate">
                        Song · {track.artist}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-white/45 shrink-0">
                      {formatMs(track.durationMs)}
                    </span>
                  </button>
                ))}
                {quickAlbums.slice(0, 2).map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => {
                      onShowDropdownChange(false);
                      onOpenAlbum(album.id);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/8 transition-colors"
                  >
                    <Artwork
                      src={album.artworkUrl}
                      alt={album.title}
                      accentColor={album.accentColor}
                      className="w-9 h-9"
                      roundedClass="rounded-md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white truncate">
                        {album.title}
                      </div>
                      <div className="text-xs text-white/55 truncate">
                        Album · {album.artist}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
            <div className="border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  onShowDropdownChange(false);
                  onSearchSubmit();
                }}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#8C7AFF] hover:bg-white/6 transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>See all results for &ldquo;{trimmed}&rdquo;</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Update Button (when available) + Google Account Sign In + Settings + Windows 11 Caption Controls */}
      <div className="electron-no-drag flex items-center gap-1.5 shrink-0">
        {onTriggerUpdate &&
          (updateState === 'available' ||
            updateState === 'downloading' ||
            updateState === 'installing') && (
            <button
              type="button"
              onClick={onTriggerUpdate}
              disabled={updateState === 'downloading' || updateState === 'installing'}
              aria-label={
                updateState === 'downloading'
                  ? `Downloading update ${updatePercent}%`
                  : updateState === 'installing'
                    ? 'Installing update'
                    : `Update Cadence to version ${updateInfo?.latestVersion || ''}`
              }
              className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-80"
            >
              {updateState === 'downloading' || updateState === 'installing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {updateState === 'downloading'
                  ? `${updatePercent}%`
                  : updateState === 'installing'
                    ? 'Updating...'
                    : `Update v${updateInfo?.latestVersion || ''}`}
              </span>
            </button>
          )}
        <button
          type="button"
          onClick={onOpenSignIn}
          aria-label={authSession.isSignedIn ? `Signed in as ${authSession.accountName}` : 'Sign in with Google'}
          className={`flex items-center gap-2 h-8 px-3 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            authSession.isSignedIn
              ? 'bg-[#23232E] text-white border border-white/12 hover:bg-[#2C2C38]'
              : 'bg-white text-black hover:bg-white/90'
          }`}
        >
          {authSession.isSignedIn ? (
            <>
              {authSession.accountAvatar ? (
                <img
                  src={authSession.accountAvatar}
                  alt={authSession.accountName}
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded-full object-cover"
                />
              ) : (
                <span className="w-4 h-4 rounded-full bg-[#8C7AFF] text-[10px] font-bold flex items-center justify-center text-white">
                  {authSession.accountName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="max-w-[100px] truncate">{authSession.accountName}</span>
            </>
          ) : (
            <>
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          aria-label="Open Settings"
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
            activeTab === 'settings'
              ? 'bg-[#262630] text-white'
              : 'bg-[#1F1F26] text-white/70 hover:text-white hover:bg-[#262630]'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>

        <div className="hidden lg:flex items-center border-l border-white/10 pl-1">
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize Window"
            className="w-9 h-8 rounded-md flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleMaximize}
            aria-label={isMaximized ? 'Restore Window' : 'Maximize Window'}
            className="w-9 h-8 rounded-md flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            {isMaximized ? (
              <Copy className="w-3 h-3" />
            ) : (
              <Square className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Window"
            className="w-9 h-8 rounded-md flex items-center justify-center text-white/70 hover:text-white hover:bg-[#E81123] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

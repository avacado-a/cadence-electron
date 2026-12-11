import {
  BarChart3,
  Compass,
  FolderOpen,
  Heart,
  Home,
  Library,
  LogIn,
  Plus,
  Search,
  Settings,
} from 'lucide-react';
import { Artwork } from './CadenceLogo';
import type { AuthSessionState } from '../api/cadenceApi';
import type { DetailRoute, NavTab, Playlist } from '../models/cadence';

interface SidebarProps {
  activeTab: NavTab;
  activeDetail: DetailRoute | null;
  onSelectTab: (tab: NavTab) => void;
  onOpenDetail: (route: DetailRoute) => void;
  playlists: Playlist[];
  likedCount: number;
  localCount: number;
  authSession: AuthSessionState;
  onOpenSignIn: () => void;
  onOpenCreatePlaylist: () => void;
  onImportLocalClick: () => void;
}

const PRIMARY_NAV: { id: NavTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'library', label: 'Your Library', icon: Library },
  { id: 'stats', label: 'Listening Stats', icon: BarChart3 },
];

export function Sidebar({
  activeTab,
  activeDetail,
  onSelectTab,
  onOpenDetail,
  playlists,
  likedCount,
  localCount,
  authSession,
  onOpenSignIn,
  onOpenCreatePlaylist,
  onImportLocalClick,
}: SidebarProps) {
  return (
    <aside
      aria-label="Primary Sidebar Navigation"
      className="flex flex-col gap-2 w-[64px] lg:w-[232px] shrink-0 min-h-0"
    >
      {/* Top Navigation Card (Always visible: compact icon rail < 1024px, full sidebar >= 1024px) */}
      <nav
        aria-label="Main Views"
        className="rounded-xl bg-[#121216] border border-white/[0.06] p-1.5 lg:p-2 flex flex-col gap-0.5"
      >
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id && activeDetail === null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center justify-center lg:justify-start gap-3 px-2 lg:px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                isActive
                  ? 'bg-white/12 text-white font-semibold'
                  : 'text-white/65 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Library & Playlists Card */}
      <div className="flex-1 min-h-0 rounded-xl bg-[#121216] border border-white/[0.06] flex flex-col overflow-hidden">
        <div className="hidden lg:flex items-center justify-between px-3.5 pt-3.5 pb-2">
          <span className="text-xs font-semibold text-white/55 tracking-wide">
            Library
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onImportLocalClick}
              aria-label="Import local audio files"
              title="Import local audio files"
              className="w-7 h-7 rounded-md flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenCreatePlaylist}
              aria-label="Create new playlist"
              title="Create new playlist"
              className="w-7 h-7 rounded-md flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-1.5 lg:px-2 py-2 lg:pt-0 space-y-1 lg:space-y-0.5">
          {/* Liked Songs */}
          <button
            type="button"
            onClick={() => onSelectTab('library')}
            title="Liked Songs"
            aria-label="Liked Songs"
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 px-1 lg:px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <div className="w-9 h-9 rounded-md shrink-0 flex items-center justify-center bg-gradient-to-br from-[#8C7AFF] to-[#4A38C4]">
              <Heart className="w-4 h-4 text-white fill-white" />
            </div>
            <div className="hidden lg:block min-w-0 flex-1">
              <div className="text-sm font-medium text-white truncate">Liked Songs</div>
              <div className="text-xs text-white/50 truncate font-mono tabular-nums">
                {likedCount} tracks
              </div>
            </div>
          </button>

          {/* Local Windows Files */}
          <button
            type="button"
            onClick={onImportLocalClick}
            title="Import Local Audio"
            aria-label="Import Local Audio"
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 px-1 lg:px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <div className="w-9 h-9 rounded-md shrink-0 flex items-center justify-center bg-[#1F1F28] border border-white/10">
              <FolderOpen className="w-4 h-4 text-[#87EDFF]" />
            </div>
            <div className="hidden lg:block min-w-0 flex-1">
              <div className="text-sm font-medium text-white truncate">Local Audio</div>
              <div className="text-xs text-white/50 truncate font-mono tabular-nums">
                {localCount > 0 ? `${localCount} files` : 'Import MP3 / FLAC'}
              </div>
            </div>
          </button>

          {/* Compact Create Playlist Button on < lg */}
          <button
            type="button"
            onClick={onOpenCreatePlaylist}
            title="Create Playlist"
            aria-label="Create Playlist"
            className="lg:hidden w-full flex items-center justify-center px-1 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            <div className="w-9 h-9 rounded-md shrink-0 flex items-center justify-center bg-white/[0.06] text-white/75">
              <Plus className="w-4 h-4" />
            </div>
          </button>

          {/* User & Saved Playlists */}
          {playlists.length > 0 && (
            <>
              <div className="hidden lg:block pt-2.5 pb-1 px-2 text-[11px] font-medium text-white/40">
                Playlists
              </div>
              {playlists.map((pl) => {
                const selected = activeDetail?.type === 'playlist' && activeDetail.id === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onOpenDetail({ type: 'playlist', id: pl.id })}
                    title={pl.title}
                    aria-label={pl.title}
                    className={`w-full flex items-center justify-center lg:justify-start gap-2.5 px-1 lg:px-2 py-1.5 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
                      selected ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <Artwork
                      src={pl.artworkUrl}
                      alt={pl.title}
                      accentColor={pl.accentColor}
                      className="w-9 h-9"
                      roundedClass="rounded-md"
                    />
                    <div className="hidden lg:block min-w-0 flex-1">
                      <div className="text-sm font-medium text-white truncate">{pl.title}</div>
                      <div className="text-xs text-white/50 truncate">
                        Playlist · {pl.trackIds.length} songs
                      </div>
                    </div>
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* Bottom Account & Settings Links */}
        <div className="border-t border-white/[0.06] p-1.5 lg:p-2 space-y-1">
          <button
            type="button"
            onClick={onOpenSignIn}
            title={authSession.isSignedIn ? authSession.accountName : 'Sign in with Google'}
            aria-label={authSession.isSignedIn ? `Account: ${authSession.accountName}` : 'Sign in with Google'}
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 px-2 lg:px-3 py-2 rounded-lg text-xs font-medium text-white/80 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF]"
          >
            {authSession.isSignedIn && authSession.accountAvatar ? (
              <img
                src={authSession.accountAvatar}
                alt={authSession.accountName}
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-full object-cover shrink-0"
              />
            ) : (
              <LogIn className="w-3.5 h-3.5 text-[#87EDFF] shrink-0" />
            )}
            <span className="hidden lg:inline truncate">
              {authSession.isSignedIn ? authSession.accountName : 'Google Account Sign In'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            title="Audio DSP & Desktop Settings"
            aria-label="Settings"
            className={`w-full flex items-center justify-center lg:justify-start gap-2.5 px-2 lg:px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C7AFF] ${
              activeTab === 'settings' && activeDetail === null
                ? 'bg-white/10 text-white'
                : 'text-white/65 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Audio DSP &amp; Settings</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

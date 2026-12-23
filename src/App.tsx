import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  apiBrowseDetail,
  apiFetchExplore,
  apiFetchHome,
  apiFetchLibrary,
  apiFetchLyrics,
  apiFetchSponsorBlock,
  apiFetchUpNext,
  apiSearchYtm,
  signInWithYtmCookie,
  signOutYtm,
  type AuthSessionState,
  type LiveBrowseSection,
  type LiveMoodChip,
  type LiveSearchResponse,
} from './api/cadenceApi';
import { CadenceWebAudioEngine } from './audio/cadenceAudioEngine';
import { AmbientEdgeLighting } from './components/AmbientEdgeLighting';
import { BottomPlayerBar } from './components/BottomPlayerBar';
import { CadenceIntroOverlay } from './components/CadenceIntroOverlay';
import { ConnectModal, CreatePlaylistModal } from './components/ConnectModal';
import { GoogleSignInModal } from './components/GoogleSignInModal';
import { KineticStageModal } from './components/KineticStageModal';
import { RightSidePanel } from './components/RightSidePanel';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { DetailView } from './components/views/DetailView';
import { ExploreView } from './components/views/ExploreView';
import { HomeView } from './components/views/HomeView';
import { LibraryView } from './components/views/LibraryView';
import { SearchView } from './components/views/SearchView';
import { SettingsView } from './components/views/SettingsView';
import { StatsView } from './components/views/StatsView';
import { getDesktopBridge, isElectronRuntime } from './electron/desktopBridge';
import type {
  CadenceSettings,
  ConnectDevice,
  DetailRoute,
  ListeningSession,
  LyricLine,
  NavTab,
  PlayerSubTab,
  Playlist,
  RepeatMode,
  SearchFilter,
  SponsorSegment,
  Track,
} from './models/cadence';
import {
  CadenceConnectClient,
  deriveConnectRoomKey,
  type ConnectRemoteCommand,
  type ConnectStatus,
} from './network/cadenceConnectClient';
import {
  createInitialNavState,
  DEFAULT_SETTINGS,
  findActiveSponsorSegment,
  getNextTrackIndex,
  navBack,
  navForward,
  pushNavEntry,
  reorderQueue,
  sanitizeSavedPlaybackState,
  type NavHistoryState,
} from './utils/cadenceLogic';
import type { UpdateCheckResult, UpdateState } from './utils/updateLogic';

const STORAGE_SETTINGS_KEY = 'cadence_win_settings_v2';
const STORAGE_LIKED_KEY = 'cadence_win_liked_v2';
const STORAGE_PLAYLISTS_KEY = 'cadence_win_playlists_v2';
const STORAGE_SESSIONS_KEY = 'cadence_win_sessions_v2';
const STORAGE_TRACK_CACHE_KEY = 'cadence_win_track_cache_v2';
const STORAGE_PLAYBACK_STATE_KEY = 'cadence_win_playback_state_v1';
const STORAGE_RECENT_SEARCHES_KEY = 'cadence_win_recent_searches_v1';

const EMPTY_SEARCH: LiveSearchResponse = {
  sections: [],
  tracks: [],
  albums: [],
  artists: [],
  playlists: [],
};

const EMPTY_SESSION: AuthSessionState = {
  isSignedIn: false,
  accountName: '',
  accountHandle: '',
  accountAvatar: '',
};

function loadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const isElectron = useMemo(() => isElectronRuntime(), []);
  const engineRef = useRef<CadenceWebAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CadenceWebAudioEngine();
  }
  const engine = engineRef.current;

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const skippedSponsorRef = useRef<string>('');
  const seededInitialTrackRef = useRef<boolean>(false);

  // Intro overlay (replayable from Settings; users land directly on live YouTube Music)
  const [showIntro, setShowIntro] = useState<boolean>(false);

  // Google / YouTube Music Auth Session (Bearer token held strictly in memory in cadenceApi)
  const [authSession, setAuthSession] = useState<AuthSessionState>(EMPTY_SESSION);
  const [showSignInModal, setShowSignInModal] = useState<boolean>(false);

  // Live YouTube Music Feeds
  const [homeSections, setHomeSections] = useState<LiveBrowseSection[]>([]);
  const [homeChips, setHomeChips] = useState<LiveMoodChip[]>([]);
  const [activeHomeChip, setActiveHomeChip] = useState<string | null>(null);
  const [homeLoading, setHomeLoading] = useState<boolean>(true);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [exploreSections, setExploreSections] = useState<LiveBrowseSection[]>([]);
  const [exploreLoading, setExploreLoading] = useState<boolean>(false);
  const [exploreError, setExploreError] = useState<string | null>(null);
  const exploreFetchedRef = useRef<boolean>(false);

  const [ytmLibrarySections, setYtmLibrarySections] = useState<LiveBrowseSection[]>([]);
  const [ytmLibraryLoading, setYtmLibraryLoading] = useState<boolean>(false);

  // Live Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<SearchFilter>('all');
  const [searchResults, setSearchResults] = useState<LiveSearchResponse>(EMPTY_SEARCH);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_RECENT_SEARCHES_KEY, []),
  );

  // Persistent local library, liked songs, playlists, sessions, settings
  const [knownTracks, setKnownTracks] = useState<Track[]>(() =>
    loadJson<Track[]>(STORAGE_TRACK_CACHE_KEY, []),
  );
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    loadJson<Playlist[]>(STORAGE_PLAYLISTS_KEY, []),
  );
  const [likedIds, setLikedIds] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_LIKED_KEY, []),
  );
  const [sessions, setSessions] = useState<ListeningSession[]>(() =>
    loadJson<ListeningSession[]>(STORAGE_SESSIONS_KEY, []),
  );
  const [settings, setSettings] = useState<CadenceSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<CadenceSettings>>(STORAGE_SETTINGS_KEY, {}),
  }));

  // Atomic Navigation & History Stack (zero index drift!)
  const [navState, setNavState] = useState<NavHistoryState>(() => createInitialNavState());
  const currentEntry = navState.entries[navState.index] ?? { tab: 'home', detail: null };

  // Restore persisted last playing track, queue, position, and volume (upstream Cadence v3)
  const restoredPlaybackRef = useRef<ReturnType<typeof sanitizeSavedPlaybackState> | undefined>(undefined);
  if (restoredPlaybackRef.current === undefined) {
    restoredPlaybackRef.current = sanitizeSavedPlaybackState(
      loadJson<unknown>(STORAGE_PLAYBACK_STATE_KEY, null),
    );
  }
  const initialPlayback = restoredPlaybackRef.current;

  // Playback state
  const [queue, setQueue] = useState<Track[]>(() => initialPlayback?.queue ?? []);
  const [currentQueueIndex, setCurrentQueueIndex] = useState<number>(() => initialPlayback?.queueIndex ?? 0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [positionMs, setPositionMs] = useState<number>(() => initialPlayback?.positionMs ?? 0);
  const [durationMs, setDurationMs] = useState<number>(() => initialPlayback?.durationMs ?? 0);
  const [volume, setVolume] = useState<number>(() => initialPlayback?.volume ?? 0.82);
  const [shuffle, setShuffle] = useState<boolean>(() => initialPlayback?.shuffle ?? false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => initialPlayback?.repeatMode ?? 'all');

  // Live Lyrics & SponsorBlock caches keyed by track ID
  const [lyricsByTrackId, setLyricsByTrackId] = useState<
    Record<string, { lines: LyricLine[]; source: string }>
  >({});
  const [lyricsLoadingId, setLyricsLoadingId] = useState<string | null>(null);
  const [sponsorByTrackId, setSponsorByTrackId] = useState<Record<string, SponsorSegment[]>>({});
  const [relatedTracks, setRelatedTracks] = useState<Track[]>([]);

  // Panels, Modals, Video Preview, Window State & Toast
  const [rightPanelTab, setRightPanelTab] = useState<PlayerSubTab | null>(() => {
    if (typeof window === 'undefined') return 'lyrics';
    return window.innerWidth >= 1180 ? 'lyrics' : null;
  });
  const [showVideoPreview, setShowVideoPreview] = useState<boolean>(false);
  const [showStageMode, setShowStageMode] = useState<boolean>(false);
  const [showConnectModal, setShowConnectModal] = useState<boolean>(false);
  const [showCreatePlaylist, setShowCreatePlaylist] = useState<boolean>(false);
  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Real GitHub Releases Automatic Updater state
  const [appVersion, setAppVersion] = useState<string>('1.0.14');
  const [updateState, setUpdateState] = useState<UpdateState>('idle');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updatePercent, setUpdatePercent] = useState<number>(0);
  const [updateMessage, setUpdateMessage] = useState<string | undefined>(undefined);
  const autoCheckedUpdatesRef = useRef<boolean>(false);

  // Real Cadence Connect WebSocket client state (zero fake/placeholder devices)
  const connectClientRef = useRef<CadenceConnectClient | null>(null);
  const [connectStatus, setConnectStatus] = useState<ConnectStatus>('disconnected');
  const [connectError, setConnectError] = useState<string | undefined>(undefined);
  const [connectRoomKey, setConnectRoomKey] = useState<string>('');
  const [remoteDevices, setRemoteDevices] = useState<ConnectDevice[]>([]);
  const [activeTargetDeviceId, setActiveTargetDeviceId] = useState<string>('');

  const selfDeviceId = connectClientRef.current?.deviceId ?? 'win-local';
  const devices: ConnectDevice[] = useMemo(() => {
    const validTarget =
      activeTargetDeviceId && remoteDevices.some((d) => d.deviceId === activeTargetDeviceId)
        ? activeTargetDeviceId
        : selfDeviceId;
    const localDevice: ConnectDevice = {
      deviceId: selfDeviceId,
      deviceName: settings.connectDeviceName.trim() || 'Cadence Windows PC',
      platform: 'windows',
      isCurrentDevice: true,
      isOnline: true,
      isActiveTarget: validTarget === selfDeviceId,
      isPlaying,
      trackTitle: queue[currentQueueIndex]?.title,
      trackArtist: queue[currentQueueIndex]?.artist,
      trackId: queue[currentQueueIndex]?.id,
      positionMs,
    };
    return [
      localDevice,
      ...remoteDevices.map((d) => ({
        ...d,
        isActiveTarget: validTarget === d.deviceId,
      })),
    ];
  }, [
    activeTargetDeviceId,
    remoteDevices,
    selfDeviceId,
    settings.connectDeviceName,
    isPlaying,
    queue,
    currentQueueIndex,
    positionMs,
  ]);

  const rawCurrentTrack = queue[currentQueueIndex] ?? null;
  const currentTrack: Track | null = useMemo(() => {
    if (!rawCurrentTrack) return null;
    const liveLyrics = lyricsByTrackId[rawCurrentTrack.id]?.lines;
    const liveSponsor = sponsorByTrackId[rawCurrentTrack.id];
    return {
      ...rawCurrentTrack,
      lyrics: liveLyrics && liveLyrics.length > 0 ? liveLyrics : rawCurrentTrack.lyrics,
      sponsorSegments: liveSponsor ?? rawCurrentTrack.sponsorSegments,
    };
  }, [rawCurrentTrack, lyricsByTrackId, sponsorByTrackId]);

  const currentLyricsSource = rawCurrentTrack ? lyricsByTrackId[rawCurrentTrack.id]?.source ?? '' : '';
  const isLyricsLoading = Boolean(rawCurrentTrack && lyricsLoadingId === rawCurrentTrack.id);

  const allLibraryTracks = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of [...localTracks, ...knownTracks, ...queue]) {
      map.set(t.id, t);
    }
    return Array.from(map.values());
  }, [localTracks, knownTracks, queue]);

  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);
  const activeAccent =
    settings.themeAccentMode === 'dynamic' && currentTrack
      ? currentTrack.accentColor
      : '#8C7AFF';

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const rememberTracks = useCallback((incoming: Track[]) => {
    if (incoming.length === 0) return;
    setKnownTracks((prev) => {
      const map = new Map(prev.map((t) => [t.id, t]));
      for (const track of incoming) {
        if (!track.isLocal) {
          map.set(track.id, { ...track, lyrics: [] });
        }
      }
      return Array.from(map.values()).slice(-180);
    });
  }, []);

  // Persist user preferences and library state (never auth cookies or tokens!)
  useEffect(() => {
    window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    engine.applySettings(settings);
    void desktopBridge.setDesktopPrefs({
      minimizeToTray: settings.minimizeToTray,
      launchAtLogin: settings.launchAtLogin,
    });
  }, [settings, engine, desktopBridge]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_LIKED_KEY, JSON.stringify(likedIds));
  }, [likedIds]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_PLAYLISTS_KEY, JSON.stringify(playlists));
  }, [playlists]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions));
  }, [sessions]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_TRACK_CACHE_KEY, JSON.stringify(knownTracks.slice(-120)));
  }, [knownTracks]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_RECENT_SEARCHES_KEY, JSON.stringify(recentSearches.slice(0, 12)));
  }, [recentSearches]);

  useEffect(() => {
    engine.setVideoMode(showVideoPreview);
  }, [engine, showVideoPreview]);

  // Persist last playing track, queue, position, and controls (throttled on position changes)
  const lastPlaybackSaveRef = useRef<number>(0);
  useEffect(() => {
    const persistableQueue = queue.filter((t) => !t.isLocal).slice(0, 80);
    if (persistableQueue.length === 0) return;
    const nowMs = Date.now();
    if (nowMs - lastPlaybackSaveRef.current < 1500 && isPlaying) return;
    lastPlaybackSaveRef.current = nowMs;
    try {
      const currentTrackId = queue[currentQueueIndex]?.id;
      const safeIdx = Math.max(
        0,
        persistableQueue.findIndex((t) => t.id === currentTrackId),
      );
      window.localStorage.setItem(
        STORAGE_PLAYBACK_STATE_KEY,
        JSON.stringify({
          queue: persistableQueue.map((t) => ({ ...t, lyrics: [] })),
          queueIndex: safeIdx,
          positionMs,
          durationMs,
          repeatMode,
          shuffle,
          volume,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [queue, currentQueueIndex, positionMs, durationMs, repeatMode, shuffle, volume, isPlaying]);

  // Atomic navigation helpers
  const navigateTo = useCallback((tab: NavTab, detail: DetailRoute | null = null) => {
    setNavState((prev) => pushNavEntry(prev, tab, detail));
  }, []);

  const goBack = useCallback(() => {
    setNavState((prev) => navBack(prev));
  }, []);

  const goForward = useCallback(() => {
    setNavState((prev) => navForward(prev));
  }, []);

  // Fetch Live YouTube Music Home
  const loadHomeFeed = useCallback(
    async (chipParams: string | null = null) => {
      setHomeLoading(true);
      setHomeError(null);
      try {
        const res = await apiFetchHome(chipParams ?? undefined);
        setHomeSections(res.sections);
        if (!chipParams && res.chips.length > 0) {
          setHomeChips(res.chips);
        }

        const discoveredTracks: Track[] = [];
        for (const sec of res.sections) {
          for (const item of sec.items) {
            if (item.kind === 'song' && item.track) {
              discoveredTracks.push(item.track);
            }
          }
        }
        rememberTracks(discoveredTracks);

        if (!seededInitialTrackRef.current) {
          if (discoveredTracks.length > 0) {
            seededInitialTrackRef.current = true;
            const initialList = discoveredTracks.slice(0, 12);
            setQueue(initialList);
            setCurrentQueueIndex(0);
            setDurationMs(initialList[0].durationMs);
            engine.loadTrack(initialList[0], false, settings);
          } else {
            const firstCollection = res.sections
              .flatMap((s) => s.items)
              .find((i) => i.kind === 'playlist' || i.kind === 'album');
            if (firstCollection) {
              seededInitialTrackRef.current = true;
              const detail = await apiBrowseDetail(firstCollection.id).catch(() => null);
              if (detail && detail.tracks.length > 0) {
                const initialList = detail.tracks.slice(0, 12);
                rememberTracks(initialList);
                setQueue(initialList);
                setCurrentQueueIndex(0);
                setDurationMs(initialList[0].durationMs);
                engine.loadTrack(initialList[0], false, settings);
              }
            }
          }
        }
      } catch (err) {
        setHomeError(err instanceof Error ? err.message : 'Failed to load YouTube Music home feed.');
      } finally {
        setHomeLoading(false);
      }
    },
    [engine, rememberTracks, settings],
  );

  // Fetch Live YouTube Music Explore
  const loadExploreFeed = useCallback(async () => {
    setExploreLoading(true);
    setExploreError(null);
    try {
      const res = await apiFetchExplore();
      setExploreSections(res.sections);
      exploreFetchedRef.current = true;

      const discovered: Track[] = [];
      for (const sec of res.sections) {
        for (const item of sec.items) {
          if (item.kind === 'song' && item.track) {
            discovered.push(item.track);
          }
        }
      }
      rememberTracks(discovered);
    } catch (err) {
      setExploreError(err instanceof Error ? err.message : 'Failed to load YouTube Music Explore.');
    } finally {
      setExploreLoading(false);
    }
  }, [rememberTracks]);

  // Fetch Live YouTube Music Library (when signed in)
  const loadYtmLibrary = useCallback(async () => {
    setYtmLibraryLoading(true);
    try {
      const res = await apiFetchLibrary();
      setYtmLibrarySections(res.sections);
    } finally {
      setYtmLibraryLoading(false);
    }
  }, []);

  // Initial mount: initialize YouTube IFrame Player API, restore last track if saved, & load live YouTube Music Home
  useEffect(() => {
    engine.initYouTubePlayer('cadence-yt-player-host');
    const saved = restoredPlaybackRef.current;
    engine.setVolume(saved?.volume ?? 0.82);
    if (saved && saved.queue[saved.queueIndex]) {
      seededInitialTrackRef.current = true;
      engine.loadTrack(
        saved.queue[saved.queueIndex],
        false,
        settings,
        Math.max(0, saved.positionMs / 1000),
      );
    }
    void loadHomeFeed(null);
    return () => {
      engine.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load Explore feed when switching to Explore tab
  useEffect(() => {
    if (currentEntry.tab === 'explore' && !exploreFetchedRef.current && !exploreLoading) {
      void loadExploreFeed();
    }
  }, [currentEntry.tab, exploreLoading, loadExploreFeed]);

  // Live debounced YouTube Music Search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(EMPTY_SEARCH);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiSearchYtm(trimmed, searchFilter);
        if (cancelled) return;
        setSearchResults(res);
        rememberTracks(res.tracks);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchFilter, rememberTracks]);

  // Fetch real synced lyrics (LyricsPlus + LRCLIB), real SponsorBlock segments, and real Up Next radio whenever track changes
  useEffect(() => {
    if (!rawCurrentTrack) return;
    const trackId = rawCurrentTrack.id;
    let cancelled = false;

    if (!lyricsByTrackId[trackId]) {
      setLyricsLoadingId(trackId);
      apiFetchLyrics(rawCurrentTrack.title, rawCurrentTrack.artist, rawCurrentTrack.durationMs)
        .then((res) => {
          if (cancelled) return;
          setLyricsByTrackId((prev) => ({
            ...prev,
            [trackId]: { lines: res.lines, source: res.source },
          }));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) {
            setLyricsLoadingId((cur) => (cur === trackId ? null : cur));
          }
        });
    }

    if (!rawCurrentTrack.isLocal && !sponsorByTrackId[trackId]) {
      apiFetchSponsorBlock(trackId)
        .then((segments) => {
          if (cancelled) return;
          setSponsorByTrackId((prev) => ({ ...prev, [trackId]: segments }));
        })
        .catch(() => {});
    }

    if (!rawCurrentTrack.isLocal) {
      apiFetchUpNext(trackId)
        .then((upNext) => {
          if (cancelled || upNext.length === 0) return;
          const filtered = upNext.filter((t) => t.id !== trackId);
          setRelatedTracks(filtered.slice(0, 10));
          rememberTracks(filtered);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [rawCurrentTrack, lyricsByTrackId, sponsorByTrackId, rememberTracks]);

  // Real Cadence Connect WebSocket Relay Client (matches upstream macOS, iOS, and Android)
  const remoteCommandHandlersRef = useRef<{
    play: () => void;
    pause: () => void;
    togglePlay: () => void;
    next: () => void;
    previous: () => void;
    seek: (ms: number) => void;
    applyHandoff: (payload: {
      fromDeviceName: string;
      queue: Track[];
      queueIndex: number;
      positionMs: number;
      isPlaying: boolean;
    }) => void;
  }>({
    play: () => {},
    pause: () => {},
    togglePlay: () => {},
    next: () => {},
    previous: () => {},
    seek: () => {},
    applyHandoff: () => {},
  });

  useEffect(() => {
    const client = new CadenceConnectClient({
      onStatusChange: (status, err) => {
        setConnectStatus(status);
        setConnectError(err);
      },
      onRoster: (nextRemote) => {
        setRemoteDevices(nextRemote);
      },
      onHandoff: (handoff) => {
        remoteCommandHandlersRef.current.applyHandoff(handoff);
      },
      onRemoteCommand: (_fromId, command: ConnectRemoteCommand, posMs) => {
        if (command === 'play') remoteCommandHandlersRef.current.play();
        else if (command === 'pause') remoteCommandHandlersRef.current.pause();
        else if (command === 'toggle' || command === 'toggle_play') {
          remoteCommandHandlersRef.current.togglePlay();
        } else if (command === 'next') remoteCommandHandlersRef.current.next();
        else if (command === 'prev') remoteCommandHandlersRef.current.previous();
        else if (command === 'seek' && typeof posMs === 'number') {
          remoteCommandHandlersRef.current.seek(posMs);
        }
      },
    });
    connectClientRef.current = client;
    return () => {
      client.disconnect();
      connectClientRef.current = null;
    };
  }, []);

  // Resolve room key: manual Room Code overrides signed-in Google account key when explicitly set
  useEffect(() => {
    let cancelled = false;
    const manualCode = settings.connectRoomCode.trim();
    const authKey = authSession.connectAccountKey?.trim() || '';

    if (manualCode) {
      void deriveConnectRoomKey(manualCode).then((derived) => {
        if (cancelled) return;
        setConnectRoomKey(derived);
        if (derived.length >= 8) {
          connectClientRef.current?.connect({
            relayUrl: settings.connectRelayUrl,
            accountKey: derived,
            deviceName: settings.connectDeviceName,
          });
        } else {
          connectClientRef.current?.disconnect();
        }
      });
    } else if (authKey.length >= 8) {
      setConnectRoomKey(authKey);
      connectClientRef.current?.connect({
        relayUrl: settings.connectRelayUrl,
        accountKey: authKey,
        deviceName: settings.connectDeviceName,
      });
    } else {
      setConnectRoomKey('');
      connectClientRef.current?.disconnect();
    }

    return () => {
      cancelled = true;
    };
  }, [
    authSession.connectAccountKey,
    settings.connectRoomCode,
    settings.connectRelayUrl,
    settings.connectDeviceName,
  ]);

  // Broadcast live playback state to paired devices on the Connect relay
  useEffect(() => {
    if (connectStatus !== 'connected') return;
    connectClientRef.current?.sendStateUpdate({
      isPlaying,
      positionMs,
      currentTrack: queue[currentQueueIndex] ?? null,
    });
  }, [connectStatus, isPlaying, positionMs, queue, currentQueueIndex]);

  const recordSession = useCallback(
    (track: Track) => {
      const entry: ListeningSession = {
        id: `sess-${Date.now()}`,
        trackId: track.id,
        artistId: track.artistId,
        timestamp: Date.now(),
        durationMs: track.durationMs || 180000,
        hourOfDay: new Date().getHours(),
        qualityTier: settings.audioQuality,
      };
      setSessions((prev) => [entry, ...prev].slice(0, 120));
    },
    [settings.audioQuality],
  );

  const startTrackAtIndex = useCallback(
    (nextQueue: Track[], index: number, autoPlay = true) => {
      const target = nextQueue[index];
      if (!target) return;
      skippedSponsorRef.current = '';
      rememberTracks([target]);
      setQueue(nextQueue);
      setCurrentQueueIndex(index);
      setPositionMs(0);
      setDurationMs(target.durationMs);
      setIsPlaying(autoPlay);
      engine.loadTrack(target, autoPlay, settings);
      if (autoPlay) {
        recordSession(target);
      }
    },
    [engine, settings, recordSession, rememberTracks],
  );

  const handlePlayTrack = useCallback(
    (track: Track, contextQueue?: Track[]) => {
      if (contextQueue && contextQueue.length > 0) {
        const idx = contextQueue.findIndex((t) => t.id === track.id);
        if (idx >= 0) {
          startTrackAtIndex(contextQueue, idx, true);
          return;
        }
      }
      const existingIdx = queue.findIndex((t) => t.id === track.id);
      if (existingIdx >= 0) {
        startTrackAtIndex(queue, existingIdx, true);
      } else {
        const nextQueue = [track, ...queue];
        startTrackAtIndex(nextQueue, 0, true);
      }
    },
    [queue, startTrackAtIndex],
  );

  const handlePlayAll = useCallback(
    (list: Track[], shuffled: boolean) => {
      if (list.length === 0) return;
      const ordered = shuffled ? [...list].sort(() => Math.random() - 0.5) : [...list];
      setShuffle(shuffled);
      startTrackAtIndex(ordered, 0, true);
    },
    [startTrackAtIndex],
  );

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
    } else {
      engine.play(settings);
      setIsPlaying(true);
    }
  }, [currentTrack, isPlaying, engine, settings]);

  const handleNext = useCallback(() => {
    if (queue.length === 0) return;
    const nextIdx = getNextTrackIndex(currentQueueIndex, queue.length, repeatMode, shuffle);
    if (nextIdx >= 0) {
      startTrackAtIndex(queue, nextIdx, true);
    } else if (settings.endlessRadioEnabled && relatedTracks.length > 0) {
      const nextRadio = relatedTracks[0];
      const extended = [...queue, nextRadio];
      startTrackAtIndex(extended, extended.length - 1, true);
    } else {
      engine.pause();
      setIsPlaying(false);
    }
  }, [
    queue,
    currentQueueIndex,
    repeatMode,
    shuffle,
    settings.endlessRadioEnabled,
    relatedTracks,
    startTrackAtIndex,
    engine,
  ]);

  const handlePrevious = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    if (positionMs > 3500) {
      engine.seekTo(0);
      setPositionMs(0);
      return;
    }
    const prevIdx = currentQueueIndex > 0 ? currentQueueIndex - 1 : queue.length - 1;
    startTrackAtIndex(queue, prevIdx, true);
  }, [currentTrack, positionMs, engine, currentQueueIndex, queue, startTrackAtIndex]);

  const handleSeek = useCallback(
    (ms: number) => {
      engine.seekTo(ms);
      setPositionMs(ms);
    },
    [engine],
  );

  // Wire audio engine & real Connect remote command/handoff callbacks into React state
  useEffect(() => {
    remoteCommandHandlersRef.current = {
      play: () => {
        if (!currentTrack) return;
        engine.play(settings);
        setIsPlaying(true);
      },
      pause: () => {
        engine.pause();
        setIsPlaying(false);
      },
      togglePlay: handleTogglePlay,
      next: handleNext,
      previous: handlePrevious,
      seek: handleSeek,
      applyHandoff: (handoff) => {
        const safeIdx = Math.max(0, Math.min(handoff.queueIndex, handoff.queue.length - 1));
        const target = handoff.queue[safeIdx];
        if (!target) return;
        rememberTracks(handoff.queue);
        setQueue(handoff.queue);
        setCurrentQueueIndex(safeIdx);
        setPositionMs(handoff.positionMs);
        setDurationMs(target.durationMs);
        setIsPlaying(handoff.isPlaying);
        engine.loadTrack(target, handoff.isPlaying, settings, handoff.positionMs / 1000);
        showToast(`Received queue from ${handoff.fromDeviceName}: "${target.title}"`);
      },
    };
    engine.setCallbacks({
      onPlaybackStateChange: (playing) => setIsPlaying(playing),
      onTrackEnded: () => handleNext(),
      onPlaybackError: (message) => showToast(message),
      onPlaybackNotice: (message) => showToast(message),
    });
  }, [
    engine,
    currentTrack,
    settings,
    handleTogglePlay,
    handleNext,
    handlePrevious,
    handleSeek,
    rememberTracks,
    showToast,
  ]);

  const handleVolumeChange = useCallback(
    (v: number) => {
      setVolume(v);
      engine.setVolume(v);
    },
    [engine],
  );

  const handleToggleLike = useCallback(
    (trackId: string) => {
      setLikedIds((prev) => {
        const exists = prev.includes(trackId);
        showToast(exists ? 'Removed from Liked Songs' : 'Saved to Liked Songs');
        return exists ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
      });
    },
    [showToast],
  );

  const handleAddToQueue = useCallback(
    (track: Track) => {
      rememberTracks([track]);
      setQueue((prev) => [...prev, track]);
      showToast(`Added "${track.title}" to Up Next`);
    },
    [rememberTracks, showToast],
  );

  const handleReorderQueue = useCallback(
    (from: number, to: number) => {
      setQueue((prev) => reorderQueue(prev, from, to));
      if (from === currentQueueIndex) {
        setCurrentQueueIndex(to);
      } else if (from < currentQueueIndex && to >= currentQueueIndex) {
        setCurrentQueueIndex((idx) => idx - 1);
      } else if (from > currentQueueIndex && to <= currentQueueIndex) {
        setCurrentQueueIndex((idx) => idx + 1);
      }
    },
    [currentQueueIndex],
  );

  const handleRemoveFromQueue = useCallback(
    (idx: number) => {
      if (queue.length <= 1) return;
      const next = queue.filter((_, i) => i !== idx);
      setQueue(next);
      if (idx < currentQueueIndex) {
        setCurrentQueueIndex((i) => Math.max(0, i - 1));
      } else if (idx === currentQueueIndex) {
        const nextIdx = Math.min(idx, next.length - 1);
        startTrackAtIndex(next, nextIdx, isPlaying);
      }
    },
    [queue, currentQueueIndex, startTrackAtIndex, isPlaying],
  );

  // Playback tick loop + real SponsorBlock auto-skip
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!isPlaying || !currentTrack) return;
      const pos = engine.getPositionMs();
      const dur = engine.getDurationMs();
      setPositionMs(pos);
      if (dur > 0 && dur !== durationMs) {
        setDurationMs(dur);
      }

      if (settings.sponsorBlockEnabled && currentTrack.sponsorSegments) {
        const hit = findActiveSponsorSegment(
          currentTrack.sponsorSegments,
          pos,
          settings.sponsorBlockCategories,
        );
        if (hit) {
          const skipKey = `${currentTrack.id}-${hit.startMs}`;
          if (skippedSponsorRef.current !== skipKey) {
            skippedSponsorRef.current = skipKey;
            engine.seekTo(hit.endMs);
            setPositionMs(hit.endMs);
            showToast(`SponsorBlock skipped ${hit.label}`);
          }
        }
      }
    }, 200);

    return () => window.clearInterval(timer);
  }, [
    isPlaying,
    currentTrack,
    engine,
    durationMs,
    settings.sponsorBlockEnabled,
    settings.sponsorBlockCategories,
    showToast,
  ]);

  // Sync Windows Electron tray / taskbar / document.title & MediaSession
  useEffect(() => {
    if (!currentTrack) return;
    void desktopBridge.updatePlaybackState({
      title: currentTrack.title,
      artist: currentTrack.artist,
      isPlaying,
    });
  }, [currentTrack, isPlaying, desktopBridge]);

  // Subscribe to Electron window state, global media keys & live update download progress
  useEffect(() => {
    const unsubWin = desktopBridge.onWindowStateChange((state) => {
      setIsMaximized(state.isMaximized);
    });
    const unsubMedia = desktopBridge.onMediaCommand((cmd) => {
      if (cmd === 'toggle-play') handleTogglePlay();
      if (cmd === 'next') handleNext();
      if (cmd === 'previous') handlePrevious();
    });
    const unsubUpdate = desktopBridge.onUpdateStatus((evt) => {
      if (evt.state === 'downloading') {
        setUpdateState('downloading');
        setUpdatePercent(evt.percent ?? 0);
        setUpdateMessage(evt.message);
      } else if (evt.state === 'installing') {
        setUpdateState('installing');
        setUpdatePercent(100);
        setUpdateMessage(evt.message);
      } else if (evt.state === 'error') {
        setUpdateState('error');
        setUpdateMessage(evt.message);
        if (evt.message) showToast(evt.message);
      }
    });
    return () => {
      unsubWin();
      unsubMedia();
      unsubUpdate();
    };
  }, [desktopBridge, handleTogglePlay, handleNext, handlePrevious, showToast]);

  const handleCheckForUpdates = useCallback(
    async (silent = false) => {
      setUpdateState('checking');
      setUpdateMessage(undefined);
      const repoOverride = settings.updateRepo.trim() || undefined;
      const result = await desktopBridge.checkForUpdates(repoOverride);
      setUpdateInfo(result);
      setUpdateState(result.status);
      setUpdateMessage(result.message);
      if (result.status === 'available' && result.latestVersion) {
        showToast(`Cadence v${result.latestVersion} is available — click Update to install.`);
      } else if (!silent) {
        if (result.status === 'up-to-date') {
          showToast(`Cadence is up to date (v${result.currentVersion}).`);
        } else if (result.message) {
          showToast(result.message);
        }
      }
    },
    [desktopBridge, settings.updateRepo, showToast],
  );

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo) return;
    if (!isElectron || !updateInfo.asset) {
      if (updateInfo.releaseUrl) {
        await desktopBridge.openExternalUrl(updateInfo.releaseUrl);
      }
      if (!isElectron) {
        showToast('Opened GitHub Releases. Auto-install runs inside the Windows desktop app.');
      }
      return;
    }
    setUpdateState('downloading');
    setUpdatePercent(0);
    setUpdateMessage(`Downloading ${updateInfo.asset.name}...`);
    const res = await desktopBridge.downloadAndInstallUpdate(updateInfo.asset);
    if (!res.ok) {
      setUpdateState('error');
      setUpdateMessage(res.error || 'Failed to download update.');
      showToast(res.error || 'Update failed.');
    } else if (res.mode === 'portable') {
      setUpdateState('up-to-date');
      showToast('New portable update downloaded and revealed in Explorer.');
    } else {
      setUpdateState('installing');
      showToast('Launching installer to update Cadence automatically...');
    }
  }, [desktopBridge, isElectron, updateInfo, showToast]);

  // Read version & auto-check GitHub Releases once on launch
  useEffect(() => {
    if (autoCheckedUpdatesRef.current) return;
    autoCheckedUpdatesRef.current = true;
    void desktopBridge.getAppVersion().then((info) => {
      setAppVersion(info.version);
      if (settings.autoCheckUpdates) {
        void handleCheckForUpdates(true);
      }
    });
  }, [desktopBridge, settings.autoCheckUpdates, handleCheckForUpdates]);

  // Desktop keyboard shortcuts (Space play/pause, Ctrl+K search)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (
        !isInput &&
        e.code === 'Space' &&
        !showCreatePlaylist &&
        !showConnectModal &&
        !showSignInModal
      ) {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, showCreatePlaylist, showConnectModal, showSignInModal]);

  // Google / YouTube Music Account Sign-In handlers
  const handleVerifyCookieSignIn = useCallback(
    async (cookie: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await signInWithYtmCookie(cookie);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      setAuthSession(res.session);
      showToast(`Signed in to YouTube Music as ${res.session.accountName}`);
      void loadHomeFeed(null);
      void loadYtmLibrary();
      return { ok: true };
    },
    [loadHomeFeed, loadYtmLibrary, showToast],
  );

  const handleElectronGoogleSignIn = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const native = await desktopBridge.signInGoogleYtm();
    if (native.canceled || !native.cookie) {
      return { ok: false, error: 'Google sign-in window was closed before completing login.' };
    }
    return handleVerifyCookieSignIn(native.cookie);
  }, [desktopBridge, handleVerifyCookieSignIn]);

  const handleSignOut = useCallback(async () => {
    await signOutYtm();
    setAuthSession(EMPTY_SESSION);
    setYtmLibrarySections([]);
    showToast('Signed out of YouTube Music');
    void loadHomeFeed(null);
  }, [loadHomeFeed, showToast]);

  // Local audio file import (Electron native dialog OR browser file picker)
  const handleImportLocalClick = useCallback(async () => {
    if (isElectron) {
      const res = await desktopBridge.selectMusicFolder();
      if (!res.canceled && res.files.length > 0) {
        const imported: Track[] = res.files.map((f) => ({
          id: f.id,
          title: f.title,
          artist: f.artist,
          artistId: 'artist-local',
          album: f.album,
          albumId: 'album-local',
          durationMs: 210000,
          artworkUrl: '',
          accentColor: '#87EDFF',
          secondaryAccent: '#8C7AFF',
          moods: ['Focus'],
          year: 2026,
          bitrateKbps: 320,
          codec: f.fileName.toLowerCase().endsWith('.flac') ? 'FLAC' : 'MP3',
          lyrics: [],
          localFileUrl: f.fileUrl,
          isLocal: true,
          playsCount: 0,
        }));
        setLocalTracks((prev) => [...imported, ...prev]);
        showToast(`Imported ${imported.length} local Windows audio files`);
      }
      return;
    }
    localFileInputRef.current?.click();
  }, [isElectron, desktopBridge, showToast]);

  const handleBrowserFileSelected = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length === 0) return;
      const imported: Track[] = files.map((file, idx) => {
        const stem = file.name.replace(/\.[^.]+$/, '');
        const parts = stem.split(' - ');
        const artist = parts.length >= 2 ? parts[0].trim() : 'Local Audio';
        const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : stem;
        const ext = file.name.split('.').pop()?.toUpperCase();
        return {
          id: `local-${Date.now()}-${idx}`,
          title,
          artist,
          artistId: 'artist-local',
          album: 'Windows Local Files',
          albumId: 'album-local',
          durationMs: 210000,
          artworkUrl: '',
          accentColor: '#87EDFF',
          secondaryAccent: '#8C7AFF',
          moods: ['Focus'],
          year: 2026,
          bitrateKbps: 320,
          codec: ext === 'FLAC' ? 'FLAC' : ext === 'OPUS' ? 'Opus' : 'MP3',
          lyrics: [],
          localFileUrl: URL.createObjectURL(file),
          isLocal: true,
          playsCount: 0,
        };
      });
      setLocalTracks((prev) => [...imported, ...prev]);
      startTrackAtIndex([...imported, ...queue], 0, true);
      showToast(`Imported & playing ${imported[0].title}`);
      e.target.value = '';
    },
    [queue, startTrackAtIndex, showToast],
  );

  const handleSelectConnectDevice = useCallback(
    (deviceId: string) => {
      setActiveTargetDeviceId(deviceId);
      const picked = devices.find((d) => d.deviceId === deviceId);
      if (picked) {
        showToast(`Selected ${picked.deviceName}`);
      }
    },
    [devices, showToast],
  );

  const handleSendQueueToDevice = useCallback(
    (deviceId: string) => {
      const picked = remoteDevices.find((d) => d.deviceId === deviceId);
      const transferQueue = queue.filter((t) => !t.isLocal).slice(0, 50);
      if (transferQueue.length === 0) {
        showToast('Queue has no streamable YouTube Music tracks to hand off.');
        return;
      }
      const currentId = queue[currentQueueIndex]?.id;
      const safeIdx = Math.max(
        0,
        transferQueue.findIndex((t) => t.id === currentId),
      );
      const sent = connectClientRef.current?.sendHandoff(deviceId, {
        queue: transferQueue,
        queueIndex: safeIdx,
        positionMs,
        isPlaying,
        queueSourceLabel: settings.connectDeviceName || 'Cadence for Windows',
      });
      if (sent) {
        setActiveTargetDeviceId(deviceId);
        showToast(`Sent ${transferQueue.length}-track queue to ${picked?.deviceName || 'device'}`);
      } else {
        showToast('Not connected to Cadence Connect relay. Unable to send queue.');
      }
    },
    [remoteDevices, queue, currentQueueIndex, positionMs, isPlaying, settings.connectDeviceName, showToast],
  );

  const handleSendRemoteCommand = useCallback(
    (targetDeviceId: string, command: 'toggle_play' | 'next' | 'prev') => {
      const sent = connectClientRef.current?.sendRemoteCommand(targetDeviceId, command);
      if (!sent) {
        showToast('Not connected to Cadence Connect relay.');
      }
    },
    [showToast],
  );

  const handleCreatePlaylist = useCallback(
    (title: string, subtitle: string) => {
      const created: Playlist = {
        id: `pl-user-${Date.now()}`,
        title,
        subtitle,
        artworkUrl: currentTrack?.artworkUrl || '',
        accentColor: activeAccent,
        trackIds: currentTrack ? [currentTrack.id] : [],
        isUserCreated: true,
      };
      setPlaylists((prev) => [created, ...prev]);
      navigateTo('library', { type: 'playlist', id: created.id });
      showToast(`Created playlist "${title}"`);
    },
    [currentTrack, activeAccent, navigateTo, showToast],
  );

  const handleSearchSubmit = useCallback(() => {
    const trimmed = searchQuery.trim();
    if (trimmed) {
      setRecentSearches((prev) =>
        [trimmed, ...prev.filter((t) => t.toLowerCase() !== trimmed.toLowerCase())].slice(0, 6),
      );
    }
    navigateTo('search', null);
  }, [searchQuery, navigateTo]);

  const toggleRightPanel = useCallback((tab: PlayerSubTab) => {
    setRightPanelTab((prev) => (prev === tab ? null : tab));
  }, []);

  return (
    <div
      data-playing={isPlaying ? 'true' : 'false'}
      data-active-tab={currentEntry.tab}
      className="h-screen w-screen bg-black text-white flex flex-col overflow-hidden"
    >
      {/* Hidden browser file picker for local MP3/FLAC/WAV/OGG import */}
      <input
        ref={localFileInputRef}
        type="file"
        accept="audio/*"
        multiple
        onChange={handleBrowserFileSelected}
        className="hidden"
        aria-hidden="true"
      />

      {/* Persistent YouTube Music IFrame Audio/Video Engine Host (kept on-screen per upstream v14 so playback is never throttled) */}
      <div
        className={
          showVideoPreview
            ? 'fixed bottom-[94px] right-4 z-40 w-[340px] aspect-video rounded-xl overflow-hidden bg-black border border-white/15 shadow-2xl'
            : 'fixed bottom-0 right-0 w-[12px] h-[12px] opacity-[0.01] pointer-events-none overflow-hidden'
        }
      >
        {showVideoPreview && (
          <button
            type="button"
            onClick={() => setShowVideoPreview(false)}
            aria-label="Hide Music Video"
            className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <div id="cadence-yt-player-host" className="w-full h-full" />
      </div>

      {/* Upstream v4 Ambient Screen Edge-Lighting viewport halo */}
      <AmbientEdgeLighting
        enabled={settings.ambientEdgeLightingEnabled}
        isPlaying={isPlaying}
        intensity={settings.ambientEdgeLightingIntensity}
        primaryColor={activeAccent}
        secondaryColor={currentTrack?.secondaryAccent || '#87EDFF'}
      />

      {/* Custom Windows 11 Electron TitleBar */}
      <TitleBar
        activeTab={currentEntry.tab}
        canGoBack={navState.index > 0}
        canGoForward={navState.index < navState.entries.length - 1}
        onBack={goBack}
        onForward={goForward}
        onSelectTab={(tab) => navigateTo(tab, null)}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        quickTracks={searchResults.tracks}
        quickAlbums={searchResults.albums}
        isSearchingQuick={searchLoading}
        showDropdown={showSearchDropdown}
        onShowDropdownChange={setShowSearchDropdown}
        onPlayTrack={(t) => handlePlayTrack(t, searchResults.tracks)}
        onOpenAlbum={(id) => navigateTo('search', { type: 'album', id })}
        authSession={authSession}
        onOpenSignIn={() => setShowSignInModal(true)}
        updateState={updateState}
        updateInfo={updateInfo}
        updatePercent={updatePercent}
        onTriggerUpdate={() => void handleInstallUpdate()}
        isMaximized={isMaximized}
        onMinimize={() => {
          void desktopBridge.minimize();
          if (!isElectron) showToast('Minimize triggers native Windows Electron window minimize');
        }}
        onToggleMaximize={() => {
          void desktopBridge.toggleMaximize().then((max) => setIsMaximized(max));
        }}
        onClose={() => {
          void desktopBridge.close();
          if (!isElectron) showToast('Close minimizes Cadence to the Windows system tray in Electron');
        }}
        searchInputRef={searchInputRef}
      />

      {/* 3-Region Desktop Workspace */}
      <div className="flex-1 min-h-0 flex gap-2 px-2 pb-2 overflow-hidden">
        <Sidebar
          activeTab={currentEntry.tab}
          activeDetail={currentEntry.detail}
          onSelectTab={(tab) => navigateTo(tab, null)}
          onOpenDetail={(route) => navigateTo(currentEntry.tab, route)}
          playlists={playlists}
          likedCount={likedIds.length}
          localCount={localTracks.length}
          authSession={authSession}
          onOpenSignIn={() => setShowSignInModal(true)}
          onOpenCreatePlaylist={() => setShowCreatePlaylist(true)}
          onImportLocalClick={() => void handleImportLocalClick()}
        />

        {/* Center Main Content Panel */}
        <main
          aria-label="Main Content"
          className="flex-1 min-w-0 min-h-0 rounded-xl bg-[#121216] border border-white/[0.06] overflow-y-auto"
        >
          {currentEntry.detail ? (
            <DetailView
              route={currentEntry.detail}
              knownTracks={allLibraryTracks}
              userPlaylists={playlists}
              likedTrackIds={likedSet}
              currentTrackId={currentTrack?.id ?? null}
              onBack={goBack}
              onPlayTrack={handlePlayTrack}
              onPlayAll={handlePlayAll}
              onAddToQueue={handleAddToQueue}
              onToggleLike={handleToggleLike}
              onOpenDetail={(route) => navigateTo(currentEntry.tab, route)}
            />
          ) : currentEntry.tab === 'home' ? (
            <HomeView
              sections={homeSections}
              chips={homeChips}
              activeChipParams={activeHomeChip}
              isLoading={homeLoading}
              error={homeError}
              onSelectChip={(params) => {
                setActiveHomeChip(params);
                void loadHomeFeed(params);
              }}
              onRetry={() => void loadHomeFeed(activeHomeChip)}
              localTracks={localTracks}
              currentTrackId={currentTrack?.id ?? null}
              isPlaying={isPlaying}
              accountName={authSession.isSignedIn ? authSession.accountName : null}
              onPlayTrack={handlePlayTrack}
              onAddToQueue={handleAddToQueue}
              onOpenDetail={(route) => navigateTo('home', route)}
              onImportLocalClick={() => void handleImportLocalClick()}
            />
          ) : currentEntry.tab === 'explore' ? (
            <ExploreView
              sections={exploreSections}
              isLoading={exploreLoading}
              error={exploreError}
              onRetry={() => void loadExploreFeed()}
              likedTrackIds={likedSet}
              currentTrackId={currentTrack?.id ?? null}
              onPlayTrack={handlePlayTrack}
              onAddToQueue={handleAddToQueue}
              onToggleLike={handleToggleLike}
              onOpenDetail={(route) => navigateTo('explore', route)}
              onQuickSearch={(term) => {
                setSearchQuery(term);
                navigateTo('search', null);
              }}
            />
          ) : currentEntry.tab === 'search' ? (
            <SearchView
              query={searchQuery}
              filter={searchFilter}
              onFilterChange={setSearchFilter}
              onQueryChange={setSearchQuery}
              results={searchResults}
              isLoading={searchLoading}
              recentSearches={recentSearches}
              onPlayTrack={handlePlayTrack}
              onAddToQueue={handleAddToQueue}
              onOpenDetail={(route) => navigateTo('search', route)}
            />
          ) : currentEntry.tab === 'library' ? (
            <LibraryView
              tracks={allLibraryTracks}
              playlists={playlists}
              likedTrackIds={likedSet}
              currentTrackId={currentTrack?.id ?? null}
              authSession={authSession}
              ytmLibrarySections={ytmLibrarySections}
              isLoadingYtmLibrary={ytmLibraryLoading}
              onOpenSignIn={() => setShowSignInModal(true)}
              onPlayTrack={handlePlayTrack}
              onToggleLike={handleToggleLike}
              onAddToQueue={handleAddToQueue}
              onOpenDetail={(route) => navigateTo('library', route)}
              onOpenCreatePlaylist={() => setShowCreatePlaylist(true)}
              onImportLocalClick={() => void handleImportLocalClick()}
            />
          ) : currentEntry.tab === 'stats' ? (
            <StatsView
              sessions={sessions}
              tracks={allLibraryTracks}
              onPlayTrack={(t) => handlePlayTrack(t)}
            />
          ) : (
            <SettingsView
              settings={settings}
              isElectron={isElectron}
              appVersion={appVersion}
              updateState={updateState}
              updateInfo={updateInfo}
              updatePercent={updatePercent}
              updateMessage={updateMessage}
              onCheckForUpdates={() => void handleCheckForUpdates(false)}
              onInstallUpdate={() => void handleInstallUpdate()}
              onOpenExternalUrl={(url) => void desktopBridge.openExternalUrl(url)}
              authSession={authSession}
              onOpenSignIn={() => setShowSignInModal(true)}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onResetSettings={() => {
                setSettings(DEFAULT_SETTINGS);
                showToast('Restored default Cadence audio and desktop settings');
              }}
              onReplayIntro={() => setShowIntro(true)}
            />
          )}
        </main>

        {/* Toggleable Right Side Panel */}
        {rightPanelTab && (
          <RightSidePanel
            activeTab={rightPanelTab}
            onSelectTab={setRightPanelTab}
            onClose={() => setRightPanelTab(null)}
            onOpenStage={() => setShowStageMode(true)}
            currentTrack={currentTrack}
            queue={queue}
            currentQueueIndex={currentQueueIndex}
            relatedTracks={relatedTracks}
            isPlaying={isPlaying}
            positionMs={positionMs}
            settings={settings}
            engine={engine}
            activeAccent={activeAccent}
            isStageOpen={showStageMode}
            lyricsLoading={isLyricsLoading}
            lyricsSource={currentLyricsSource}
            showVideoPreview={showVideoPreview}
            onToggleVideoPreview={() => setShowVideoPreview((v) => !v)}
            onPlayTrack={(t) => handlePlayTrack(t)}
            onPlayQueueIndex={(idx) => startTrackAtIndex(queue, idx, true)}
            onReorderQueue={handleReorderQueue}
            onRemoveFromQueue={handleRemoveFromQueue}
            onAddToQueue={handleAddToQueue}
            onSeek={handleSeek}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          />
        )}
      </div>

      {/* Fixed Bottom Playback Bar */}
      <BottomPlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        positionMs={positionMs}
        durationMs={durationMs}
        volume={volume}
        shuffle={shuffle}
        repeatMode={repeatMode}
        isLiked={currentTrack ? likedSet.has(currentTrack.id) : false}
        rightPanelTab={rightPanelTab}
        connectedDevicesCount={devices.filter((d) => d.isOnline).length}
        activeAccent={activeAccent}
        sponsorBlockEnabled={settings.sponsorBlockEnabled}
        sponsorBlockCategories={settings.sponsorBlockCategories}
        onTogglePlay={handleTogglePlay}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeatMode((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onToggleLike={() => currentTrack && handleToggleLike(currentTrack.id)}
        onToggleRightPanel={toggleRightPanel}
        onOpenStage={() => setShowStageMode(true)}
        onOpenConnect={() => setShowConnectModal(true)}
        onOpenEqSettings={() => navigateTo('settings', null)}
      />

      {/* Fullscreen Kinetic Stage Overlay */}
      {showStageMode && (
        <KineticStageModal
          track={currentTrack}
          isPlaying={isPlaying}
          positionMs={positionMs}
          durationMs={durationMs}
          settings={settings}
          engine={engine}
          onClose={() => setShowStageMode(false)}
          onTogglePlay={handleTogglePlay}
          onPrevious={handlePrevious}
          onNext={handleNext}
          onSeek={handleSeek}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        />
      )}

      {/* Google & YouTube Music Sign-In Modal */}
      {showSignInModal && (
        <GoogleSignInModal
          isElectron={isElectron}
          session={authSession}
          onElectronGoogleSignIn={handleElectronGoogleSignIn}
          onSubmitCookie={handleVerifyCookieSignIn}
          onSignOut={handleSignOut}
          onClose={() => setShowSignInModal(false)}
        />
      )}

      {/* Cadence Connect Devices Sheet */}
      {showConnectModal && (
        <ConnectModal
          devices={devices}
          status={connectStatus}
          errorMessage={connectError}
          relayUrl={settings.connectRelayUrl}
          roomFingerprint={connectRoomKey}
          roomIdentityLabel={
            settings.connectRoomCode.trim()
              ? `Room Code "${settings.connectRoomCode.trim()}"`
              : authSession.connectIdentityLabel || ''
          }
          roomCode={settings.connectRoomCode}
          isSignedIn={authSession.isSignedIn}
          queueCount={queue.filter((t) => !t.isLocal).length}
          activeTargetDeviceId={activeTargetDeviceId}
          onSelectDevice={handleSelectConnectDevice}
          onSendQueue={handleSendQueueToDevice}
          onSendRemoteCommand={handleSendRemoteCommand}
          onApplyRoomCode={(code) =>
            setSettings((prev) => ({ ...prev, connectRoomCode: code }))
          }
          onOpenSignIn={() => {
            setShowConnectModal(false);
            setShowSignInModal(true);
          }}
          onClose={() => setShowConnectModal(false)}
        />
      )}

      {/* Create Playlist Dialog */}
      {showCreatePlaylist && (
        <CreatePlaylistModal
          onCreate={handleCreatePlaylist}
          onClose={() => setShowCreatePlaylist(false)}
        />
      )}

      {/* Cold-Start Cadence Intro Animation */}
      {showIntro && <CadenceIntroOverlay onFinish={() => setShowIntro(false)} />}

      {/* Subtle Bottom-Right Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 right-5 z-40 px-4 py-2.5 rounded-xl bg-[#1C1C24] border border-white/15 text-xs font-medium text-white shadow-2xl"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

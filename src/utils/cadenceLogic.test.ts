import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeListeningStats,
  createInitialNavState,
  filterTracksByMood,
  findActiveSponsorSegment,
  formatMs,
  getActiveLyricIndex,
  getActiveWordIndex,
  getNextStageScene,
  getNextTrackIndex,
  isEmbedDisabledError,
  navBack,
  navForward,
  normalizeConnectRelayUrl,
  normalizeConnectTrack,
  parseLrc,
  pickAlternatePlayableTrack,
  pushNavEntry,
  reorderQueue,
  sanitizeSavedPlaybackState,
  searchCatalog,
  serializeConnectTrack,
  STAGE_SCENES,
} from './cadenceLogic';
import {
  cleanGooglevideoUrl,
  clearResolvedAudioStream,
  computeConnectAccountKey,
  computeSapisidHash,
  extractSapisid,
  getCachedResolvedAudioStream,
  isAllowedAudioProxyUrl,
  pickBestAudioFormat,
  registerResolvedAudioStream,
  sanitizeRemoteResolverConfig,
} from '../../server/ytmService';
import {
  compareVersions,
  isAllowedGithubDownloadUrl,
  isSafeInstallerFilename,
  isValidGithubRepo,
  parseGithubReleasePayload,
  pickWindowsReleaseAsset,
} from './updateLogic';
import { ALBUMS, ARTISTS, INITIAL_PLAYLISTS, INITIAL_SESSIONS, TRACKS } from '../data/catalog';

test('formatMs formats timestamps with padded seconds and handles edge cases', () => {
  assert.equal(formatMs(0), '0:00');
  assert.equal(formatMs(65_400), '1:05');
  assert.equal(formatMs(214_000), '3:34');
  assert.equal(formatMs(-500), '0:00');
});

test('parseLrc parses standard and word-level karaoke LRC tags', () => {
  const sample = `
[00:05.50]<00:05.50>Violet <00:06.10>light <00:06.80>fractures
[00:12.00]Hold the frequency steady
`;
  const lines = parseLrc(sample);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].startMs, 5500);
  assert.equal(lines[0].endMs, 12000);
  assert.equal(lines[0].text, 'Violet light fractures');
  assert.equal(lines[0].words?.length, 3);
  assert.equal(lines[0].words?.[1].startMs, 6100);
  assert.equal(lines[0].words?.[1].endMs, 6800);
  assert.equal(lines[1].startMs, 12000);
  assert.equal(lines[1].text, 'Hold the frequency steady');
});

test('getActiveLyricIndex and getActiveWordIndex track playback position accurately', () => {
  const lines = TRACKS[0].lyrics;
  assert.equal(getActiveLyricIndex(lines, 0), 0);
  assert.equal(getActiveLyricIndex(lines, 8000), 1);
  assert.equal(getActiveLyricIndex(lines, 15000), 2);

  const line = lines[1];
  const wordIdx = getActiveWordIndex(line, line.startMs + 100);
  assert.equal(wordIdx, 0);
  const lastWord = line.words![line.words!.length - 1];
  assert.equal(getActiveWordIndex(line, lastWord.startMs + 10), line.words!.length - 1);
});

test('findActiveSponsorSegment detects enabled categories and ignores disabled ones', () => {
  const segments = TRACKS[0].sponsorSegments;
  const hit = findActiveSponsorSegment(segments, 2000, ['intro', 'sponsor']);
  assert.ok(hit);
  assert.equal(hit.category, 'intro');
  assert.equal(hit.endMs, 6500);

  const ignored = findActiveSponsorSegment(segments, 2000, ['sponsor']);
  assert.equal(ignored, null);

  const outside = findActiveSponsorSegment(segments, 12000, ['intro', 'outro']);
  assert.equal(outside, null);
});

test('searchCatalog respects filter tabs and matches titles, artists, and albums', () => {
  const allNocturne = searchCatalog('Nocturne', 'all', TRACKS, ALBUMS, ARTISTS, INITIAL_PLAYLISTS);
  assert.equal(allNocturne.tracks.length, 2);
  assert.equal(allNocturne.albums.length, 1);

  const songsOnly = searchCatalog('Nocturne', 'songs', TRACKS, ALBUMS, ARTISTS, INITIAL_PLAYLISTS);
  assert.equal(songsOnly.tracks.length, 2);
  assert.equal(songsOnly.albums.length, 0);

  const empty = searchCatalog('   ', 'all', TRACKS, ALBUMS, ARTISTS, INITIAL_PLAYLISTS);
  assert.equal(empty.tracks.length, 0);
});

test('filterTracksByMood filters catalog accurately', () => {
  assert.equal(filterTracksByMood(TRACKS, 'All').length, TRACKS.length);
  const workout = filterTracksByMood(TRACKS, 'Workout');
  assert.ok(workout.length >= 2);
  assert.ok(workout.every((t) => t.moods.includes('Workout')));
});

test('reorderQueue and getNextTrackIndex handle repeat and shuffle modes deterministically', () => {
  assert.deepEqual(reorderQueue(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorderQueue(['a', 'b'], 1, 0), ['b', 'a']);

  assert.equal(getNextTrackIndex(0, 3, 'off', false), 1);
  assert.equal(getNextTrackIndex(2, 3, 'off', false), -1);
  assert.equal(getNextTrackIndex(2, 3, 'all', false), 0);
  assert.equal(getNextTrackIndex(1, 3, 'one', false), 1);
  assert.equal(getNextTrackIndex(1, 3, 'all', true, () => 0.4), 2);
});

test('computeListeningStats aggregates play counts, top artists, and peak hour', () => {
  const stats = computeListeningStats(INITIAL_SESSIONS, TRACKS);
  assert.equal(stats.totalTracksPlayed, INITIAL_SESSIONS.length);
  assert.ok(stats.totalMs > 2_000_000);
  assert.ok(stats.estimatedDataMb > 40);
  assert.equal(stats.hourlyDistribution.length, 24);
  assert.equal(stats.peakHour, 22);
  assert.equal(stats.topArtists[0].artistId, 'artist-haruka');
  assert.equal(stats.topTracks[0].trackId, 'track-shibuya-rain');
});

test('atomic navigation history never drifts when clicking the active tab repeatedly', () => {
  let nav = createInitialNavState();
  // Clicking Home repeatedly must not increment index out of bounds
  nav = pushNavEntry(nav, 'home', null);
  nav = pushNavEntry(nav, 'home', null);
  assert.equal(nav.entries.length, 1);
  assert.equal(nav.index, 0);

  nav = pushNavEntry(nav, 'explore', null);
  nav = pushNavEntry(nav, 'search', null);
  nav = pushNavEntry(nav, 'search', { type: 'album', id: 'MPREb_test123' });
  assert.equal(nav.entries.length, 4);
  assert.equal(nav.index, 3);

  nav = navBack(nav);
  assert.equal(nav.entries[nav.index].tab, 'search');
  assert.equal(nav.entries[nav.index].detail, null);

  nav = navBack(nav);
  assert.equal(nav.entries[nav.index].tab, 'explore');

  nav = navForward(nav);
  assert.equal(nav.entries[nav.index].tab, 'search');

  // Navigating to a new tab after going back truncates forward history cleanly
  nav = pushNavEntry(nav, 'settings', null);
  assert.equal(nav.entries[nav.index].tab, 'settings');
  assert.equal(nav.index, nav.entries.length - 1);
});

test('extractSapisid and computeSapisidHash parse YouTube Music cookies accurately', () => {
  const cookie = 'SID=abc; __Secure-3PAPISID=xyz123/testHash; PREF=tz=UTC';
  const sapisid = extractSapisid(cookie);
  assert.equal(sapisid, 'xyz123/testHash');

  const header = computeSapisidHash(sapisid!, 'https://music.youtube.com');
  assert.match(header, /^SAPISIDHASH \d+_[a-f0-9]{40}$/);
  assert.equal(extractSapisid('PREF=tz=UTC'), '');
});

test('sanitizeSavedPlaybackState validates restored queue, clamps bounds, and drops local blob tracks', () => {
  assert.equal(sanitizeSavedPlaybackState(null), null);
  assert.equal(sanitizeSavedPlaybackState({ queue: [] }), null);

  const restored = sanitizeSavedPlaybackState({
    queue: [TRACKS[0], { ...TRACKS[1], isLocal: true }, TRACKS[2]],
    queueIndex: 99,
    positionMs: 999_999,
    durationMs: 180_000,
    repeatMode: 'one',
    shuffle: true,
    volume: 1.8,
  });
  assert.ok(restored);
  assert.equal(restored.queue.length, 2);
  assert.equal(restored.queueIndex, 1);
  assert.equal(restored.positionMs, 180_000);
  assert.equal(restored.repeatMode, 'one');
  assert.equal(restored.shuffle, true);
  assert.equal(restored.volume, 1);
});

test('getNextStageScene cycles through all upstream Stage backdrops cleanly', () => {
  assert.equal(getNextStageScene(STAGE_SCENES[0]), STAGE_SCENES[1]);
  assert.equal(getNextStageScene(STAGE_SCENES[STAGE_SCENES.length - 1]), STAGE_SCENES[0]);
});

test('computeConnectAccountKey produces deterministic 32-char lowercase SHA-256 hex matching upstream', () => {
  const keyA = computeConnectAccountKey('  User@Example.COM ');
  const keyB = computeConnectAccountKey('user@example.com');
  assert.equal(keyA, keyB);
  assert.match(keyA, /^[a-f0-9]{32}$/);
  assert.equal(computeConnectAccountKey('   '), '');
});

test('isAllowedAudioProxyUrl permits only HTTPS *.googlevideo.com streams', () => {
  assert.equal(isAllowedAudioProxyUrl('https://rr1---sn-abc.googlevideo.com/videoplayback?id=1'), true);
  assert.equal(isAllowedAudioProxyUrl('http://rr1---sn-abc.googlevideo.com/videoplayback?id=1'), false);
  assert.equal(isAllowedAudioProxyUrl('https://googlevideo.com/videoplayback'), false);
  assert.equal(isAllowedAudioProxyUrl('https://127.0.0.1:3000/api/health'), false);
  assert.equal(isAllowedAudioProxyUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedAudioProxyUrl('https://evil.example.com/audio.mp4'), false);
  assert.equal(isAllowedAudioProxyUrl('not-a-url'), false);
});

test('normalizeConnectRelayUrl validates and upgrades relay schemes safely', () => {
  assert.equal(
    normalizeConnectRelayUrl('https://cadence-connect.sidhparikh.workers.dev/'),
    'wss://cadence-connect.sidhparikh.workers.dev',
  );
  assert.equal(
    normalizeConnectRelayUrl('http://localhost:8787'),
    'ws://localhost:8787',
  );
  assert.equal(normalizeConnectRelayUrl('javascript:alert(1)'), null);
  assert.equal(normalizeConnectRelayUrl('data:text/plain,hi'), null);
});

test('normalizeConnectTrack and serializeConnectTrack interoperate with Mac/iOS/Android schemas', () => {
  const fromApple = normalizeConnectTrack({
    id: 'fRyhqobl0sk',
    title: 'All I Want for Christmas Is You',
    artists: ['Mariah Carey', 'Guest'],
    durationSeconds: 241,
    thumbnailUrl: 'https://lh3.googleusercontent.com/example',
  });
  assert.ok(fromApple);
  assert.equal(fromApple.artist, 'Mariah Carey, Guest');
  assert.equal(fromApple.durationMs, 241_000);
  assert.equal(fromApple.artworkUrl, 'https://lh3.googleusercontent.com/example');

  const outgoing = serializeConnectTrack(fromApple);
  assert.deepEqual(outgoing.artists, ['Mariah Carey', 'Guest']);
  assert.equal(outgoing.durationSeconds, 241);
  assert.equal(outgoing.thumbnailUrl, 'https://lh3.googleusercontent.com/example');
  assert.equal(outgoing.isVideo, false);
});

test('updateLogic validates GitHub repo slugs, download hosts, and installer filenames', () => {
  assert.equal(isValidGithubRepo('avacado-a/cadence-electron'), true);
  assert.equal(isValidGithubRepo('bad/../repo'), false);
  assert.equal(isValidGithubRepo('https://github.com/a/b'), false);

  assert.equal(
    isAllowedGithubDownloadUrl('https://github.com/avacado-a/cadence-electron/releases/download/v1.0.15/Cadence-Setup-1.0.15-x64.exe'),
    true,
  );
  assert.equal(
    isAllowedGithubDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/123'),
    true,
  );
  assert.equal(isAllowedGithubDownloadUrl('http://github.com/a/b/c.exe'), false);
  assert.equal(isAllowedGithubDownloadUrl('https://evil.example.com/Cadence-Setup-1.0.15-x64.exe'), false);

  assert.equal(isSafeInstallerFilename('Cadence-Setup-1.0.15-x64.exe'), true);
  assert.equal(isSafeInstallerFilename('Cadence-Portable-1.0.15-build.12-x64.exe'), true);
  assert.equal(isSafeInstallerFilename('../Cadence-Setup-1.0.15-x64.exe'), false);
  assert.equal(isSafeInstallerFilename('malware.exe'), false);
});

test('compareVersions handles release and CI build prerelease tags accurately', () => {
  assert.equal(compareVersions('v1.0.15', '1.0.14'), 1);
  assert.equal(compareVersions('1.0.14', '1.0.14'), 0);
  assert.equal(compareVersions('1.0.14-build.12', '1.0.14-build.9'), 1);
  assert.equal(compareVersions('1.0.14', '1.0.14-build.9'), 1);
  assert.equal(compareVersions('1.0.13', '1.0.14'), -1);
});

test('pickWindowsReleaseAsset and parseGithubReleasePayload select the Setup installer and detect updates', () => {
  const rawAssets = [
    {
      name: 'Cadence-Portable-1.0.15-x64.exe',
      browser_download_url: 'https://github.com/avacado-a/cadence-electron/releases/download/v1.0.15/Cadence-Portable-1.0.15-x64.exe',
      size: 95_000_000,
    },
    {
      name: 'Cadence-Setup-1.0.15-x64.exe',
      browser_download_url: 'https://github.com/avacado-a/cadence-electron/releases/download/v1.0.15/Cadence-Setup-1.0.15-x64.exe',
      size: 98_000_000,
      digest: `sha256:${'a'.repeat(64)}`,
    },
  ];

  const picked = pickWindowsReleaseAsset(rawAssets, false);
  assert.ok(picked);
  assert.equal(picked.kind, 'installer');
  assert.equal(picked.sha256, 'a'.repeat(64));

  const parsed = parseGithubReleasePayload('1.0.14', 'avacado-a/cadence-electron', {
    tag_name: 'v1.0.15',
    name: 'Cadence v1.0.15',
    html_url: 'https://github.com/avacado-a/cadence-electron/releases/tag/v1.0.15',
    body: 'Bug fixes and improvements',
    assets: rawAssets,
  });
  assert.equal(parsed.status, 'available');
  assert.equal(parsed.latestVersion, '1.0.15');
  assert.equal(parsed.asset?.name, 'Cadence-Setup-1.0.15-x64.exe');

  const upToDate = parseGithubReleasePayload('1.0.15', 'avacado-a/cadence-electron', {
    tag_name: 'v1.0.15',
    assets: rawAssets,
  });
  assert.equal(upToDate.status, 'up-to-date');
});

test('cleanGooglevideoUrl strips range params and rejects ads or untrusted hosts', () => {
  const cleaned = cleanGooglevideoUrl(
    'https://rr2---sn-abc.googlevideo.com/videoplayback?itag=18&clen=4321000&range=0-999&rn=3&rbuf=0&mime=video%2Fmp4',
  );
  assert.ok(cleaned);
  assert.equal(cleaned.itag, 18);
  assert.equal(cleaned.contentLength, 4321000);
  assert.equal(cleaned.mimeType, 'video/mp4');
  assert.ok(!cleaned.url.includes('range='));
  assert.ok(!cleaned.url.includes('rn='));
  assert.ok(!cleaned.url.includes('rbuf='));

  assert.equal(
    cleanGooglevideoUrl('https://rr2---sn-abc.googlevideo.com/videoplayback?itag=140&adformat=15_1'),
    null,
  );
  assert.equal(cleanGooglevideoUrl('https://evil.example.com/videoplayback?itag=140'), null);
  assert.equal(cleanGooglevideoUrl('http://rr2---sn-abc.googlevideo.com/videoplayback?itag=140'), null);
});

test('sanitizeRemoteResolverConfig parses upstream worker payload and rejects unsafe templates', () => {
  const cfg = sanitizeRemoteResolverConfig({
    config: {
      playbackMode: 'webview',
      webViewPlayerUrlTemplate: 'https://www.youtube.com/watch?v={videoId}',
      webViewTimeoutSec: 99,
      clients: [
        {
          tag: 'ANDROID_VR',
          clientName: 'ANDROID_VR',
          clientVersion: '1.60.19',
          clientIdHeader: '28',
          userAgent: 'TestUA',
          useAuth: false,
        },
        { tag: 'BROKEN_ENTRY' },
      ],
    },
  });
  assert.equal(cfg.playbackMode, 'webview');
  assert.equal(cfg.webViewPlayerUrlTemplate, 'https://www.youtube.com/watch?v={videoId}');
  assert.equal(cfg.webViewTimeoutSec, 25);
  assert.equal(cfg.clients?.length, 1);

  const unsafe = sanitizeRemoteResolverConfig({
    config: {
      playbackMode: 'webview',
      webViewPlayerUrlTemplate: 'https://evil.example.com/watch?v={videoId}',
    },
  });
  assert.equal(unsafe.webViewPlayerUrlTemplate, 'https://www.youtube.com/watch?v={videoId}');
});

test('pickBestAudioFormat prefers audio/mp4, then audio/webm, then progressive itag 18 MP4', () => {
  const prog = [
    {
      itag: 18,
      mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
      bitrate: 500000,
      contentLength: '3500000',
      url: 'https://rr1---sn-abc.googlevideo.com/videoplayback?itag=18',
    },
  ];
  const adaptive = [
    {
      itag: 251,
      mimeType: 'audio/webm; codecs="opus"',
      bitrate: 160000,
      url: 'https://rr1---sn-abc.googlevideo.com/videoplayback?itag=251',
    },
    {
      itag: 140,
      mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      bitrate: 128000,
      url: 'https://rr1---sn-abc.googlevideo.com/videoplayback?itag=140',
    },
  ];

  assert.equal(pickBestAudioFormat(adaptive, prog)?.mimeType.includes('audio/mp4'), true);
  assert.equal(pickBestAudioFormat([adaptive[0]], prog)?.mimeType.includes('audio/webm'), true);
  assert.equal(pickBestAudioFormat([], prog)?.mimeType.includes('video/mp4'), true);
  assert.equal(
    pickBestAudioFormat(
      [{ itag: 140, mimeType: 'audio/mp4', signatureCipher: 's=abc' }],
      [],
    ),
    null,
  );
});

test('registerResolvedAudioStream stores and clears webview-captured streams securely', () => {
  const vid = 'AbCdEf12345';
  assert.equal(
    registerResolvedAudioStream({
      videoId: vid,
      url: 'https://evil.example.com/videoplayback',
      mimeType: 'video/mp4',
      bitrate: 96000,
      contentLength: 1000,
      sourceClient: 'WEBVIEW',
      userAgent: 'TestUA',
      expiresAtMs: Date.now() + 60_000,
    }),
    false,
  );

  assert.equal(
    registerResolvedAudioStream({
      videoId: vid,
      url: 'https://rr3---sn-abc.googlevideo.com/videoplayback?itag=18',
      mimeType: 'video/mp4',
      bitrate: 96000,
      contentLength: 1000,
      sourceClient: 'WEBVIEW',
      userAgent: 'TestUA',
      expiresAtMs: Date.now() + 60_000,
    }),
    true,
  );
  assert.equal(getCachedResolvedAudioStream(vid)?.sourceClient, 'WEBVIEW');
  clearResolvedAudioStream(vid);
  assert.equal(getCachedResolvedAudioStream(vid), null);
});

test('isEmbedDisabledError and pickAlternatePlayableTrack choose closest audio/lyric upload', () => {
  assert.equal(isEmbedDisabledError(101), true);
  assert.equal(isEmbedDisabledError(150), true);
  assert.equal(isEmbedDisabledError(100), false);

  const target = {
    id: 'origVid1234',
    title: "Choosin' Texas",
    artist: 'Ella Langley',
    durationMs: 220_000,
  };
  const candidates = [
    { ...TRACKS[0], id: 'origVid1234', title: "Choosin' Texas", artist: 'Ella Langley', durationMs: 220_000 },
    { ...TRACKS[0], id: 'karaoke1234', title: "Choosin' Texas (Karaoke Version)", artist: 'Karaoke Band', durationMs: 220_000 },
    { ...TRACKS[0], id: 'altLyric123', title: "Choosin' Texas (Lyrics)", artist: 'Ella Langley', durationMs: 221_000 },
    { ...TRACKS[0], id: 'liveVid1234', title: "Choosin' Texas (Live)", artist: 'Ella Langley', durationMs: 240_000 },
  ];

  const picked = pickAlternatePlayableTrack(target, candidates, new Set(['origVid1234']));
  assert.equal(picked?.id, 'altLyric123');
});

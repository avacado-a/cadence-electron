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
  navBack,
  navForward,
  parseLrc,
  pushNavEntry,
  reorderQueue,
  sanitizeSavedPlaybackState,
  searchCatalog,
  STAGE_SCENES,
} from './cadenceLogic';
import { computeSapisidHash, extractSapisid } from '../../server/ytmService';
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

// @vitest-environment happy-dom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StoryboardVersionComparison } from '@/components/storyboard/StoryboardVersionComparison';
import { StoryboardSourceChanges } from '@/components/storyboard/StoryboardSourceChanges';
import { StoryboardMontageNotes } from '@/components/storyboard/StoryboardMontageNotes';
import type { StoryboardExportNote, VideoLibraryAsset } from '@/services/videoLibraryService';

const notesMock = vi.hoisted(() => vi.fn<() => Promise<StoryboardExportNote[]>>());
const resolveNoteMock = vi.hoisted(() => vi.fn());
const addNoteMock = vi.hoisted(() => vi.fn(async (_owner: string, exportId: string, positionMs: number, body: string, id: string) => ({
  id, export_id: exportId, position_ms: positionMs, body, resolved: false,
})));
const copyTimesMock = vi.hoisted(() => vi.fn<() => Promise<Map<string, number[]>>>());
const downloadMontageMock = vi.hoisted(() => vi.fn());
const fetchVersionMock = vi.hoisted(() => vi.fn());
const assignSceneMock = vi.hoisted(() => vi.fn());
const sceneTimingMock = vi.hoisted(() => vi.fn(async () => new Map<number, { start: number; duration: number }>()));

vi.mock('@/services/videoLibraryService', () => ({
  getPrivateVideoPlaybackUrl: vi.fn(),
  fetchStoryboardExportNotes: notesMock,
  setStoryboardExportNoteResolved: resolveNoteMock,
  addStoryboardExportNote: addNoteMock,
  fetchStoryboardNoteCopyTimes: copyTimesMock,
  downloadStoryboardMontage: downloadMontageMock,
  fetchStoryboardVersion: fetchVersionMock,
  assignStoryboardNoteScene: assignSceneMock,
  storyboardNoteLimit: 500,
}));

vi.mock('@/components/storyboard/montageBackup', () => ({
  readMontageBackup: vi.fn(async () => ({ manifest: { owner: 'owner' }, media: new Map() })),
}));

const compareMock = vi.hoisted(() => vi.fn());
vi.mock('@/components/storyboard/compareStoryboardSnapshots', async importOriginal => ({
  ...await importOriginal<typeof import('@/components/storyboard/compareStoryboardSnapshots')>(),
  compareStoryboardSnapshots: compareMock,
  sceneTiming: sceneTimingMock,
  proposeStoryboardNoteTime: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function buildPair(withRightBackup = true): [VideoLibraryAsset, VideoLibraryAsset] {
  const source: VideoLibraryAsset = {
    id: '11111111-1111-4111-8111-111111111111',
    user_id: 'owner',
    content_type: 'video',
    provider: 'remotion',
    created_at: '2026-11-28T10:00:00Z',
    prompt: 'Źródło',
    result_url: 'https://storage.example/source.mp4',
    metadata: {
      assetKind: 'remotion-export',
      createdBy: 'storyboard-montage',
      hasMontageBackup: true,
      privateVideoPath: 'owner/post-videos/source.mp4',
    },
  };
  const revision: VideoLibraryAsset = {
    id: '22222222-2222-4222-8222-222222222222',
    user_id: 'owner',
    content_type: 'video',
    provider: 'remotion',
    created_at: '2026-11-28T11:00:00Z',
    prompt: 'Poprawka',
    result_url: 'https://storage.example/revision.mp4',
    metadata: {
      assetKind: 'remotion-export',
      createdBy: 'storyboard-montage',
      ...(withRightBackup ? { hasMontageBackup: true } : {}),
      sourceVersion: { id: source.id, label: 'Wersja źródłowa' },
      privateVideoPath: 'owner/post-videos/revision.mp4',
    },
  };
  return [source, revision];
}

it('overrides an automatically matched montage scene and keeps the note time after reopening', async () => {
  const [source] = buildPair();
  const note: StoryboardExportNote = {
    id: 'override-scene', export_id: source.id, position_ms: 1500, body: 'Uwaga do sceny', resolved: false,
  };
  notesMock.mockResolvedValue([note]);
  fetchVersionMock.mockResolvedValueOnce(source).mockResolvedValueOnce(source);
  const timings = new Map([[1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }]]);
  let finishTiming!: (value: typeof timings) => void;
  sceneTimingMock.mockReturnValueOnce(new Promise(resolve => { finishTiming = resolve; })).mockResolvedValueOnce(timings);
  const assigned = { ...note, scene_id: 2 };
  assignSceneMock.mockResolvedValueOnce(assigned);
  const open = vi.fn();
  const list = <StoryboardMontageNotes owner="owner" sourceId={source.id} sceneIds={[1, 2]} notesRevision={0} onOpen={open} />;
  const { unmount } = render(list);

  fireEvent.change(await screen.findByLabelText('Scena uwagi'), { target: { value: '2' } });
  expect(screen.getByText('Ustalam sceny według czasu…')).toBeTruthy();
  await act(async () => finishTiming(timings));
  await screen.findByRole('button', { name: /Przejdź do sceny 1/ });
  expect((screen.getByLabelText('Scena uwagi') as HTMLSelectElement).value).toBe('2');
  fireEvent.click(screen.getByRole('button', { name: 'Zapisz przypisanie' }));
  await screen.findByText('Uwagę przypisano do sceny 2.');
  expect(assignSceneMock).toHaveBeenCalledWith('owner', note.id, 2);

  unmount();
  notesMock.mockResolvedValue([assigned]);
  render(list);
  fireEvent.click(await screen.findByRole('button', { name: /Przejdź do sceny 2/ }));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ sceneId: 2, position_ms: 1500 }));
});

it('keeps an active montage note while restoring its time-based scene from a pending timeline', async () => {
  const [source] = buildPair();
  const note = { id: 'restore-auto', export_id: source.id, position_ms: 1500, body: 'Uwaga z ręczną sceną', resolved: false, scene_id: 2 };
  notesMock.mockResolvedValue([note]);
  fetchVersionMock.mockResolvedValueOnce(source);
  const timings = new Map([[1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }]]);
  let finishTiming!: (value: typeof timings) => void;
  sceneTimingMock.mockReturnValueOnce(new Promise(resolve => { finishTiming = resolve; }));
  assignSceneMock.mockResolvedValueOnce({ ...note, scene_id: null });
  const open = vi.fn();
  render(<StoryboardMontageNotes owner="owner" sourceId={source.id} sceneIds={[1, 2]} activeNoteId={note.id}
    notesRevision={0} onOpen={open} />);

  fireEvent.change(await screen.findByLabelText('Scena uwagi'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zapisz przypisanie' }));
  await screen.findByText('Przywrócono przypisanie według czasu.');
  expect(open).not.toHaveBeenCalled();

  await act(async () => finishTiming(timings));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ sceneId: 1, position_ms: 1500, scene_id: null }));
});

it('shows A — źródło and B — poprawka, keeps notes reachable during separate scene times, and returns to shared slider', async () => {
  notesMock.mockResolvedValue([
    { id: 'n1', export_id: '11111111-1111-4111-8111-111111111111', position_ms: 1500, body: 'Uwaga do źródła', resolved: false },
  ]);
  copyTimesMock.mockResolvedValue(new Map());
  downloadMontageMock.mockResolvedValue(new Blob(['backup']));
  compareMock.mockResolvedValue({
    globals: [],
    rows: [{ id: 2, details: ['Zmieniono napisy'], a: 2, b: 1.5, duration: 2 }],
  });

  const assets = buildPair(true);
  render(
    <StoryboardVersionComparison
      userId="owner"
      versions={assets}
      names={{}}
      showSourceChanges
      openNoteCounts={{}}
      onNotesChanged={() => {}}
    />
  );

  expect(screen.getAllByText('A — źródło').length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText('B — poprawka').length).toBeGreaterThanOrEqual(2);
  expect(screen.getByRole('navigation', { name: 'Sekcje porównania' })).toBeTruthy();
  const audioSelect = screen.getByLabelText('Dźwięk') as HTMLSelectElement;
  expect(Array.from(audioSelect.options).map(o => o.textContent)).toEqual(['A — źródło', 'B — poprawka', 'Wycisz']);
  await waitFor(() => expect(screen.getByRole('radio', { name: 'A — źródło' })).toBeTruthy());
  expect(screen.getByRole('radio', { name: 'B — poprawka' })).toBeTruthy();

  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 6, configurable: true });
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
    fireEvent.loadedMetadata(video);
  }

  await waitFor(() => expect(screen.getByRole('button', { name: 'Przejdź do sceny 2' })).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: 'Przejdź do sceny 2' }));

  expect(screen.getByText('Osobne czasy odtwarzania · Scena 2')).toBeTruthy();
  expect(screen.getByText(/wspólny suwak jest wstrzymany/i)).toBeTruthy();
  expect(videos.map(v => v.currentTime)).toEqual([2, 1.5]);

  // Notes section stays visible and reachable even during separate scene playback mode.
  await waitFor(() => expect(screen.getByText('Uwaga do źródła')).toBeTruthy());
  const notesSection = screen.getByRole('region', { name: 'Notatki do wersji' });
  expect(notesSection.closest('[hidden]')).toBeNull();

  const noteBody = screen.getByLabelText('Treść notatki');
  fireEvent.change(noteBody, { target: { value: 'Nowa uwaga do A' } });
  fireEvent.click(screen.getByRole('button', { name: 'Dodaj notatkę przy 0:02,0' }));
  await screen.findByText('Nowa uwaga do A');
  expect(addNoteMock).toHaveBeenCalledWith('owner', assets[0].id, 2000, 'Nowa uwaga do A', expect.any(String));

  fireEvent.change(screen.getByLabelText(/Przypisz notatkę do/), { target: { value: 'b' } });
  fireEvent.change(noteBody, { target: { value: 'Nowa uwaga do B' } });
  fireEvent.click(screen.getByRole('button', { name: 'Dodaj notatkę przy 0:01,5' }));
  await screen.findByText('Nowa uwaga do B');
  expect(addNoteMock).toHaveBeenCalledWith('owner', assets[1].id, 1500, 'Nowa uwaga do B', expect.any(String));
  expect(videos.map(video => video.currentTime)).toEqual([2, 1.5]);

  const returnButtons = screen.getAllByRole('button', { name: /Wróć do wspólnego suwaka/ });
  fireEvent.click(returnButtons[0]);
  expect(screen.queryByText('Osobne czasy odtwarzania · Scena 2')).toBeNull();
});

it('shows missing backup notice next to the change list while keeping both MP4 players available', () => {
  const [left, right] = buildPair(false);
  render(
    <StoryboardSourceChanges
      userId="owner"
      left={left}
      right={right}
      ready
      leftLabel="A — źródło"
      rightLabel="B — poprawka"
      onJump={() => {}}
    />
  );

  const status = screen.getByRole('status');
  expect(status.textContent).toContain('Brak kopii montażu dla wersji: B — poprawka');
  expect(status.textContent).toContain('nadal możesz porównywać i odtwarzać oba filmy MP4');
});

it('uses the in-flight copies for the latest note in the same pair', async () => {
  const [left, right] = buildPair();
  const backup = Promise.withResolvers<Blob>();
  downloadMontageMock.mockClear().mockReturnValue(backup.promise);
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[1, { start: 1, duration: 2 }], [2, { start: 3, duration: 2 }]]),
    sceneIdsA: [1, 2], sceneIdsB: [1, 2],
  });
  const onRequestedScene = vi.fn();
  const changes = (sceneId: number) => <StoryboardSourceChanges userId="owner" left={left} right={right} ready open={false}
    onJump={() => {}} onRequestedScene={onRequestedScene}
    requestedReview={{ noteId: String(sceneId), positionMs: 500, exportId: left.id, sceneId }} />;
  const view = render(changes(1));
  expect(downloadMontageMock).toHaveBeenCalledTimes(2);
  view.rerender(changes(2));
  expect(downloadMontageMock).toHaveBeenCalledTimes(2);
  await act(async () => backup.resolve(new Blob(['backup'])));
  expect(onRequestedScene).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, jump: expect.objectContaining({ a: 2, b: 3 }) }));
});

it('keeps the manual slider position when a requested moment arrives late', async () => {
  const pair = buildPair();
  const backup = Promise.withResolvers<Blob>();
  downloadMontageMock.mockClear().mockReturnValue(backup.promise);
  notesMock.mockResolvedValue([{ id: 'late', export_id: pair[0].id, position_ms: 2500, body: 'Opóźniona uwaga', resolved: false }]);
  render(<StoryboardVersionComparison userId="owner" versions={pair} names={{}} openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 6 });
    fireEvent.loadedMetadata(video);
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Pokaż moment uwagi w obu wersjach' }));
  expect(downloadMontageMock).toHaveBeenCalledTimes(2);
  fireEvent.change(screen.getByRole('slider', { name: 'Wspólny suwak odtwarzania' }), { target: { value: '4.2' } });
  await act(async () => backup.resolve(new Blob(['backup'])));
  expect(videos.map(video => video.currentTime)).toEqual([4.2, 4.2]);
  expect(screen.queryByText(/Moment uwagi · A/)).toBeNull();
});

it('falls back to the note time on the longer export when the archives are unavailable', async () => {
  const pair = buildPair();
  const note = { id: 'tail-note', export_id: pair[0].id, position_ms: 5000, body: 'Uwaga po końcu wersji B', resolved: false };
  notesMock.mockResolvedValue([note]);
  downloadMontageMock.mockRejectedValueOnce(new Error('Storage unavailable')).mockResolvedValue(new Blob(['backup']));
  render(<StoryboardVersionComparison userId="owner" versions={pair} names={{}} showSourceChanges
    sceneReview={{ noteId: note.id, positionMs: note.position_ms, exportId: note.export_id }}
    openNoteCounts={{}} onNotesChanged={() => {}} />);
  const [left, right] = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  Object.defineProperty(left, 'duration', { value: 6 });
  Object.defineProperty(right, 'duration', { value: 3 });
  fireEvent.loadedMetadata(left);
  fireEvent.loadedMetadata(right);
  await waitFor(() => expect(left.currentTime).toBe(5));
  expect(right.currentTime).toBeCloseTo(3, 2);
  expect(left.paused && right.paused).toBe(true);
  expect(screen.getByRole('complementary', { name: 'Sprawdzana uwaga' }).textContent).toContain(note.body);
});

it('restores separate scene positions and its row without starting either video', async () => {
  notesMock.mockResolvedValue([]);
  compareMock.mockResolvedValue({
    globals: [], rows: [{ id: 2, details: ['Zmieniono napisy'], a: 2, b: 0, duration: 2 }],
  });
  const assets = buildPair(true);
  const key = 'scene-review-test';
  localStorage.setItem(key, JSON.stringify({
    leftId: assets[0].id, rightId: assets[1].id, filter: 'all', position: 1,
    target: { kind: 'scene', scene: { id: 2, a: 2, b: 0, duration: 2 }, a: 2.7, b: 0.7 },
  }));
  const view = render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}} showSourceChanges
    reviewStorageKey={key} openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  }
  expect(videos.map(video => video.currentTime)).toEqual([2.7, 0.7]);
  expect(videos.every(video => video.paused)).toBe(true);
  expect((await screen.findByRole('button', { name: 'Przejdź do sceny 2' })).getAttribute('aria-pressed')).toBe('true');
  view.unmount();
  localStorage.removeItem(key);
});

it('restores the highlighted note at its own time and keeps the saved filter', async () => {
  const assets = buildPair(true);
  notesMock.mockResolvedValue([
    { id: 'b-note', export_id: assets[1].id, position_ms: 1400, body: 'Uwaga B do wznowienia', resolved: false },
  ]);
  const key = 'note-review-test';
  localStorage.setItem(key, JSON.stringify({
    leftId: assets[0].id, rightId: assets[1].id, filter: 'b', position: 3, target: { kind: 'note', id: 'b-note' },
  }));
  const view = render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}}
    reviewStorageKey={key} openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  }
  const note = await screen.findByText('Uwaga B do wznowienia');
  expect(note.closest('li')?.getAttribute('aria-current')).toBe('true');
  expect((screen.getByRole('radio', { name: 'B' }) as HTMLInputElement).checked).toBe(true);
  await waitFor(() => expect(videos.map(video => video.currentTime)).toEqual([1.4, 1.4]));
  expect(videos.every(video => video.paused)).toBe(true);
  view.unmount();
  localStorage.removeItem(key);
});

it('restores separate tail times before the notes load, then keeps a manually chosen position on reload', async () => {
  const assets = buildPair(false);
  const note = { id: 'tail-note', export_id: assets[1].id, position_ms: 5000, body: 'Uwaga w końcówce', resolved: false };
  notesMock.mockResolvedValue([note]);
  const key = 'tail-review-test';
  localStorage.removeItem(key);
  const comparison = <StoryboardVersionComparison userId="owner" versions={assets} names={{}} reviewStorageKey={key}
    openNoteCounts={{}} onNotesChanged={() => {}} />;
  function readyVideos() {
    return ['A', 'B'].map((side, index) => {
      const video = screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement;
      Object.defineProperty(video, 'duration', { value: index === 0 ? 4 : 6 });
      fireEvent.loadedMetadata(video);
      return video;
    });
  }
  const first = render(comparison);
  let videos = readyVideos();
  await screen.findByText(note.body);
  fireEvent.click(screen.getByRole('button', { name: 'Wersja B · 0:05,0' }));
  expect(videos.map(video => video.currentTime)).toEqual([3.999, 5]);
  expect(videos.every(video => video.paused)).toBe(true);
  first.unmount();

  const slowNotes = Promise.withResolvers<StoryboardExportNote[]>();
  notesMock.mockReturnValueOnce(slowNotes.promise);
  const second = render(comparison);
  videos = readyVideos();
  expect(videos.map(video => video.currentTime)).toEqual([3.999, 5]);
  expect(videos.every(video => video.paused)).toBe(true);
  expect(screen.getByLabelText('Wspólny suwak odtwarzania')).toHaveProperty('value', '4');
  await act(async () => slowNotes.resolve([note]));
  expect(screen.getByText(note.body).closest('li')?.getAttribute('aria-current')).toBe('true');
  fireEvent.change(screen.getByLabelText('Wspólny suwak odtwarzania'), { target: { value: '1' } });
  expect(videos.map(video => video.currentTime)).toEqual([1, 1]);
  second.unmount();

  const third = render(comparison);
  videos = readyVideos();
  const restoredNote = await screen.findByText(note.body);
  expect(restoredNote.closest('li')?.getAttribute('aria-current')).toBe('true');
  expect(videos.map(video => video.currentTime)).toEqual([1, 1]);
  expect(videos.every(video => video.paused)).toBe(true);
  third.unmount();
  localStorage.removeItem(key);
});

it('opens a requested scene from both timelines even when the change list has no row for it', async () => {
  const assets = buildPair(true);
  notesMock.mockResolvedValue([
    { id: 'requested-note', export_id: assets[0].id, position_ms: 2500, body: 'Sprawdź napis', resolved: false },
  ]);
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[2, { start: 0, duration: 2 }]]),
    sceneIdsA: [1, 2],
    sceneIdsB: [2, 1],
  });
  render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}} showSourceChanges
    sceneReview={{ sceneId: 2, noteId: 'requested-note', positionMs: 2500 }} openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  videos.forEach(video => {
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  });
  await waitFor(() => expect(videos.map(video => video.currentTime)).toEqual([2, 0]));
  expect(videos.every(video => video.paused)).toBe(true);
  expect(screen.getByRole('complementary', { name: 'Sprawdzana uwaga' }).textContent).toContain('Sprawdź napis');
});

it('advances by the next note’s export timeline only after approval succeeds', async () => {
  const assets = buildPair(true);
  const first = { id: 'first', export_id: assets[0].id, position_ms: 500, body: 'Pierwsza poprawka', resolved: false };
  const next = { id: 'next', export_id: assets[1].id, position_ms: 2500, body: 'Druga poprawka', resolved: false };
  notesMock.mockResolvedValue([first, next]);
  resolveNoteMock.mockRejectedValueOnce(new Error('save failed')).mockResolvedValueOnce({ ...first, resolved: true });
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[2, { start: 0, duration: 2 }], [1, { start: 2, duration: 2 }]]),
    sceneIdsA: [1, 2], sceneIdsB: [2, 1],
  });
  render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}} showSourceChanges
    sceneReview={{ sceneId: 1, noteId: first.id, positionMs: 500 }} openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  }
  const approve = await screen.findByRole('button', { name: 'Zatwierdź poprawkę i przejdź dalej' });
  fireEvent.click(approve);
  await screen.findByRole('alert');
  expect(screen.getByRole('complementary', { name: 'Sprawdzana uwaga' }).textContent).toContain(first.body);
  expect(videos.map(video => video.currentTime)).toEqual([0, 2]);
  fireEvent.click(approve);
  await waitFor(() => expect(screen.getByRole('complementary', { name: 'Sprawdzana uwaga' }).textContent).toContain(next.body));
  expect(resolveNoteMock).toHaveBeenLastCalledWith('owner', first.id, true);
  expect(videos.map(video => video.currentTime)).toEqual([0, 2]);
  expect(videos.every(video => video.paused)).toBe(true);
});

it('keeps an omitted scene’s note open when moving to the next review', async () => {
  const assets = buildPair(true);
  const omitted = { id: 'omitted', export_id: assets[0].id, position_ms: 2500, body: 'Uwaga pominiętej sceny', resolved: false };
  const next = { id: 'after-omitted', export_id: assets[1].id, position_ms: 3100, body: 'Następna uwaga', resolved: false };
  notesMock.mockResolvedValue([omitted, next]);
  resolveNoteMock.mockClear();
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[1, { start: 0, duration: 4 }]]),
    sceneIdsA: [1, 2], sceneIdsB: [1],
  });
  render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}} showSourceChanges
    sceneReview={{ sceneId: 2, noteId: omitted.id, positionMs: 2500 }} openNoteCounts={{}} onNotesChanged={() => {}} />);
  for (const side of ['A', 'B']) {
    const video = screen.getByLabelText('Podgląd wersji ' + side);
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  }
  await screen.findByText('Scena 2 jest pominięta w nowym eksporcie.');
  expect(screen.queryByRole('button', { name: 'Zatwierdź poprawkę i przejdź dalej' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pomiń uwagę i przejdź dalej' }));
  await waitFor(() => expect(screen.getByRole('complementary', { name: 'Sprawdzana uwaga' }).textContent).toContain(next.body));
  expect(resolveNoteMock).not.toHaveBeenCalled();
  expect(screen.getByRole('list', { name: 'Otwarte notatki' }).textContent).toContain(omitted.body);
});

it('seeks to the same frame from a note row and reports a removed moment without replacing the preview', async () => {
  const assets = buildPair(true);
  notesMock.mockResolvedValue([
    { id: 'removed-frame', export_id: assets[0].id, position_ms: 2500, body: 'Wycięta klatka', resolved: false },
    { id: 'shared-frame', export_id: assets[0].id, position_ms: 3500, body: 'Wspólna klatka', resolved: false },
  ]);
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[2, { start: 0, duration: 1 }]]),
    sceneIdsA: [1, 2], sceneIdsB: [2, 1],
    clipPairs: new Map([[2, { shared: true, a: { start: 0, frames: 48, ending: 'freeze' },
      b: { start: 24, frames: 24, ending: 'freeze' } }]]),
  });
  render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}}
    openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  videos.forEach((video, index) => {
    Object.defineProperty(video, 'duration', { value: index === 0 ? 4 : 3 });
    fireEvent.loadedMetadata(video);
  });
  const show = 'Pokaż moment uwagi w obu wersjach';
  const available = await screen.findByText('Wspólna klatka');
  fireEvent.click(within(available.closest('li')!).getByRole('button', { name: show }));
  await screen.findByText('Moment uwagi · A 0:03,5 · B 0:00,5');
  expect(videos.map(video => video.currentTime)).toEqual([3.5, 0.5]);
  const removed = screen.getByText('Wycięta klatka');
  fireEvent.click(within(removed.closest('li')!).getByRole('button', { name: show }));
  await screen.findByText('Przycięcie usunęło moment uwagi z drugiej wersji.');
  expect(videos.map(video => video.currentTime)).toEqual([3.5, 0.5]);
  expect(videos.every(video => video.paused)).toBe(true);
});

it('opens the manually assigned scene even when the original timestamp is outside both exports', async () => {
  const assets = buildPair(true);
  notesMock.mockResolvedValue([
    { id: 'manual-scene', export_id: assets[0].id, position_ms: 9200, scene_id: 2, body: 'Uwaga przypisana ręcznie', resolved: false },
  ]);
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[2, { start: 0, duration: 2 }]]),
    sceneIdsA: [1, 2], sceneIdsB: [2, 1],
  });
  render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}} showSourceChanges
    openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Pokaż przypisaną scenę w A/B' }));
  const preview = await screen.findByRole('complementary', { name: 'Sprawdzana uwaga' });
  expect(preview.textContent).toContain('0:09,2');
  expect(preview.textContent).toContain('Ręcznie przypisana scena 2');
  expect(videos.map(video => video.currentTime)).toEqual([2, 0]);
  fireEvent.click(within(preview).getByRole('button', { name: 'Pokaż moment uwagi w obu wersjach' }));
  await screen.findByText('Czas uwagi wypada poza przypisaną sceną.');
  expect(videos.map(video => video.currentTime)).toEqual([2, 0]);
});

it.each([
  { savedAssignment: 2, assignment: null, time: 500, expected: [0, 2] },
  { savedAssignment: 2, assignment: 1, time: 500, expected: [0, 2] },
  { savedAssignment: 2, assignment: 2, time: 500, expected: [2.5, 0.5] },
  { savedAssignment: undefined, assignment: null, time: 500, expected: [0, 2] },
  { savedAssignment: undefined, assignment: null, time: 2500, expected: [2.5, 0.5] },
])('reconciles saved assignment $savedAssignment with current assignment $assignment at $time ms',
async ({ savedAssignment, assignment, time, expected }) => {
  const assets = buildPair();
  const note = { id: 'reassigned-note', export_id: assets[0].id, position_ms: time, scene_id: assignment,
    body: 'Uwaga do ponownego sprawdzenia', resolved: false };
  notesMock.mockResolvedValue([note]);
  compareMock.mockResolvedValue({
    globals: [], rows: [],
    positionsA: new Map([[1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }]]),
    positionsB: new Map([[2, { start: 0, duration: 2 }], [1, { start: 2, duration: 2 }]]),
    sceneIdsA: [1, 2], sceneIdsB: [2, 1],
  });
  const key = 'reassigned-scene-review';
  localStorage.setItem(key, JSON.stringify({
    leftId: assets[0].id, rightId: assets[1].id, filter: 'all', position: 0,
    target: { kind: 'scene', scene: { id: 2, a: 2, b: 0, duration: 2 }, a: 2.5, b: 0.5,
      noteId: note.id, assignedSceneId: savedAssignment },
  }));
  const view = render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}} showSourceChanges
    reviewStorageKey={key} openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 4 });
    fireEvent.loadedMetadata(video);
  }
  const preview = await screen.findByRole('complementary', { name: 'Sprawdzana uwaga' });
  expect(preview.textContent).toContain(time === 500 ? '0:00,5' : '0:02,5');
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).target.assignedSceneId).toBe(assignment));
  await waitFor(() => expect(videos.map(video => video.currentTime)).toEqual(expected));
  expect(videos.every(video => video.paused)).toBe(true);
  view.unmount();
  localStorage.removeItem(key);
});

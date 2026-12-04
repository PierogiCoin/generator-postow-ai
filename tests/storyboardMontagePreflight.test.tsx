// @vitest-environment happy-dom
import React from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import StoryboardMontage from '@/components/storyboard/StoryboardMontage';
import { narrationKey, saveRecording } from '@/components/storyboard/montageTimeline';
import * as timeline from '@/components/storyboard/montageTimeline';
import { montageSlot, readMontageRecovery } from '@/components/storyboard/montageRecovery';
import { montageDraft } from '@/components/storyboard/montageDraft';
import * as recovery from '@/components/storyboard/veoRecovery';
import * as exportStorage from '@/components/postVideo/postVideoExportStorage';
import * as library from '@/services/videoLibraryService';

const generateSpeech = vi.hoisted(() => vi.fn());
vi.mock('@/services/geminiService', () => ({ generateSpeech }));
vi.mock('@/components/storyboard/RecordingPlayer', () => ({ RecordingPlayer: () => null }));
vi.mock('@/components/postVideo/useMp4RenderSupport', () => ({
  useMp4RenderSupport: (width: number, height: number) => width === 1080 && height === 1920 ? 'unsupported' : 'supported',
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each([false, true])('keeps a trim when switching between Veo takes (restored copy: %s)', async fromBackup => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(timeline, 'mediaMetadata').mockImplementation(async url => ({
    duration: url.endsWith('/short.mp4') ? 2 : 5, picture: { width: 720, height: 1280 },
  }));
  const owner = 'qa', project = 'switch-veo-takes';
  const scenes = [{ sceneNumber: 1, narrationText: 'Polski napis', visualDescription: '' }];
  const previousTake = { key: 'previous', aspectRatio: '9:16' as const, video: { uri: 'https://example.test/long.mp4' } };
  const draft = montageDraft(scenes, '9:16');
  draft.voice = false;
  draft.cuts[0].video = { key: 'previous', name: 'Klip Veo', url: previousTake.video.uri, durationSeconds: 5 };
  draft.cuts[0].trim = { sourceKey: 'previous', start: 24, end: 96 };
  draft.cuts[0].clipAudio = { enabled: true, volume: 35 };
  const slot = montageSlot(owner, project);
  recovery.writeRecovery(slot, draft);
  const attempt: recovery.VeoAttempt = {
    key: 'current', prompt: '', aspectRatio: '9:16', duration: 4, model: 'veo-3.1-lite-generate-preview', previousTake,
    operation: { name: 'new', done: true, response: { generatedVideos: [{ video: { uri: 'https://example.test/short.mp4' } }] } },
  };
  const archivedTakes = fromBackup ? [
    { sceneNumber: 1, key: 'current', name: 'Bieżące ujęcie', privateVideoPath: 'private/short.mp4' },
    { sceneNumber: 1, key: 'previous', name: 'Poprzednie ujęcie', privateVideoPath: 'private/long.mp4' },
  ] : undefined;
  if (fromBackup) {
    draft.cuts[0].video = { key: 'previous', name: 'Klip Veo', privateVideoPath: 'private/long.mp4', durationSeconds: 5 };
    recovery.writeRecovery(slot, draft);
    vi.spyOn(library, 'getPrivateVideoPlaybackUrl').mockImplementation(async (_owner, path) => 'https://example.test/' + path);
  }
  render(<StoryboardMontage owner={owner} project={project} scenes={scenes} attempts={fromBackup ? {} : { 1: attempt }}
    archivedTakes={archivedTakes} ratio="9:16" />);
  fireEvent.click(screen.getByRole('button', { name: fromBackup ? 'Użyj ujęcia z kopii · Bieżące ujęcie' : 'Użyj aktualnego klipu Veo' }));
  await screen.findByText(/Nowy klip jest za krótki dla ustawionego cięcia/);
  const current = () => readMontageRecovery(slot, scenes, '9:16').draft.cuts[0];
  expect(current()).toMatchObject({ video: { key: 'current', durationSeconds: 2 }, trim: { sourceKey: 'current', start: 24, end: 96 },
    caption: 'Polski napis', clipAudio: { enabled: true, volume: 35 } });
  fireEvent.click(screen.getByRole('button', { name: fromBackup ? 'Użyj ujęcia z kopii · Poprzednie ujęcie' : 'Użyj poprzedniego klipu Veo' }));
  await waitFor(() => expect(current().trim).toEqual({ sourceKey: 'previous', start: 24, end: 96 }));
  expect(screen.queryByText(/Nowy klip jest za krótki dla ustawionego cięcia/)).toBeNull();
});

it('shows the archive size limit after recovery while keeping the MP4 download available', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recovered-mp4');
  vi.spyOn(exportStorage, 'readVideoExport').mockImplementation(async key => ({
    key, blob: new Blob(['mp4'], { type: 'video/mp4' }), exportId: crypto.randomUUID(),
    fingerprint: 'older export', revision: 1, montageBackupOverLimit: true,
  }));
  const checkLibrary = vi.spyOn(library, 'hasSavedRemotionExport');
  render(<StoryboardMontage owner="qa" project="oversized-backup" scenes={[{ sceneNumber: 1, visualDescription: '', narrationText: '' }]} attempts={{}} ratio="9:16" />);
  await screen.findByText(/Kopia montażu przekracza limit biblioteki/);
  expect(screen.getByRole('link', { name: 'Pobierz ostatni wyeksportowany MP4' }).getAttribute('href')).toBe('blob:recovered-mp4');
  expect(screen.queryByRole('button', { name: 'Zapisz MP4 w bibliotece' })).toBeNull();
  expect(checkLibrary).not.toHaveBeenCalled();
});

it.each(['button', 'other tab'])('checks an uncertain library save from %s without rendering or uploading again', async trigger => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recovered-mp4');
  const exportId = crypto.randomUUID();
  const blob = new Blob(['mp4'], { type: 'video/mp4' });
  vi.spyOn(exportStorage, 'readVideoExport').mockImplementation(async key => ({
    key, blob, exportId, revision: 1, fingerprint: JSON.stringify({ ratio: '9:16', cuts: [] }),
  }));
  const checkLibrary = vi.spyOn(library, 'hasSavedRemotionExport')
    .mockRejectedValueOnce(new Error('Odczyt przerwany')).mockResolvedValueOnce(true);
  const upload = vi.spyOn(library, 'saveRemotionExport');
  const localWrite = vi.spyOn(exportStorage, 'writeVideoExport');
  const refresh = vi.fn();
  render(<StoryboardMontage owner="qa" project="uncertain-library-save"
    scenes={[{ sceneNumber: 1, narrationText: 'Próba', visualDescription: '' }]}
    attempts={{}} ratio="9:16" onLibrarySaved={refresh} />);

  const recheck = await screen.findByRole('button', { name: 'Sprawdź zapis ponownie' });
  if (trigger === 'other tab') {
    const key = JSON.stringify(['storyboard-library-saved', 'qa', 'uncertain-library-save']);
    fireEvent(window, new StorageEvent('storage', { key, newValue: crypto.randomUUID() }));
    expect(checkLibrary).toHaveBeenCalledTimes(1);
    fireEvent(window, new StorageEvent('storage', { key, newValue: exportId }));
  } else {
    fireEvent.click(recheck);
  }
  await screen.findByText('Zapisano w bibliotece wideo.');
  expect(checkLibrary.mock.calls.map(([owner, id]) => [owner, id])).toEqual([['qa', exportId], ['qa', exportId]]);
  expect(screen.getByRole('link', { name: 'Pobierz ostatni wyeksportowany MP4' }).getAttribute('href')).toBe('blob:recovered-mp4');
  expect(refresh).toHaveBeenCalledOnce();
  expect(upload).not.toHaveBeenCalled();
  expect(localWrite).not.toHaveBeenCalled();
});

it('signals the other tabs only after the library save completes', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recovered-mp4');
  const exportId = crypto.randomUUID();
  const key = JSON.stringify(['storyboard-library-saved', 'qa', 'notify-library-save']);
  vi.spyOn(exportStorage, 'readVideoExport').mockImplementation(async key => ({
    key, blob: new Blob(['mp4'], { type: 'video/mp4' }), exportId, revision: 1,
    fingerprint: JSON.stringify({ ratio: '9:16', cuts: [] }),
    videoDetails: { width: 720, height: 1280, durationSeconds: 2 },
  }));
  vi.spyOn(library, 'hasSavedRemotionExport').mockResolvedValue(false);
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof library.saveRemotionExport>>>();
  const save = vi.spyOn(library, 'saveRemotionExport').mockReturnValue(pending.promise);
  render(<StoryboardMontage owner="qa" project="notify-library-save"
    scenes={[{ sceneNumber: 1, narrationText: 'Próba', visualDescription: '' }]} attempts={{}} ratio="9:16" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Zapisz MP4 w bibliotece' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ exportId })));
  expect(localStorage.getItem(key)).toBeNull();
  pending.resolve({ id: exportId, user_id: 'qa', content_type: 'video', provider: 'remotion',
    prompt: '', result_url: null, created_at: '', metadata: {} });
  await screen.findByText('Zapisano w bibliotece wideo.');
  expect(localStorage.getItem(key)).toBe(exportId);
  localStorage.removeItem(key);
});

it('warns about unsupported full HD before preview and lets the editor switch to 720p', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  sessionStorage.clear();
  render(<StoryboardMontage owner="qa" project="codec" scenes={[{ sceneNumber: 1, visualDescription: '', narrationText: '' }]} attempts={{}} ratio="9:16" />);
  const resolution = screen.getByLabelText('Rozdzielczość eksportu');
  expect(screen.queryByRole('button', { name: 'Eksportuj cały storyboard do MP4' })).toBeNull();
  fireEvent.change(resolution, { target: { value: '1080' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Wybierz 720 × 1280' }));
  expect(document.activeElement).toBe(resolution);
  expect(resolution).toHaveProperty('value', '720');
  expect(screen.queryByText(/nie obsługuje eksportu MP4 w rozdzielczości 1080/)).toBeNull();
});

it('restores both history stacks, coalesces typing and persists the cleared redo branch', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  sessionStorage.clear();
  localStorage.clear();
  const scenes = [1, 2, 3].map(sceneNumber => ({ sceneNumber, narrationText: `Tekst ${sceneNumber}`, visualDescription: '' }));
  const editor = <StoryboardMontage owner="qa" project="history" scenes={scenes} attempts={{}} ratio="9:16" />;
  render(editor);
  await screen.findByText(/Brak klipu w scenach/);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Przesuń scenę 2 później');
  fireEvent.click(screen.getByLabelText('Napisy z tekstu lektora sceny 1'));
  const caption = screen.getByLabelText('Napisy sceny 1');
  fireEvent.change(caption, { target: { value: 'Now' } });
  fireEvent.change(caption, { target: { value: 'Nowy napis' } });
  click('Cofnij napisy · scena 1');
  cleanup();
  render(editor);
  expect((screen.getByLabelText('Napisy sceny 1') as HTMLTextAreaElement).value).toBe('Tekst 1');
  expect(screen.getByRole('button', { name: 'Ponów napisy · scena 1' })).toBeTruthy();
  click('Cofnij powiązanie napisów · scena 1');
  expect(screen.queryByLabelText('Napisy sceny 1')).toBeNull();
  click('Cofnij przesunięcie · scena 2');
  click('Ponów przesunięcie · scena 2');
  click('Ponów powiązanie napisów · scena 1');
  click('Ponów napisy · scena 1');
  expect((screen.getByLabelText('Napisy sceny 1') as HTMLTextAreaElement).value).toBe('Nowy napis');
  click('Cofnij napisy · scena 1');
  fireEvent.change(screen.getByLabelText('Napisy sceny 1'), { target: { value: 'Nowa gałąź' } });
  cleanup();
  render(editor);
  expect((screen.getByLabelText('Napisy sceny 1') as HTMLTextAreaElement).value).toBe('Nowa gałąź');
  expect((screen.getByRole('button', { name: 'Ponów zmianę' }) as HTMLButtonElement).disabled).toBe(true);
});

it('keeps the draft and both stacks unchanged if saving an undo fails', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  sessionStorage.clear();
  localStorage.clear();
  const scenes = [1, 2].map(sceneNumber => ({ sceneNumber, narrationText: `Tekst ${sceneNumber}`, visualDescription: '' }));
  const editor = <StoryboardMontage owner="qa" project="failed-history-write" scenes={scenes} attempts={{}} ratio="9:16" />;
  render(editor);
  await screen.findByText(/Brak klipu w scenach/);
  fireEvent.click(screen.getByRole('button', { name: 'Przesuń scenę 1 później' }));
  vi.spyOn(recovery, 'writeRecovery').mockImplementationOnce(() => { throw new DOMException('No space', 'QuotaExceededError'); });
  fireEvent.click(screen.getByRole('button', { name: 'Cofnij przesunięcie · scena 1' }));
  expect(screen.getByRole('alert').textContent).toContain('Nie udało się zapisać zmian');
  expect((screen.getByRole('button', { name: 'Ponów zmianę' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Przesuń scenę 1 później' }) as HTMLButtonElement).disabled).toBe(true);

  cleanup();
  render(editor);
  expect((screen.getByRole('button', { name: 'Przesuń scenę 1 później' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cofnij przesunięcie · scena 1' }));
  expect(screen.getByRole('button', { name: 'Ponów przesunięcie · scena 1' })).toBeTruthy();
});

it('keeps a readable draft when stored history is malformed', () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  sessionStorage.clear();
  localStorage.clear();
  const scenes = [{ sceneNumber: 1, narrationText: 'Pierwotny tekst', visualDescription: '' }];
  recovery.writeRecovery(JSON.stringify(['storyboard-montage-v1', 'qa', 'damaged-history']), {
    ratio: '9:16', voice: true,
    cuts: [{ id: 1, caption: 'Pierwotny tekst', narrationText: 'Odzyskany tekst' }],
    history: { version: 1, undo: [{ label: 'napisy', draft: null }], redo: [] },
  });
  render(<StoryboardMontage owner="qa" project="damaged-history" scenes={scenes} attempts={{}} ratio="9:16" />);
  expect((screen.getByLabelText('Tekst lektora sceny 1') as HTMLTextAreaElement).value).toBe('Odzyskany tekst');
  expect(screen.getByText('Nie udało się odczytać historii zmian. Szkic montażu został odzyskany.')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Cofnij zmianę' }) as HTMLButtonElement).disabled).toBe(true);
});

it('checks the whole batch first, then prices and generates only the scene with changed text', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  sessionStorage.clear();
  localStorage.clear();
  const scenes = Array.from({ length: 5 }, (_, i) => ({
    sceneNumber: i + 1, narrationText: `Pierwotny tekst ${i + 1}.`, visualDescription: '',
  }));
  for (const scene of scenes) await saveRecording(narrationKey('qa', 'project', scene.sceneNumber, scene.narrationText), new Blob(['audio']));
  generateSpeech.mockResolvedValue('AAAAAA==');
  const editor = <StoryboardMontage owner="qa" project="project" scenes={scenes} attempts={{}} ratio="16:9" />;
  render(editor);
  await screen.findByText(/Nagrania lektora są gotowe/);
  expect(screen.getByText(/Brak klipu w scenach: 1, 2, 3, 4, 5/)).toBeTruthy();
  const edit = (id: number, value: string) => fireEvent.change(screen.getByLabelText(`Tekst lektora sceny ${id}`), { target: { value } });
  edit(3, 'Poprawione zdanie.');
  edit(5, 'x'.repeat(601));
  await screen.findByText(/Przed generowaniem całego lektora popraw sceny: 5/);
  expect(screen.queryByRole('button', { name: /Wygeneruj polskiego lektora/ })).toBeNull();
  expect(generateSpeech).not.toHaveBeenCalled();
  edit(5, scenes[4].narrationText);
  fireEvent.click(await screen.findByRole('button', { name: 'Wygeneruj polskiego lektora · 1 × 10 kr. = 10 kr.' }));
  await screen.findByText(/Nagrania lektora są gotowe/);
  cleanup();
  render(editor);
  await screen.findByText(/Nagrania lektora są gotowe/);
  expect((screen.getByLabelText('Tekst lektora sceny 3') as HTMLTextAreaElement).value).toBe('Poprawione zdanie.');
  expect(generateSpeech).toHaveBeenCalledExactlyOnceWith('Poprawione zdanie.', 'qa', expect.any(String));
});

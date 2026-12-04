// @vitest-environment happy-dom
import React from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  owner: 'video-test-user',
  generateStoryboard: vi.fn(),
  generateVideoFromText: vi.fn(),
  getVideoOperationStatus: vi.fn(),
  generateSpeech: vi.fn(),
  sceneNarration: vi.fn(),
  fetchVideoLibrary: vi.fn(),
  downloadStoryboardMontage: vi.fn(),
  saveStoryboardVideo: vi.fn(),
  toast: vi.fn(),
  codec: vi.fn(),
}));

vi.mock('@remotion/web-renderer', async importOriginal => ({
  ...await importOriginal<typeof import('@remotion/web-renderer')>(),
  canRenderMediaOnWeb: mocks.codec,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: mocks.owner } }) }));
vi.mock('@/hooks/useNotifications', () => ({ useNotifications: () => ({ addToast: mocks.toast }) }));
vi.mock('@/services/geminiService', () => ({
  generateStoryboard: mocks.generateStoryboard,
  generateVideoFromText: mocks.generateVideoFromText,
  getVideoOperationStatus: mocks.getVideoOperationStatus,
  generateSpeech: mocks.generateSpeech,
}));
vi.mock('@/services/videoLibraryService', async importOriginal => ({
  ...await importOriginal<typeof import('@/services/videoLibraryService')>(),
  fetchVideoLibrary: mocks.fetchVideoLibrary,
  downloadStoryboardMontage: mocks.downloadStoryboardMontage,
  saveStoryboardVideo: mocks.saveStoryboardVideo,
}));
vi.mock('@/components/VideoPlayer', () => ({ VideoPlayer: () => <video data-testid="video-player" /> }));
vi.mock('@/components/storyboard/sceneNarration', () => ({ sceneNarration: mocks.sceneNarration }));

import * as recovery from '@/components/storyboard/veoRecovery';
import { StoryboardView } from '@/components/storyboard/StoryboardClient';
import { createMontageBackup } from '@/components/storyboard/montageBackup';
import { montageDraft, selectedVideo } from '@/components/storyboard/montageDraft';
import { emptyMontageHistory } from '@/components/storyboard/montageRecovery';
import { narrationKey, saveRecording } from '@/components/storyboard/montageTimeline';
import { readStoryboardPostBrief, saveStoryboardPostBrief } from '@/components/storyboard/storyboardPostBrief';

describe('Storyboard Veo Lite configuration and safe resume', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.codec.mockResolvedValue({ canRender: true });
    sessionStorage.clear();
    localStorage.clear();
    mocks.owner = 'video-test-user';
    mocks.fetchVideoLibrary.mockResolvedValue({ assets: [], nextCursor: null });
    mocks.saveStoryboardVideo.mockResolvedValue({ id: 'saved-asset' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['video']) }));
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:generated-video') });
    mocks.generateVideoFromText.mockResolvedValue({
      name: 'projects/test/locations/us-central1/operations/123',
      operationToken: 'signed-operation-token',
      done: false,
      metadata: { model: 'veo-3.1-lite-generate-preview', durationSeconds: 4 },
    });
    mocks.getVideoOperationStatus
      .mockRejectedValueOnce(new Error('chwilowy problem z odczytem statusu'))
      .mockResolvedValueOnce({
        name: 'projects/test/locations/us-central1/operations/123',
        operationToken: 'signed-operation-token',
        done: true,
        response: { generatedVideos: [{ video: { uri: 'https://storage.example/video.mp4' } }] },
      });
  });

  it('cancels opening a library copy and ignores the old result after retrying', async () => {
    const asset = { id: '1d1608f6-0459-483c-a3d7-d42207c769d1', user_id: mocks.owner, content_type: 'video', provider: 'remotion',
      prompt: 'Starsza rolka', result_url: null, created_at: '2026-11-27T10:00:00Z',
      metadata: { assetKind: 'remotion-export', createdBy: 'storyboard-montage', storyboardId: 'older', hasMontageBackup: true } };
    mocks.fetchVideoLibrary.mockResolvedValue({ assets: [asset], nextCursor: null });
    const scenes = [{ sceneNumber: 1, narrationText: '', visualDescription: 'Ujęcie' }];
    const makeCopy = (topic: string) => createMontageBackup({ owner: mocks.owner, project: { id: 'older', topic, scenes },
      draft: montageDraft(scenes, '9:16'), history: emptyMontageHistory, attempts: {}, signal: new AbortController().signal });
    const previous = Promise.withResolvers<Blob>();
    mocks.downloadStoryboardMontage.mockReturnValueOnce(previous.promise).mockResolvedValueOnce(await makeCopy('Kopia z ponowienia'));
    render(<StoryboardView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Otwórz montaż tej wersji' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Przerwij otwieranie' }));
    expect(mocks.downloadStoryboardMontage.mock.calls[0]?.[2].aborted).toBe(true);
    expect(screen.getByText('Przerwano otwieranie kopii montażu.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz montaż tej wersji' }));
    await waitFor(() => expect(screen.getByLabelText('Zapisany scenopis').textContent).toContain('Kopia z ponowienia'));
    const oldCopy = await makeCopy('Anulowana kopia');
    await act(async () => previous.resolve(oldCopy));
    expect(screen.getByLabelText('Zapisany scenopis').textContent).not.toContain('Anulowana kopia');
  });

  it('opens the post brief for its own account and starts storyboard generation only once', async () => {
    const brief = 'Pierwszy akapit z posta.\n\nDrugi akapit.';
    recovery.persistProject(mocks.owner, {
      id: 'existing-landscape', topic: 'Poprzedni storyboard', aspectRatio: '16:9',
      scenes: [{ sceneNumber: 1, narrationText: 'Starszy tekst', visualDescription: 'Starsze ujęcie' }],
    });
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner), 'existing-landscape');
    expect(saveStoryboardPostBrief(mocks.owner, brief)).toBe(true);
    expect(readStoryboardPostBrief('another-account')).toBe('');
    const plan = Promise.withResolvers<unknown>();
    mocks.generateStoryboard.mockImplementation(() => plan.promise);
    const view = render(<StoryboardView fromPost />);
    const field = screen.getByLabelText('Temat lub tekst scenopisu');
    expect(field).toHaveProperty('value', brief);
    expect(mocks.generateStoryboard).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '9:16 Pion (Reels)' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Generuj Kadr Wideo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '16:9 Poziom' }));
    fireEvent.click(screen.getByRole('button', { name: '9:16 Pion (Reels)' }));
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    expect(mocks.generateStoryboard).toHaveBeenCalledExactlyOnceWith(brief, mocks.owner, expect.any(String), 2);
    await act(async () => plan.resolve([{ sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Ujęcie' }]));
    expect(await screen.findByLabelText('Zapisany scenopis')).toBeTruthy();
    expect(readStoryboardPostBrief(mocks.owner)).toBe('');
    expect(screen.getByRole('button', { name: '9:16 Pion (Reels)' }).getAttribute('aria-pressed')).toBe('true');
    const queue = screen.getByText('Przygotuj ujęcia Veo dla wybranych scen');
    expect(queue.parentElement).toHaveProperty('open', true);
    expect(document.activeElement).toBe(queue);
    expect(screen.getByRole('checkbox', { name: 'Scena 1' })).toHaveProperty('checked', true);
    expect(screen.getByRole('checkbox', { name: 'Otwórz montaż po zakończeniu kolejki' })).toHaveProperty('checked', true);
    expect(screen.getByRole('button', { name: 'Przygotuj ujęcia · do 200 kr.' })).toHaveProperty('disabled', false);
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
    view.unmount();
    render(<StoryboardView fromPost />);
    expect(screen.getByRole('button', { name: '9:16 Pion (Reels)' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('checkbox', { name: 'Scena 1' })).toHaveProperty('checked', true);
    fireEvent.change(screen.getByLabelText('Zapisany scenopis'), { target: { value: 'existing-landscape' } });
    expect(screen.getByRole('button', { name: '16:9 Poziom' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('recovers an uncertain storyboard plan after reload with the original project identity', async () => {
    const brief = 'Rolka po utracie odpowiedzi';
    const edited = 'Doprecyzowany opis rolki';
    const request = Promise.withResolvers<never>();
    mocks.generateStoryboard.mockReturnValueOnce(request.promise).mockResolvedValueOnce([
      { sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Ujęcie' },
    ]);
    saveStoryboardPostBrief(mocks.owner, brief);
    const first = render(<StoryboardView fromPost />);
    fireEvent.change(screen.getByLabelText('Temat lub tekst scenopisu'), { target: { value: edited } });
    fireEvent.click(screen.getByRole('button', { name: 'Utwórz scenopis Video Story' }));
    await waitFor(() => expect(mocks.generateStoryboard).toHaveBeenCalledTimes(1));
    const slot = recovery.storyboardPlanSlot(mocks.owner);
    const original = recovery.readRecovery<recovery.StoryboardPlanAttempt>(slot)!;
    expect(original).toMatchObject({ topic: edited, sourcePostBrief: brief, aspectRatio: '9:16', guidedVideoStory: true, promptVersion: 2 });
    first.unmount();
    await act(async () => request.reject(new Error('Utracona odpowiedź')));

    render(<StoryboardView fromPost />);
    expect(mocks.generateStoryboard).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Temat lub tekst scenopisu')).toHaveProperty('readOnly', true);
    fireEvent.click(screen.getByRole('button', { name: 'Wznów scenopis' }));
    await screen.findByRole('button', { name: 'Przygotuj ujęcia · do 200 kr.' });
    expect(mocks.generateStoryboard.mock.calls).toEqual([[edited, mocks.owner, original.id, 2], [edited, mocks.owner, original.id, 2]]);
    expect(screen.getByLabelText('Zapisany scenopis')).toHaveProperty('value', original.id);
    expect(recovery.readRecovery(slot)).toBeUndefined();
    expect(readStoryboardPostBrief(mocks.owner)).toBe('');
    const project = recovery.readRecovery(`storyboard-veo-project:${encodeURIComponent(mocks.owner)}:${original.id}`);
    expect(project).toMatchObject({ id: original.id, topic: edited });
    expect(project).not.toHaveProperty('sourcePostBrief');
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
  });

  it.each([false, true])('preserves a new post while another plan is pending (other tab: %s)', async fromOtherTab => {
    const brief = 'Nowy post do rolki';
    const previous = { id: 'existing-plan-id', topic: 'Starszy szkic', aspectRatio: '16:9' };
    const slot = recovery.storyboardPlanSlot(mocks.owner);
    saveStoryboardPostBrief(mocks.owner, brief);
    if (!fromOtherTab) recovery.writeRecovery(slot, previous);
    mocks.generateStoryboard.mockResolvedValue([{ sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Ujęcie' }]);
    render(<StoryboardView fromPost />);
    if (fromOtherTab) {
      recovery.writeRecovery(slot, previous);
      fireEvent.click(screen.getByRole('button', { name: 'Utwórz scenopis Video Story' }));
    }
    const resume = await screen.findByRole('button', { name: 'Wznów wcześniejszy scenopis' });
    const field = screen.getByLabelText('Temat lub tekst scenopisu');
    expect(field).toHaveProperty('value', brief);
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    expect(mocks.generateStoryboard).not.toHaveBeenCalled();
    fireEvent.click(resume);
    const create = await screen.findByRole('button', { name: 'Utwórz scenopis Video Story' });
    expect(mocks.generateStoryboard).toHaveBeenCalledExactlyOnceWith(previous.topic, mocks.owner, previous.id, undefined);
    expect(screen.getByLabelText('Temat lub tekst scenopisu')).toHaveProperty('value', brief);
    expect(readStoryboardPostBrief(mocks.owner)).toBe(brief);
    expect(recovery.readRecovery(slot)).toBeUndefined();
    expect(screen.getByRole('button', { name: '9:16 Pion (Reels)' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(create);
    await screen.findByRole('button', { name: 'Przygotuj ujęcia · do 200 kr.' });
    expect(mocks.generateStoryboard).toHaveBeenNthCalledWith(2, brief, mocks.owner, expect.not.stringMatching(previous.id), 2);
    expect(readStoryboardPostBrief(mocks.owner)).toBe('');
  });

  it('resumes a pre-upgrade storyboard plan with its original request format', async () => {
    const attempt = { id: 'old-plan-id', topic: 'Starszy scenopis', aspectRatio: '9:16', guidedVideoStory: true };
    recovery.writeRecovery(recovery.storyboardPlanSlot(mocks.owner), attempt);
    mocks.generateStoryboard.mockResolvedValue([
      { sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Starsze ujęcie' },
    ]);
    render(<StoryboardView fromPost />);
    fireEvent.click(screen.getByRole('button', { name: 'Wznów scenopis' }));
    await screen.findByText('Starsze ujęcie');
    expect(mocks.generateStoryboard).toHaveBeenCalledExactlyOnceWith(attempt.topic, mocks.owner, attempt.id, undefined);
  });

  it('unlocks the text when the server has settled a plan rejection', async () => {
    saveStoryboardPostBrief(mocks.owner, 'Scenopis do poprawki');
    mocks.generateStoryboard.mockRejectedValueOnce(Object.assign(new Error('Scenopis odrzucony'), { settledRequest: true }));
    render(<StoryboardView fromPost />);
    fireEvent.click(screen.getByRole('button', { name: 'Utwórz scenopis Video Story' }));
    await screen.findByText('Scenopis odrzucony');
    expect(screen.getByLabelText('Temat lub tekst scenopisu')).toHaveProperty('readOnly', false);
    expect(recovery.readRecovery(recovery.storyboardPlanSlot(mocks.owner))).toBeUndefined();
    expect(readStoryboardPostBrief(mocks.owner)).toBe('Scenopis do poprawki');
  });

  it('plays only the most recently selected narration and closes audio when leaving the editor', async () => {
    const first = Promise.withResolvers<Blob>();
    const second = Promise.withResolvers<Blob>();
    const source = { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), buffer: null, onended: null };
    const createBufferSource = vi.fn(() => source);
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('AudioContext', class {
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      decodeAudioData = vi.fn().mockResolvedValue({});
      createBufferSource = createBufferSource;
      close = close;
    });
    mocks.sceneNarration.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { unmount } = render(<StoryboardView />);
    const [playFirst, playSecond] = screen.getAllByRole('button', { name: 'Odsłuchaj narrację' });
    fireEvent.click(playFirst);
    await waitFor(() => expect(mocks.sceneNarration).toHaveBeenCalledTimes(1));
    fireEvent.click(playSecond);
    await waitFor(() => expect(mocks.sceneNarration).toHaveBeenCalledTimes(2));

    await act(async () => second.resolve(new Blob(['second'])));
    await waitFor(() => expect(source.start).toHaveBeenCalledTimes(1));
    await act(async () => first.resolve(new Blob(['first'])));
    expect(createBufferSource).toHaveBeenCalledTimes(1);
    unmount();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('orders selected clips in sequence, stops after the current scene and never reorders the finished clip', async () => {
    const pending = Promise.withResolvers<unknown>();
    const scenes = [1, 2].map(sceneNumber => ({
      sceneNumber, narrationText: 'Lektor', visualDescription: `Ujęcie ${sceneNumber}`, veoPrompt: `Camera shot ${sceneNumber}`,
    }));
    recovery.persistProject(mocks.owner, { id: 'selected-clips', topic: 'Ujęcia między scenami', aspectRatio: '9:16', scenes });
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner), 'selected-clips');
    const video = (name: string) => ({
      name, done: true, response: { generatedVideos: [{ video: { uri: 'https://example.test/' + name + '.mp4' } }] },
    });
    mocks.generateVideoFromText.mockImplementationOnce(() => pending.promise).mockResolvedValueOnce(video('second'));
    const view = render(<StoryboardView />);
    fireEvent.click(screen.getByText('Przygotuj ujęcia Veo dla wybranych scen'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Scena 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Scena 2' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Otwórz montaż po zakończeniu kolejki' }));
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Przygotuj ujęcia · do 400 kr.' }));
    await waitFor(() => expect(mocks.generateVideoFromText).toHaveBeenCalledOnce());
    expect(mocks.generateVideoFromText.mock.calls[0].slice(0, 2)).toEqual(['Camera shot 1', '9:16']);
    fireEvent.click(screen.getByRole('button', { name: 'Zatrzymaj po tej scenie' }));
    await act(async () => pending.resolve(video('first')));
    await screen.findByText(/Zatrzymano po bieżącej scenie/);
    expect(mocks.generateVideoFromText).toHaveBeenCalledOnce();
    expect(mocks.saveStoryboardVideo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      visualDescription: 'Ujęcie 1', narrationText: 'Lektor',
    }));
    expect(screen.getByRole('button', { name: 'Zmontuj cały storyboard' }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Przejdź do montażu' }));
    const montage = screen.getByRole('button', { name: 'Zamknij montaż' });
    expect(montage.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(montage);
    fireEvent.click(montage);
    fireEvent.click(screen.getByRole('button', { name: 'Przygotuj ujęcia · do 200 kr.' }));
    await screen.findByText('Klipy gotowe do montażu: 1 z 1.');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Zamknij montaż' }));
    expect(mocks.generateVideoFromText.mock.calls.map(call => call[0])).toEqual(['Camera shot 1', 'Camera shot 2']);
    expect(mocks.saveStoryboardVideo).toHaveBeenCalledTimes(2);
    view.unmount();
    render(<StoryboardView />);
    fireEvent.click(screen.getByText('Ujęcia Veo do montażu'));
    fireEvent.click(screen.getByRole('button', { name: 'Przejdź do montażu' }));
    expect(screen.getByRole('button', { name: 'Zamknij montaż' }).getAttribute('aria-expanded')).toBe('true');
    expect(mocks.generateVideoFromText).toHaveBeenCalledTimes(2);
  });

  it('restores the unstarted queue selection and settings after reopening the guided project', () => {
    const scenes = [1, 2].map(sceneNumber => ({ sceneNumber, narrationText: 'Lektor', visualDescription: `Ujęcie ${sceneNumber}` }));
    recovery.persistProject(mocks.owner, { id: 'queue-settings', topic: 'Ujęcia', guidedVideoStory: true, scenes });
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner), 'queue-settings');
    const view = render(<StoryboardView />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Scena 2' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Otwórz montaż po zakończeniu kolejki' }));
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'veo-3.1-fast-generate-preview' } });
    fireEvent.change(screen.getByLabelText('Długość klipu'), { target: { value: '6' } });

    view.unmount();
    render(<StoryboardView />);
    expect(screen.getByRole('checkbox', { name: 'Scena 1' })).toHaveProperty('checked', true);
    expect(screen.getByRole('checkbox', { name: 'Scena 2' })).toHaveProperty('checked', false);
    expect(screen.getByRole('checkbox', { name: 'Otwórz montaż po zakończeniu kolejki' })).toHaveProperty('checked', false);
    expect(screen.getByLabelText('Model')).toHaveProperty('value', 'veo-3.1-fast-generate-preview');
    expect(screen.getByLabelText('Długość klipu')).toHaveProperty('value', '6');
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
  });

  it('updates the Video Story cost when another tab finishes a clip', async () => {
    const owner = mocks.owner;
    const project = 'queue-other-tab-ready';
    const scenes = [{ sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Ujęcie 1' }];
    recovery.persistProject(owner, { id: project, topic: 'Wspólna kolejka', guidedVideoStory: true, scenes });
    recovery.writeRecovery(recovery.recoverySlot(owner), project);
    recovery.writeRecovery(JSON.stringify(['storyboard-montage-v1', owner, project]), { ...montageDraft(scenes, '9:16'), voice: false });
    render(<StoryboardView />);
    await screen.findByRole('button', { name: 'Utwórz Video Story MP4 · do 200 kr.' });
    const ready: recovery.VeoAttempt = {
      key: 'existing-veo-clip-key', prompt: 'Ujęcie 1', aspectRatio: '9:16', duration: 4, model: 'veo-3.1-lite-generate-preview',
      operation: { name: 'ready', done: true, response: { generatedVideos: [{ video: { uri: 'https://example.test/ready.mp4' } }] } },
      librarySaved: true,
    };
    const slot = recovery.recoverySlot(owner, project, 1);
    recovery.writeVeoAttempt(slot, ready);
    fireEvent(window, new StorageEvent('storage', { key: recovery.recoverySlot('other-owner', project, 1) }));
    expect(screen.getByRole('button', { name: 'Utwórz Video Story MP4 · do 200 kr.' })).toBeTruthy();
    fireEvent(window, new StorageEvent('storage', { key: slot, newValue: null }));
    await screen.findByRole('button', { name: 'Utwórz Video Story MP4 · bez opłaty' });
    expect(screen.queryByRole('button', { name: 'Przygotuj ujęcia · do 200 kr.' })).toBeNull();
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
  });

  it.each(['Wznów wybrane zadania', 'Sprawdź to samo zadanie'])(
    'does not send a paid job from %s if the zero-cost operation is no longer in the journal', async action => {
    const owner = mocks.owner;
    const project = 'zero-cost-race';
    const scenes = [{ sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Ujęcie 1' }];
    recovery.persistProject(owner, { id: project, topic: 'Wspólna kolejka', guidedVideoStory: true, scenes });
    recovery.writeRecovery(recovery.recoverySlot(owner), project);
    const slot = recovery.recoverySlot(owner, project, 1);
    const attempt: recovery.VeoAttempt = {
      key: 'existing-veo-operation', prompt: 'Ujęcie 1', aspectRatio: '9:16', duration: 4, model: 'veo-3.1-lite-generate-preview',
    };
    recovery.writeVeoAttempt(slot, { ...attempt, operation: { name: 'running-veo', done: false } });
    render(<StoryboardView />);
    const resume = screen.getByRole('button', { name: action });
    recovery.writeVeoAttempt(slot, attempt);
    fireEvent.click(resume);
    await screen.findByText(/Sprawdź koszt przed wznowieniem/);
    expect(screen.getByRole('button', { name: 'Przygotuj ujęcia · do 200 kr.' })).toBeTruthy();
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
  });

  it('stops before sending a pending order created in another tab after the queue cost was approved', async () => {
    const first = Promise.withResolvers<unknown>();
    const scenes = [1, 2].map(sceneNumber => ({ sceneNumber, narrationText: 'Lektor', visualDescription: `Ujęcie ${sceneNumber}` }));
    recovery.persistProject(mocks.owner, { id: 'queue-race', topic: 'Równoległa kolejka', guidedVideoStory: true, scenes });
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner), 'queue-race');
    mocks.generateVideoFromText.mockReturnValueOnce(first.promise);
    render(<StoryboardView />);
    fireEvent.click(screen.getByRole('button', { name: 'Przygotuj ujęcia · do 400 kr.' }));
    await waitFor(() => expect(mocks.generateVideoFromText).toHaveBeenCalledTimes(1));
    recovery.writeVeoAttempt(recovery.recoverySlot(mocks.owner, 'queue-race', 2), {
      key: 'other-operation-key', prompt: 'Ujęcie 2', aspectRatio: '16:9', model: 'veo-3.1-fast-generate-preview', duration: 8,
    });
    await act(async () => first.resolve({ name: 'first', done: true, response: { generatedVideos: [{ video: { uri: 'https://example.test/one.mp4' } }] } }));
    await screen.findByText(/Zatrzymano na scenie 2/);
    expect(screen.getByText(/Sprawdź koszt przed wznowieniem/)).toBeTruthy();
    expect(mocks.generateVideoFromText).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('orders only missing materials in guided export even when the library fails: %s', async libraryFails => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const project = 'guided-mixed-materials';
    const owner = mocks.owner;
    const scenes = [1, 2, 3, 4].map(sceneNumber => ({ sceneNumber, narrationText: 'Lektor ' + sceneNumber, visualDescription: 'Ujęcie ' + sceneNumber }));
    recovery.persistProject(owner, { id: project, topic: 'Ujęcia', guidedVideoStory: true, scenes });
    recovery.writeRecovery(recovery.recoverySlot(owner), project);
    const draft = montageDraft(scenes, '9:16');
    draft.cuts[0].video = { key: 'own-clip', name: 'Własny klip' };
    draft.cuts[1].omitted = true;
    draft.cuts[2].audio = { key: 'own-voice', name: 'Własne nagranie' };
    draft.cuts[3].video = { key: 'own-clip', name: 'Własny klip' };
    const slot = JSON.stringify(['storyboard-montage-v1', owner, project]);
    recovery.writeRecovery(slot, draft);
    for (const key of ['own-clip', 'own-voice', narrationKey(owner, project, 1, scenes[0].narrationText)]) {
      await saveRecording(key, new Blob(['fixture']));
    }
    mocks.generateVideoFromText.mockResolvedValue({ name: 'third', done: true,
      response: { generatedVideos: [{ video: libraryFails
        ? { privateVideoPath: owner + '/post-videos/' + crypto.randomUUID() + '.mp4' }
        : { uri: 'https://example.test/three.mp4' } }] } });
    if (libraryFails) mocks.saveStoryboardVideo.mockRejectedValueOnce(new Error('Biblioteka chwilowo nie odpowiada'));
    render(<StoryboardView />);
    const publish = await screen.findByRole('button', { name: 'Utwórz Video Story MP4 · do 210 kr.' });
    expect(screen.getByText('Ujęcia do 200 kr. · brakujące nagrania lektora do 10 kr. · eksport bez opłaty.')).toBeTruthy();
    fireEvent.click(publish);
    await screen.findByText(libraryFails ? 'Ujęcia gotowe do montażu. Zapis w bibliotece do ponowienia dla scen: 3.'
      : 'Ujęcia gotowe do montażu.');
    expect(screen.getByRole('button', { name: 'Zamknij montaż' })).toBeTruthy();
    const stored = recovery.readRecovery<recovery.VeoAttempt>(recovery.recoverySlot(owner, project, 3));
    expect(stored?.operation?.name).toBe('third');
    expect(Boolean(stored?.librarySaved)).toBe(!libraryFails);
    expect(mocks.generateVideoFromText.mock.calls.map(call => call[0])).toEqual(['Ujęcie 3']);
    expect(mocks.getVideoOperationStatus).not.toHaveBeenCalled();
    expect(mocks.codec).toHaveBeenCalledWith(expect.objectContaining({ width: 720, height: 1280, muted: false }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows a library error and can refresh without treating the error as an empty library', async () => {
    mocks.fetchVideoLibrary.mockRejectedValueOnce(new Error('library offline'));
    render(<StoryboardView />);

    const message = await screen.findByRole('alert');
    expect(message.textContent).toBe('Nie udało się wczytać biblioteki wideo.');
    expect(screen.queryByText('W bibliotece nie ma jeszcze filmów.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Zmontuj cały storyboard' }).hasAttribute('disabled')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Odśwież' }));
    await screen.findByText('W bibliotece nie ma jeszcze filmów.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.fetchVideoLibrary).toHaveBeenCalledTimes(2);
  });

  it('starts Lite 4s by default and resumes the same operation without another paid generation', async () => {
    render(<StoryboardView />);
    expect((screen.getByLabelText('Model') as HTMLSelectElement).value).toBe('veo-3.1-lite-generate-preview');
    expect((screen.getByLabelText('Długość klipu') as HTMLSelectElement).value).toBe('4');

    fireEvent.click(screen.getAllByRole('button', { name: 'Generuj Kadr Wideo' })[0]);
    await waitFor(() => expect(mocks.generateVideoFromText).toHaveBeenCalledOnce());
    expect(mocks.generateVideoFromText).toHaveBeenCalledWith(
      expect.any(String), '16:9', 'video-test-user', 4, 'veo-3.1-lite-generate-preview', expect.any(String), 'storyboard'
    );

    await screen.findByRole('button', { name: 'Sprawdź to samo zadanie' }, { timeout: 6000 });
    cleanup();
    render(<StoryboardView />);
    const resumeButton = await screen.findByRole('button', { name: 'Sprawdź to samo zadanie' });
    fireEvent.click(resumeButton);

    await waitFor(() => expect(screen.getByTestId('video-player')).toBeTruthy(), { timeout: 6000 });
    await waitFor(() => expect(mocks.saveStoryboardVideo).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'video-test-user',
      operationName: 'projects/test/locations/us-central1/operations/123',
      sourceUrl: 'https://storage.example/video.mp4',
      aspectRatio: '16:9',
    })));
    expect(screen.getByRole('button', { name: 'Nałóż tekst w Remotion' })).toBeTruthy();
    expect(mocks.getVideoOperationStatus).toHaveBeenCalledTimes(2);
    expect(mocks.getVideoOperationStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ operationToken: 'signed-operation-token' }), 'video-test-user', expect.anything(), 'storyboard'
    );
    expect(mocks.generateVideoFromText).toHaveBeenCalledOnce();
  }, 15000);
  it('keeps a playable take across a replacement order, reload and provider failure', async () => {
    const owner = mocks.owner;
    const project = 'keep-ready-take';
    const scenes = [{ sceneNumber: 1, narrationText: 'Opis', visualDescription: 'Ujęcie 1' }];
    recovery.persistProject(owner, { id: project, topic: 'Ujęcia', scenes });
    recovery.writeRecovery(recovery.recoverySlot(owner), project);
    const slot = recovery.recoverySlot(owner, project, 1);
    const readyKey = 'original-ready-take';
    const path = owner + '/post-videos/' + crypto.randomUUID() + '.mp4';
    recovery.writeVeoAttempt(slot, {
      key: readyKey, prompt: 'Ujęcie 1', aspectRatio: '9:16', model: 'veo-3.1-lite-generate-preview', duration: 4,
      librarySaved: true, operation: { name: 'ready', done: true,
        response: { generatedVideos: [{ video: { uri: 'https://example.test/temporary', privateVideoPath: path } }] } },
    });
    const pending = Promise.withResolvers<never>();
    mocks.generateVideoFromText.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
      name: 'failed', done: true, error: { message: 'Próba zakończona błędem' },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const view = render(<StoryboardView />);
    fireEvent.click(screen.getByRole('button', { name: 'Zamów nowe płatne ujęcie' }));
    await screen.findByText('Poprzednie ujęcie jest dostępne.');
    const stored = recovery.readRecovery<recovery.VeoAttempt>(slot);
    expect(stored?.key).not.toBe(readyKey);
    expect(stored?.previousTake?.video).toEqual({ privateVideoPath: path });
    expect(selectedVideo(montageDraft(scenes, '9:16').cuts[0], stored)).toMatchObject({ key: readyKey, privateVideoPath: path });
    view.unmount();
    await act(async () => pending.reject(new Error('Utracono połączenie')));
    render(<StoryboardView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sprawdź nowe ujęcie' }));
    await screen.findAllByText('Próba zakończona błędem');
    expect(screen.getByText('Poprzednie ujęcie jest dostępne.')).toBeTruthy();
    expect(mocks.generateVideoFromText.mock.calls[1]).toEqual(mocks.generateVideoFromText.mock.calls[0]);
  });

  it('replays a lost start response with the original key and settings and retries only library saving', async () => {
    const start = Promise.withResolvers<never>();
    mocks.generateVideoFromText.mockImplementationOnce(() => start.promise).mockResolvedValueOnce({
      name: 'models/veo/operations/done', done: true,
      response: { generatedVideos: [{ video: { uri: 'https://storage.example/done.mp4' } }] },
    });
    mocks.saveStoryboardVideo.mockRejectedValueOnce(new Error('Zapis niedostępny'));
    render(<StoryboardView />);
    const button = screen.getAllByRole('button', { name: 'Generuj Kadr Wideo' })[0];
    act(() => { button.click(); button.click(); });
    await waitFor(() => expect(mocks.generateVideoFromText).toHaveBeenCalledOnce());
    await act(async () => start.reject(new Error('Utracono odpowiedź')));
    cleanup();
    render(<StoryboardView />);
    fireEvent.click(screen.getByRole('button', { name: /9:16 Pion/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sprawdź to samo zadanie' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ponów zapis klipu' }));
    await waitFor(() => expect(mocks.saveStoryboardVideo).toHaveBeenCalledTimes(2));
    expect(mocks.generateVideoFromText.mock.calls[1]).toEqual(mocks.generateVideoFromText.mock.calls[0]);
    expect(mocks.generateVideoFromText).toHaveBeenCalledTimes(2);
    expect(mocks.getVideoOperationStatus).not.toHaveBeenCalled();
  });

  it('replays the original Polish clip request when the scene now has an English prompt', async () => {
    const scene = { sceneNumber: 1, narrationText: 'Lektor', visualDescription: 'Powolny najazd', veoPrompt: 'Slow push-in' };
    const project = { id: 'older-start', topic: 'Rolka', scenes: [scene] };
    const key = 'previous-start-key-123';
    recovery.persistProject(mocks.owner, project);
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner), project.id);
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner, project.id, 1), {
      key, prompt: scene.visualDescription, aspectRatio: '9:16', duration: 4, model: 'veo-3.1-lite-generate-preview', privateStorage: true,
    });
    mocks.generateVideoFromText.mockResolvedValueOnce({
      name: 'older-operation', done: true,
      response: { generatedVideos: [{ video: { uri: 'https://storage.example/older.mp4' } }] },
    });
    render(<StoryboardView />);
    fireEvent.click(screen.getByRole('button', { name: 'Sprawdź to samo zadanie' }));
    await waitFor(() => expect(mocks.saveStoryboardVideo).toHaveBeenCalledOnce());
    expect(mocks.generateVideoFromText).toHaveBeenCalledExactlyOnceWith(
      scene.visualDescription, '9:16', mocks.owner, 4, 'veo-3.1-lite-generate-preview', key, 'storyboard',
    );
  });

  it('recovers an already expired scene from private Storage without starting a new job', async () => {
    const scene = { sceneNumber: 1, narrationText: '', visualDescription: 'Zapisane ujęcie' };
    const project = { id: 'expired-clip', topic: 'Rolka', scenes: [scene] };
    const slot = recovery.recoverySlot(mocks.owner, project.id, 1);
    const operation = { name: 'projects/test/locations/us-central1/operations/123', operationToken: 'signed-operation-token' };
    const privateVideoPath = mocks.owner + '/post-videos/6eb2dbe4-58d2-40f4-9dc0-45e87226bcdb.mp4';
    recovery.persistProject(mocks.owner, project);
    recovery.writeRecovery(recovery.recoverySlot(mocks.owner), project.id);
    recovery.writeVeoAttempt(slot, {
      key: 'expired-start-key-123', prompt: scene.visualDescription, aspectRatio: '9:16', duration: 4,
      model: 'veo-3.1-lite-generate-preview', operation, terminalError: 'Minął czas na sprawdzenie zadania Veo.',
    });
    mocks.getVideoOperationStatus.mockReset()
      .mockRejectedValueOnce(new Error('Nie znaleziono zapisanego klipu'))
      .mockResolvedValueOnce({ ...operation, done: true, response: { generatedVideos: [{ video: { privateVideoPath } }] } });

    render(<StoryboardView />);
    fireEvent.click(screen.getByRole('button', { name: 'Sprawdź zapisany klip' }));
    expect(await screen.findByRole('button', { name: 'Sprawdź zapisany klip' })).toBeTruthy();
    expect(mocks.saveStoryboardVideo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sprawdź zapisany klip' }));

    await waitFor(() => expect(mocks.saveStoryboardVideo).toHaveBeenCalledOnce());
    expect(mocks.getVideoOperationStatus).toHaveBeenLastCalledWith(operation, mocks.owner, expect.any(AbortSignal), 'storyboard', true);
    expect(mocks.saveStoryboardVideo).toHaveBeenCalledWith(expect.objectContaining({ operationName: operation.name, privateVideoPath }));
    expect(recovery.readRecovery<recovery.VeoAttempt>(slot)?.librarySaved).toBe(true);
    expect(recovery.readRecovery<recovery.VeoAttempt>(slot)?.terminalError).toBeUndefined();
    expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
  });

  it('isolates a replacement storyboard and another account while a start is in flight', async () => {
    const start = Promise.withResolvers<unknown>();
    mocks.generateVideoFromText.mockImplementationOnce(() => start.promise);
    mocks.generateStoryboard.mockResolvedValue([{ sceneNumber: 1, narrationText: 'Druga scena', visualDescription: 'Drugi temat' }]);
    const view = render(<StoryboardView />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Generuj Kadr Wideo' })[0]);
    await waitFor(() => expect(mocks.generateVideoFromText).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Manifest Marki: Nowa Era Twórczości' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wyreżyseruj Scenopis AI' }));
    await screen.findByLabelText('Zapisany scenopis');
    await act(async () => start.resolve({ name: 'old', done: false }));
    expect(screen.queryByTestId('video-player')).toBeNull();
    expect(mocks.saveStoryboardVideo).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Zapisany scenopis'), { target: { value: 'sample' } });
    expect(await screen.findByRole('button', { name: 'Sprawdź to samo zadanie' })).toBeTruthy();
    mocks.owner = 'another-account';
    view.rerender(<StoryboardView />);
    expect(screen.queryByRole('button', { name: 'Sprawdź to samo zadanie' })).toBeNull();
    expect(screen.queryByLabelText('Zapisany scenopis')).toBeNull();
  });

  it('retains terminal provider failure on reload and requires a new paid order', async () => {
    mocks.generateVideoFromText.mockResolvedValueOnce({ name: 'failed', done: true, error: { message: 'Dostawca zakończył zadanie błędem' } });
    render(<StoryboardView />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Generuj Kadr Wideo' })[0]);
    await screen.findByRole('button', { name: 'Zamów nowe płatne ujęcie' });
    cleanup();
    render(<StoryboardView />);
    expect(screen.getByRole('alert').textContent).toContain('Dostawca');
    expect(screen.queryByRole('button', { name: 'Sprawdź to samo zadanie' })).toBeNull();
    expect(mocks.generateVideoFromText).toHaveBeenCalledOnce();
    expect(mocks.getVideoOperationStatus).not.toHaveBeenCalled();
  });

  it('does not start Veo if the request key cannot be saved', async () => {
    render(<StoryboardView />);
    const write = vi.spyOn(recovery, 'writeVeoAttempt').mockImplementation(() => { throw new Error('Brak miejsca'); });
    try {
      fireEvent.click(screen.getAllByRole('button', { name: 'Generuj Kadr Wideo' })[0]);
      await screen.findByText('Brak miejsca');
      expect(mocks.generateVideoFromText).not.toHaveBeenCalled();
    } finally { write.mockRestore(); }
  });

});

// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMontageBackup, importMontageBackup } from '@/components/storyboard/montageBackup';
import { montageDraft } from '@/components/storyboard/montageDraft';
import { emptyMontageHistory, montageSlot, readMontageRecovery } from '@/components/storyboard/montageRecovery';
import { narrationKey, readRecording, saveRecording } from '@/components/storyboard/montageTimeline';
import { listProjects, type VeoAttempt } from '@/components/storyboard/veoRecovery';

const owner = 'qa-owner';
const project = {
  id: 'original', topic: 'Rolka testowa',
  scenes: [
    { sceneNumber: 1, visualDescription: 'Ujęcie', narrationText: 'Tekst', veoPrompt: 'Wide camera shot' },
    { sceneNumber: 2, visualDescription: 'Ujęcie', narrationText: 'Tekst' },
  ],
};
const privateVideoPath = owner + '/post-videos/6eb2dbe4-58d2-40f4-9dc0-45e87226bcdb.mp4';
const signal = new AbortController().signal;

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('Blob', NodeBlob);
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

async function makeBackup() {
  const draft = montageDraft(project.scenes, '9:16');
  const old = structuredClone(draft);
  draft.music = { key: 'music', name: 'Podkład.wav', volume: 23 };
  old.music = { key: 'previous-music', name: 'Poprzedni.wav', volume: 15 };
  const voice = narrationKey(owner, project.id, 1, 'Tekst');
  draft.cuts[0] = { ...draft.cuts[0], video: { key: 'video', name: 'Klip.mp4' },
    trim: { sourceKey: 'video', start: 2, end: 24 }, clipAudio: { enabled: true, volume: 37 },
    captionTiming: { source: JSON.stringify([voice, 'Tekst', 24, ['Tekst']]), starts: { 0: 2 } } };
  draft.cuts[1].video = { key: 'private', name: 'Veo', privateVideoPath, url: 'https://example.invalid/?token=signed-secret' };
  draft.cuts[1].noVoice = true;
  old.cuts[0].audio = { key: 'previous-voice', name: 'Stary.wav' };
  await saveRecording('video', new Blob(['klip'], { type: 'video/mp4' }));
  await saveRecording(voice, new Blob(['lektor'], { type: 'audio/wav' }));
  await saveRecording('previous-voice', new Blob(['history'], { type: 'audio/wav' }));
  await saveRecording('music', new Blob(['music'], { type: 'audio/wav' }));
  await saveRecording('previous-music', new Blob(['previous music'], { type: 'audio/wav' }));
  return createMontageBackup({ owner, project, draft, history: {
    ...emptyMontageHistory, redo: [{ label: 'nagranie', scene: 1, draft: old }],
  }, attempts: {}, signal });
}

it('copies current and historical media and remaps trim and narration timing without retaining signed links', async () => {
  const file = await makeBackup();
  expect(await file.text()).not.toContain('signed-secret');
  const sourceVersion = { id: 'e8a10baf-9e7f-449b-a4c9-e001a5221738', label: 'Pierwszy eksport' };
  const imported = await importMontageBackup(file, owner, signal, sourceVersion);
  expect(imported.project.sourceVersion).toEqual(sourceVersion);
  expect(imported.project.scenes).toEqual(project.scenes);
  expect(listProjects(owner, project).find(item => item.id === imported.project.id)?.sourceVersion).toEqual(sourceVersion);
  expect(imported.project.id).not.toBe(project.id);
  expect(imported.missing).toEqual([]);
  const { draft, history } = readMontageRecovery(montageSlot(owner, imported.project.id), project.scenes, '9:16');
  const { video, trim, captionTiming } = draft.cuts[0];
  expect(trim?.sourceKey).toBe(video?.key);
  expect(await (await readRecording(video!.key))?.text()).toBe('klip');
  const newVoice = narrationKey(owner, imported.project.id, 1, 'Tekst');
  expect(JSON.parse(captionTiming!.source)[0]).toBe(newVoice);
  expect(await (await readRecording(newVoice))?.text()).toBe('lektor');
  expect(await (await readRecording(history.redo[0].draft.cuts[0].audio!.key))?.text()).toBe('history');
  expect(draft.music).toMatchObject({ name: 'Podkład.wav', volume: 23 });
  expect(draft.music?.key).not.toBe('music');
  expect(await (await readRecording(draft.music!.key))?.text()).toBe('music');
  expect(await (await readRecording(history.redo[0].draft.music!.key))?.text()).toBe('previous music');
  expect(draft.cuts[1].video?.privateVideoPath).toBe(privateVideoPath);
});

it('restores both private takes in a new draft for the original owner, without signed links', async () => {
  const previousPath = owner + '/post-videos/7eecb87f-2a1a-47e4-9654-22bb94993612.mp4';
  const draft = montageDraft(project.scenes, '9:16');
  draft.voice = false;
  draft.cuts[1].omitted = true;
  draft.cuts[0].video = { key: 'old', name: 'Veo', privateVideoPath: previousPath };
  draft.cuts[0].trim = { sourceKey: 'old', start: 2, end: 24 };
  const attempt: VeoAttempt = { key: 'new', prompt: '', aspectRatio: '9:16', duration: 4, model: 'veo-3.1-lite-generate-preview',
    previousTake: { key: 'old', aspectRatio: '9:16', video: { privateVideoPath: previousPath, uri: 'https://example.test/?token=old-signature' } },
    operation: { name: 'ready', done: true,
      response: { generatedVideos: [{ video: { privateVideoPath, uri: 'https://example.test/?token=new-signature' } }] } },
  };
  const file = await createMontageBackup({ owner, project, draft, attempts: { 1: attempt }, signal, history: emptyMontageHistory });
  expect(await file.text()).not.toContain('signature');
  const imported = await importMontageBackup(file, owner, signal);
  expect(imported.project.archivedTakes?.map(take => take.privateVideoPath)).toEqual([privateVideoPath, previousPath]);
  const restored = readMontageRecovery(montageSlot(owner, imported.project.id), imported.project.scenes, '9:16').draft;
  expect(restored.cuts[0].trim?.sourceKey).toBe(imported.project.archivedTakes?.[1].key);
  expect((await importMontageBackup(file, 'another-owner', signal)).project.archivedTakes).toBeUndefined();
});

it('leaves a private scene unavailable on a different account and rejects a truncated backup', async () => {
  const file = await makeBackup();
  await expect(importMontageBackup(file.slice(0, file.size - 1), 'other', signal)).rejects.toThrow();
  expect(listProjects('other', project)).toHaveLength(1);
  const imported = await importMontageBackup(file, 'other', signal);
  const { draft } = readMontageRecovery(montageSlot('other', imported.project.id), project.scenes, '9:16');
  expect(imported.missing).toEqual([2]);
  expect(draft.cuts[1].video?.privateVideoPath).toBeUndefined();
  expect(await (await readRecording(draft.cuts[0].video!.key))?.text()).toBe('klip');
});

it('keeps local clip and narration for an omitted scene in a library export backup', async () => {
  const draft = montageDraft(project.scenes, '9:16');
  draft.cuts[0].video = { key: 'included-video', name: 'Aktywny.mp4' };
  draft.cuts[1] = {
    ...draft.cuts[1], omitted: true, video: { key: 'omitted-video', name: 'Pominięty.mp4' },
    audio: { key: 'omitted-voice', name: 'Lektor.wav' },
    trim: { sourceKey: 'omitted-video', start: 5, end: 20 },
    clipAudio: { enabled: true, volume: 37 },
  };
  await saveRecording('included-video', new Blob(['older bytes'], { type: 'video/mp4' }));
  await saveRecording('omitted-video', new Blob(['omitted clip'], { type: 'video/mp4' }));
  await saveRecording('omitted-voice', new Blob(['voice'], { type: 'audio/wav' }));
  const fetchRendered = vi.fn().mockResolvedValue({
    ok: true, blob: async () => new Blob(['rendered clip'], { type: 'video/mp4' }),
  });
  vi.stubGlobal('fetch', fetchRendered);

  const file = await createMontageBackup({
    owner, project, draft, history: emptyMontageHistory, attempts: {}, signal,
    renderedMedia: new Map([['included-video', 'blob:active-clip']]),
    timeline: { fps: 24, scenes: [{ id: 1, from: 0, frames: 24 }] },
  });
  const imported = await importMontageBackup(file, owner, signal);
  const { draft: restored } = readMontageRecovery(montageSlot(owner, imported.project.id), project.scenes, '9:16');
  const [included, omitted] = restored.cuts;
  expect(omitted.omitted).toBe(true);
  expect(omitted.trim).toEqual({ start: 5, end: 20, sourceKey: omitted.video!.key });
  expect(omitted.clipAudio).toEqual({ enabled: true, volume: 37 });
  expect(await (await readRecording(included.video!.key))?.text()).toBe('rendered clip');
  expect(await (await readRecording(omitted.video!.key))?.text()).toBe('omitted clip');
  expect(await (await readRecording(omitted.audio!.key))?.text()).toBe('voice');
  expect(fetchRendered).toHaveBeenCalledTimes(1);
});

it('keeps the private Veo clip of an omitted scene whose draft has no explicit clip selection', async () => {
  const draft = montageDraft(project.scenes, '9:16');
  draft.cuts[0].video = { key: 'frozen-export-source', name: 'Zmontowany.mp4' };
  draft.cuts[1].omitted = true;
  await saveRecording('frozen-export-source', new Blob(['clip'], { type: 'video/mp4' }));
  const operation = { done: true, response: { generatedVideos: [{ video: { privateVideoPath } }] } };
  const file = await createMontageBackup({
    owner, project, draft, history: emptyMontageHistory, signal, renderedMedia: new Map(),
    attempts: { 2: { key: 'private-veo', prompt: 'Ujęcie', model: 'veo-3.1-fast-generate-preview',
      aspectRatio: '9:16', duration: 4, operation } },
  });
  const imported = await importMontageBackup(file, owner, signal);
  const { draft: restored } = readMontageRecovery(montageSlot(owner, imported.project.id), project.scenes, '9:16');
  expect(restored.cuts[1]).toMatchObject({ omitted: true, video: { privateVideoPath } });
});

it('copies legacy URLs as media bytes, including omitted scenes, without writing their URLs', async () => {
  const draft = montageDraft(project.scenes, '9:16');
  const url = 'https://example.invalid/legacy.mp4?token=signed-value';
  draft.cuts[0].video = { key: 'active', name: 'Klip.mp4' };
  draft.cuts[1] = { ...draft.cuts[1], omitted: true, video: { key: 'legacy', url, name: 'Starszy.mp4' },
    trim: { sourceKey: 'legacy', start: 12, end: 36 } };
  const readyClip = { ok: true, blob: async () => new Blob(['ready clip bytes'], { type: 'video/mp4' }) };
  const fetchMedia = vi.fn().mockImplementation(async (path: string) => path === url
    ? new Response(new TextEncoder().encode('legacy clip bytes'), { headers: { 'Content-Type': 'video/mp4' } })
    : readyClip);
  vi.stubGlobal('fetch', fetchMedia);

  const file = await createMontageBackup({ owner, project, draft, history: emptyMontageHistory, attempts: {}, signal,
    renderedMedia: new Map([['active', 'blob:active']]) });
  const imported = await importMontageBackup(file, owner, signal);
  const { draft: restored } = readMontageRecovery(montageSlot(owner, imported.project.id), project.scenes, '9:16');
  const legacy = restored.cuts[1];
  expect(legacy.video?.url).toBeUndefined();
  expect(legacy.omitted).toBe(true);
  expect(legacy.trim).toEqual({ sourceKey: legacy.video?.key, start: 12, end: 36 });
  expect(await (await readRecording(legacy.video!.key))?.text()).toBe('legacy clip bytes');
  expect(await file.text()).not.toContain('signed-value');
  expect(fetchMedia).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }));

  fetchMedia.mockImplementation(async (path: string) => path === url
    ? new Response('gone', { status: 404 })
    : readyClip);
  const partial = await createMontageBackup({ owner, project, draft, history: emptyMontageHistory, attempts: {}, signal,
    renderedMedia: new Map([['active', 'blob:active']]) });
  const reopened = await importMontageBackup(partial, owner, signal);
  const { draft: afterFailure } = readMontageRecovery(montageSlot(owner, reopened.project.id), project.scenes, '9:16');
  expect(await (await readRecording(afterFailure.cuts[0].video!.key))?.text()).toBe('ready clip bytes');
  expect(await readRecording(afterFailure.cuts[1].video!.key)).toBeUndefined();
});

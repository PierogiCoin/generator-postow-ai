import { expect, it } from 'vitest';
import { compareStoryboardSnapshots, matchStoryboardNoteMoment, proposeStoryboardNoteTime, sceneTiming, storyboardNoteSceneId } from '@/components/storyboard/compareStoryboardSnapshots';

type Snapshot = Parameters<typeof compareStoryboardSnapshots>[0];

function version(order: number[], froms: number[], localKey: string, changed = false): Snapshot {
  const cuts = order.map(id => ({
    id, ending: 'freeze' as const, narrationText: '', captionsLinked: false,
    caption: id === 2 ? (changed ? 'Poprawione' : 'Pierwsze') : '',
    video: { key: localKey + id, name: 'Klip' },
    ...(id === 2 && {
      clipAudio: { enabled: true, volume: changed ? 60 : 37 },
      ...(changed && { trim: { start: 0, end: 36, sourceKey: localKey + id } }),
    }),
  }));
  return {
    manifest: {
      owner: 'owner', project: { id: localKey, topic: 'Rolka', scenes: [] },
      draft: { cuts, ratio: '9:16', voice: false }, history: { undo: [], redo: [] }, media: [],
      timeline: { fps: 24, scenes: order.map((id, i) => ({ id, from: froms[i], frames: (froms[i + 1] ?? 144) - froms[i] })) },
    },
    media: new Map(order.map(id => [localKey + id, new Blob(['same video ' + id])])),
  };
}

it('uses separate stored starts after reordering and compares local media across remapped keys', async () => {
  const a = version([1, 2, 3], [0, 48, 96], 'a');
  const b = version([3, 2, 1], [0, 24, 60], 'b', true);
  const { rows } = await compareStoryboardSnapshots(a, b, 'owner', new AbortController().signal);
  expect(rows.find(row => row.id === 2)).toEqual({
    id: 2, a: 2, b: 1, duration: 1.5, details: [
      'Przycięcie cały klip → 0–1,5 s', 'Zmieniono tekst napisów · „Pierwsze” → „Poprawione”', 'Głośność klipu 37% → 60%',
    ],
  });
  expect(rows.find(row => row.id === 1)?.details).toEqual(['Kolejność 1 → 3']);
});

it('shows an omitted scene without inventing a timestamp for the other version', async () => {
  const a = version([1, 2, 3], [0, 48, 96], 'a');
  const b = version([1, 3], [0, 48], 'b');
  const { rows } = await compareStoryboardSnapshots(a, b, 'owner', new AbortController().signal);
  expect(rows.find(row => row.id === 2)).toMatchObject({ id: 2, a: 2, b: undefined, details: ['Scena pominięta w poprawce'] });
});

it('reports changed backing gain across versions of the same track with different local IDs', async () => {
  const a = version([1], [0], 'a');
  const b = version([1], [0], 'b');
  a.manifest.draft.music = { key: 'old-music', name: 'Podkład.wav', volume: 15 };
  b.manifest.draft.music = { key: 'restored-music', name: 'Podkład.wav', volume: 30 };
  a.media.set('old-music', new Blob(['track']));
  b.media.set('restored-music', new Blob(['track']));
  const { globals } = await compareStoryboardSnapshots(a, b, 'owner', new AbortController().signal);
  expect(globals).toEqual(['Głośność podkładu 15% → 30%']);
});

it('moves notes with their scenes, clamps to the shorter cut, and leaves omitted scenes for manual entry', () => {
  const source = new Map([
    [1, { start: 0, duration: 2 }], [2, { start: 2, duration: 2 }], [3, { start: 4, duration: 2 }],
  ]);
  const target = new Map([[2, { start: 1, duration: 1.5 }], [1, { start: 2.5, duration: 2.5 }]]);
  expect(proposeStoryboardNoteTime(2700, source, target)).toBe(1700);
  expect(proposeStoryboardNoteTime(3950, source, target)).toBe(2499);
  expect(proposeStoryboardNoteTime(4000, source, target)).toBeUndefined();
  expect(proposeStoryboardNoteTime(2700, source, target, 1)).toBe(2500);
  expect(proposeStoryboardNoteTime(2700, source, target, 2)).toBe(1700);
  expect(proposeStoryboardNoteTime(6800, source, target, 2)).toBe(1000);
  expect(proposeStoryboardNoteTime(2700, source, target, 3)).toBeUndefined();
});

it('finds the note scene on each export timeline, including cuts and the last frame', async () => {
  const signal = new AbortController().signal;
  const a = await sceneTiming(version([1, 2], [0, 48], 'a'), 'owner', signal);
  const b = await sceneTiming(version([2, 1], [0, 48], 'b'), 'owner', signal);
  expect(storyboardNoteSceneId(2000, a)).toBe(2);
  expect(storyboardNoteSceneId(0, b)).toBe(2);
  expect(storyboardNoteSceneId(2000, b)).toBe(1);
  expect(storyboardNoteSceneId(6000, b)).toBe(1);
  expect(storyboardNoteSceneId(6001, b)).toBeUndefined();
  expect(storyboardNoteSceneId(6000, new Map([[1, { start: 0 }]]))).toBeUndefined();
});

it('matches the source frame after a start trim and rejects frames cut from either end', () => {
  const timings = { a: { start: 2, duration: 2 }, b: { start: 0, duration: 1 } };
  const clips = { shared: true, a: { start: 0, frames: 48, ending: 'freeze' as const },
    b: { start: 24, frames: 24, ending: 'freeze' as const } };
  expect(matchStoryboardNoteMoment(3500, 'a', timings, clips)).toEqual({ kind: 'matched', a: 3.5, b: 0.5 });
  expect(matchStoryboardNoteMoment(500, 'b', timings, clips)).toEqual({ kind: 'matched', a: 3.5, b: 0.5 });
  expect(matchStoryboardNoteMoment(2500, 'a', timings, clips)).toEqual({ kind: 'trimmed' });
  expect(matchStoryboardNoteMoment(3500, 'a', timings, { ...clips, b: { ...clips.b, frames: 12 } }))
    .toEqual({ kind: 'trimmed' });
  expect(matchStoryboardNoteMoment(3500, 'a', timings, { ...clips, shared: false })).toEqual({ kind: 'replaced' });
});

it('suggests the matching clip frame when copying a note after reordering and trimming', async () => {
  const a = version([1, 2], [0, 48], 'a');
  const b = version([2, 1], [0, 24], 'b');
  Object.assign(a.manifest.timeline!.scenes[1], { clipStart: 0, clipFrames: 48 });
  Object.assign(b.manifest.timeline!.scenes[0], { clipStart: 24, clipFrames: 24 });
  const signal = new AbortController().signal;
  const compare = () => compareStoryboardSnapshots(a, b, 'owner', signal);
  const { positionsA, positionsB, clipPairs } = await compare();

  expect(proposeStoryboardNoteTime(3500, positionsA, positionsB, undefined, clipPairs)).toBe(500);
  expect(proposeStoryboardNoteTime(2500, positionsA, positionsB, undefined, clipPairs)).toBe('trimmed');
  expect(proposeStoryboardNoteTime(5500, positionsA, positionsB, undefined, clipPairs)).toBe(958);
  expect(proposeStoryboardNoteTime(500, positionsA, positionsB, 2, clipPairs)).toBe(0);

  b.media.set('b2', new Blob(['new video 2']));
  const replacement = await compare();
  expect(proposeStoryboardNoteTime(3500, positionsA, positionsB, undefined, replacement.clipPairs)).toBe('replaced');
});

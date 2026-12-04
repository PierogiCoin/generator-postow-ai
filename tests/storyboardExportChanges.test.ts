import { describe, expect, it } from 'vitest';
import { montageDraft, needsSceneVoice } from '@/components/storyboard/montageDraft';
import { matchesMontageExport, montageClipKeys, montageExportChanges, montageExportFingerprint, montageFingerprint } from '@/components/storyboard/montageExportChanges';
import type { VeoAttempt } from '@/components/storyboard/veoRecovery';

const scenes = [1, 2, 3].map(sceneNumber => ({ sceneNumber, narrationText: `Scena ${sceneNumber}`, visualDescription: '' }));

describe('zmiany od ostatniego eksportu storyboardu', () => {
  it('describes edits by scene number, including the actual new sequence', () => {
    const previous = montageDraft(scenes, '9:16');
    const [first, second, third] = previous.cuts;
    const current = { ...previous, cuts: [
      { ...first, trim: { sourceKey: 'clip', start: 8, end: 38 } },
      { ...third, clipAudio: { enabled: true, volume: 35 } },
      { ...second, caption: 'Nowy napis', captionsLinked: false },
    ] };
    expect(montageExportChanges(montageFingerprint(previous), current, scenes)).toEqual([
      'Kolejność scen: 1 → 3 → 2', 'Przycięcie w scenie 1', 'Napisy w scenie 2', 'Miks dźwięku w scenie 3',
    ]);
  });

  it('ignores inactive audio controls and equivalent legacy data', () => {
    const previous = { ratio: '16:9' as const, voice: false, cuts: scenes.map(scene => ({ id: scene.sceneNumber, caption: scene.narrationText })) };
    const current = montageDraft(scenes, '16:9', previous);
    current.cuts[0].clipAudio = { enabled: false, volume: 80 };
    current.cuts[0].narrationText = 'Niewykorzystany tekst';
    current.cuts[0].captionsLinked = false;
    current.portraitFullHd = true;
    expect(montageExportChanges(JSON.stringify(previous), current, scenes)).toEqual([]);
  });

  it('keeps narration disabled per scene across recovery and only marks that scene’s mix', () => {
    const previous = montageDraft(scenes, '9:16');
    previous.cuts[0].audio = { key: 'voice', name: 'Narracja.wav' };
    previous.cuts[0].clipAudio = { enabled: true, volume: 37 };
    const current = montageDraft(scenes, '9:16', {
      ...previous, cuts: previous.cuts.map(cut => cut.id === 1 ? { ...cut, noVoice: true } : cut),
    });
    expect(needsSceneVoice(current.cuts[0], current.voice)).toBe(false);
    expect(needsSceneVoice(current.cuts[1], current.voice)).toBe(true);
    expect(current.cuts[0]).toMatchObject({ caption: 'Scena 1', audio: previous.cuts[0].audio, clipAudio: previous.cuts[0].clipAudio });
    expect(montageExportChanges(montageFingerprint(previous), current, scenes)).toEqual(['Miks dźwięku w scenie 1']);
  });

  it('separates omission from reordering and handles unreadable export snapshots', () => {
    const previous = montageDraft(scenes, '9:16');
    const [first, second, third] = previous.cuts;
    const current = { ...previous, cuts: [first, third, { ...second, omitted: true as const }] };
    expect(montageExportChanges(montageFingerprint(previous), current, scenes)).toEqual(['Pominięte sceny: 2']);
    expect(montageExportChanges('unreadable', current, scenes)).toBeNull();
  });

  it('distinguishes a new backing track from adjusting its gain', () => {
    const previous = montageDraft(scenes, '9:16');
    const music = { key: 'music', name: 'Podkład.wav', volume: 15 };
    const withMusic = { ...previous, music };
    expect(montageExportChanges(montageFingerprint(previous), withMusic, scenes)).toEqual(['Podkład muzyczny']);
    expect(montageExportChanges(montageFingerprint(withMusic), { ...withMusic, music: { ...music, volume: 0 } }, scenes))
      .toEqual(['Głośność podkładu']);
  });

  it('reuses the same rendered clips after link renewal and detects a replacement', () => {
    const draft = montageDraft(scenes.slice(0, 1), '9:16');
    const attempt = (key: string, signedUrl: string): VeoAttempt => ({
      key, prompt: '', aspectRatio: '9:16', duration: 4, model: 'veo-3.1-lite-generate-preview',
      operation: { name: key, done: true, response: { generatedVideos: [{
        video: { privateVideoPath: 'owner/post-videos/' + key + '.mp4', uri: signedUrl },
      }] } },
    });
    const previous = montageClipKeys(draft, { 1: attempt('first', 'https://example.test/first') });
    const renewed = montageClipKeys(draft, { 1: attempt('first', 'https://example.test/renewed') });
    const replacement = montageClipKeys(draft, { 1: attempt('second', 'https://example.test/second') });
    const saved = montageExportFingerprint(draft, previous);
    expect(matchesMontageExport(saved, draft, renewed)).toBe(true);
    expect(montageExportChanges(saved, draft, scenes.slice(0, 1), renewed)).toEqual([]);
    expect(matchesMontageExport(saved, draft, replacement)).toBe(false);
    expect(montageExportChanges(saved, draft, scenes.slice(0, 1), replacement)).toEqual(['Ujęcia w scenie 1']);
    const legacy = montageFingerprint(draft);
    expect(matchesMontageExport(legacy, draft, renewed)).toBe(false);
    expect(montageExportChanges(legacy, draft, scenes.slice(0, 1), renewed))
      .toEqual(['Nie można potwierdzić ujęć użytych w starszym eksporcie.']);
    draft.cuts[0].video = { key: 'first', name: 'Własny klip' };
    expect(matchesMontageExport(montageFingerprint(draft), draft, previous)).toBe(true);
  });
});

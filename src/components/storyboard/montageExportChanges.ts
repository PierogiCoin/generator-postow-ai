import type { Scene } from '@/types';
import { clipAudioGain, montageDraft, selectedVideo, type Cut, type Draft, type SavedDraft } from './montageDraft';
import { readCaptionBottom } from './captionTiming';
import { readFraming } from './sceneFraming';
import type { VeoAttempt } from './veoRecovery';

type ClipKeys = ReadonlyArray<readonly [number, string | null]>;
type SavedExport = SavedDraft & { renderedClips?: ClipKeys };

export function montageClipKeys(draft: Draft, attempts: Record<number, VeoAttempt | undefined>): ClipKeys {
  return draft.cuts.filter(cut => !cut.omitted)
    .map(cut => [cut.id, selectedVideo(cut, attempts[cut.id])?.key ?? null]);
}

export function montageFingerprint(draft: Draft): string {
  const { portraitFullHd, ...settings } = draft;
  return JSON.stringify(draft.ratio === '9:16' && portraitFullHd ? { ...settings, portraitFullHd } : settings);
}

export function montageExportFingerprint(draft: Draft, renderedClips: ClipKeys): string {
  const { portraitFullHd, ...settings } = draft;
  return JSON.stringify({ ...settings, ...(draft.ratio === '9:16' && portraitFullHd && { portraitFullHd }), renderedClips });
}

export function matchesMontageExport(fingerprint: string, draft: Draft, clips: ClipKeys): boolean {
  if (fingerprint === montageExportFingerprint(draft, clips)) return true;
  const byScene = new Map(clips);
  return fingerprint === montageFingerprint(draft) &&
    draft.cuts.filter(cut => !cut.omitted).every(cut => Boolean(cut.video && cut.video.key === byScene.get(cut.id)));
}

export function montageExportChanges(fingerprint: string, current: Draft, scenes: Scene[], clips?: ClipKeys): string[] | null {
  let previous: Draft;
  let previousClips: Map<number, string | null> | undefined;
  try {
    const saved = JSON.parse(fingerprint) as SavedExport | null;
    if (!saved || !Array.isArray(saved.cuts)) return null;
    previous = montageDraft(scenes, current.ratio, saved);
    if (saved.renderedClips) previousClips = new Map(saved.renderedClips);
  } catch {
    return null;
  }

  const changes: string[] = [];
  const before = new Map(previous.cuts.filter(cut => !cut.omitted).map(cut => [cut.id, cut]));
  const after = new Map(current.cuts.filter(cut => !cut.omitted).map(cut => [cut.id, cut]));
  const sharedOrderBefore = [...before.keys()].filter(id => after.has(id));
  const sharedOrderAfter = [...after.keys()].filter(id => before.has(id));
  if (sharedOrderBefore.some((id, index) => id !== sharedOrderAfter[index])) {
    changes.push(`Kolejność scen: ${[...after.keys()].join(' → ')}`);
  }
  const omitted = [...before.keys()].filter(id => !after.has(id));
  const restored = [...after.keys()].filter(id => !before.has(id));
  if (omitted.length) changes.push(`Pominięte sceny: ${omitted.join(', ')}`);
  if (restored.length) changes.push(`Przywrócone sceny: ${restored.join(', ')}`);

  function changedScenes(pick: (cut: Cut, draft: Draft) => unknown) {
    return sharedOrderAfter.filter(id => JSON.stringify(pick(before.get(id)!, previous)) !== JSON.stringify(pick(after.get(id)!, current)));
  }

  function addSceneChanges(label: string, ids: number[], globalChange = false) {
    if (ids.length) changes.push(`${label} w ${ids.length === 1 ? 'scenie' : 'scenach'} ${ids.join(', ')}`);
    if (globalChange && !ids.length) changes.push(label);
  }

  addSceneChanges('Przycięcie', changedScenes(cut => [cut.trim?.start, cut.trim?.end]));
  const captionPositionChanged = current.ratio === '9:16' && previous.ratio === '9:16' &&
    readCaptionBottom(previous.portraitCaptionBottom) !== readCaptionBottom(current.portraitCaptionBottom);
  addSceneChanges('Napisy', changedScenes(cut => [cut.caption, Object.entries(cut.captionTiming?.starts ?? {}).sort()]));
  if (captionPositionChanged) changes.push('Położenie napisów');
  addSceneChanges('Miks dźwięku', changedScenes((cut, draft) => [
    clipAudioGain(cut.clipAudio) ?? 0,
    draft.voice && !cut.noVoice ? (cut.audio ? ['plik', cut.audio.key] : ['tekst', cut.narrationText]) : null,
  ]), current.voice !== previous.voice || Boolean(current.voice && current.normalizeVoice) !== Boolean(previous.voice && previous.normalizeVoice));
  if (previous.music?.key !== current.music?.key) changes.push('Podkład muzyczny');
  else if (previous.music?.volume !== current.music?.volume) changes.push('Głośność podkładu');
  const currentClips = clips && new Map(clips);
  const clipChanges = currentClips
    ? sharedOrderAfter.filter(id => {
      const cut = before.get(id)!;
      const previousKey = previousClips?.get(id) ?? cut.video?.key;
      return cut.ending !== after.get(id)!.ending || (previousKey !== undefined && previousKey !== currentClips.get(id));
    })
    : changedScenes(cut => [cut.video?.key, cut.video?.url, cut.ending]);
  addSceneChanges('Ujęcia', clipChanges);
  if (currentClips && !previousClips && sharedOrderAfter.some(id => !before.get(id)?.video)) {
    changes.push('Nie można potwierdzić ujęć użytych w starszym eksporcie.');
  }
  if (previous.ratio !== current.ratio) changes.push('Format filmu');
  else {
    addSceneChanges('Kadrowanie', changedScenes((cut, draft) => readFraming(cut.framing?.[draft.ratio])));
    if (current.ratio === '9:16' && previous.portraitFullHd !== current.portraitFullHd) changes.push('Rozdzielczość eksportu');
  }
  return changes;
}

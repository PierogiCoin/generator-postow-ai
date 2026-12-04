import { clipAudioGain, needsSceneVoice, scriptProblem, selectedVideo, type Draft } from './montageDraft';
import { narrationKey } from './montageTimeline';
import type { VeoAttempt } from './veoRecovery';

export function guidedVideoMaterials(draft: Draft, owner: string, project: string, attempts: Record<number, VeoAttempt | undefined>) {
  const included = draft.cuts.filter(cut => !cut.omitted);
  const neededVeo = new Set<number>();
  const required: string[] = draft.music ? [draft.music.key] : [];
  const narration: string[] = [];
  let invalidScript = false;
  for (const cut of included) {
    const clip = selectedVideo(cut, attempts[cut.id]);
    if (!clip) neededVeo.add(cut.id);
    else if (!clip.privateVideoPath && !clip.url) required.push(clip.key);
    if (!draft.voice || cut.noVoice) continue;
    if (cut.audio) required.push(cut.audio.key);
    else if (scriptProblem(cut.narrationText)) invalidScript = true;
    else narration.push(narrationKey(owner, project, cut.id, cut.narrationText));
  }
  return {
    neededVeo, required, narration, invalidScript, hasScenes: included.length > 0,
    muted: !draft.music?.volume && !included.some(cut => needsSceneVoice(cut, draft.voice) || clipAudioGain(cut.clipAudio)),
  };
}

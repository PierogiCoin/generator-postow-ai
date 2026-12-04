import { generateSpeech } from '@/services/geminiService';
import { SCENE_SPEECH_MAX_CHARS } from '@/shared/storyboardSpeech';
import { videoDraftMedia } from '../postVideo/postVideoDraftMedia';
import { mediaMetadata, narrationKey, pcmWav, readRecording, saveRecording } from './montageTimeline';

// Allocate one request identity across tabs. Keep it until the audio is saved,
// including when the connection drops or the tab closes after server settlement.
async function speechAttempt(key: string, failed?: string) {
  const slot = 'speech-attempt:' + key;
  let identity: string;
  await videoDraftMedia('readwrite', store => {
    const read = store.get(slot);
    read.onsuccess = () => {
      identity = read.result;
      if (!identity || identity === failed) {
        identity = crypto.randomUUID();
        store.put(identity, slot);
      }
    };
    return read;
  });
  return identity!;
}

export async function sceneNarration(owner: string, project: string, scene: number, text: string, repairSignal?: AbortSignal) {
  const key = narrationKey(owner, project, scene, text);
  const saved = await readRecording(key);
  if (saved && !repairSignal) return saved;
  if (saved && repairSignal) {
    const url = URL.createObjectURL(saved);
    try {
      await mediaMetadata(url, 'audio', repairSignal);
      return saved;
    } catch {
      repairSignal.throwIfAborted();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  repairSignal?.throwIfAborted();
  if (owner === 'guest') throw new Error('Zaloguj się, aby wygenerować lektora.');
  if (!text.trim() || text.trim().length > SCENE_SPEECH_MAX_CHARS) {
    throw new Error(`Tekst lektora musi mieć od 1 do ${SCENE_SPEECH_MAX_CHARS} znaków.`);
  }
  const requestKey = await speechAttempt(key);
  try {
    const audio = pcmWav(await generateSpeech(text, owner, requestKey));
    await saveRecording(key, audio);
    window.dispatchEvent(new Event('storyboard-narration-saved'));
    return audio;
  } catch (error) {
    if (error instanceof Error) {
      if ('code' in error && error.code === 'IDEMPOTENCY_EXPIRED') {
        await speechAttempt(key, requestKey);
        throw new Error('Okno odczytu poprzedniego nagrania minęło. Jeśli wybierzesz ponowne wygenerowanie, może ono pobrać kredyty.', { cause: error });
      }
      if ('settledRequest' in error && error.settledRequest) await speechAttempt(key, requestKey);
    }
    throw error;
  }
}

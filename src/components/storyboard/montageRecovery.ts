import type { Scene } from '@/types';
import type { PostVideoAspectRatio } from '../postVideo/postVideoModel';
import { montageDraft, type Draft, type SavedDraft } from './montageDraft';
import { readRecovery, writeRecovery } from './veoRecovery';

export interface HistoryStep { label: string; scene?: number; batch?: object }
interface HistoryEntry extends HistoryStep { draft: Draft }
export interface MontageHistory { undo: HistoryEntry[]; redo: HistoryEntry[] }
export const emptyMontageHistory: MontageHistory = { undo: [], redo: [] };
export const montageHistoryLimit = 50;

export function montageSlot(owner: string, project: string) {
  return JSON.stringify(['storyboard-montage-v1', owner, project]);
}

export function readMontageRecovery(key: string, scenes: Scene[], ratio: PostVideoAspectRatio) {
  const saved = readRecovery<SavedDraft & { history?: unknown }>(key);
  const draft = montageDraft(scenes, ratio, saved);
  if (saved?.history === undefined) return { draft, history: emptyMontageHistory };

  try {
    const record = saved.history as { version: unknown; undo: unknown[]; redo: unknown[] } | null;
    if (record?.version !== 1 || !Array.isArray(record.undo) || !Array.isArray(record.redo) ||
      record.undo.length + record.redo.length > montageHistoryLimit) throw new Error('Invalid montage history');
    const decode = (value: unknown): HistoryEntry => {
      const entry = value as { draft?: SavedDraft; label?: unknown; scene?: unknown } | null;
      if (!entry || !Array.isArray(entry.draft?.cuts) || typeof entry.label !== 'string' || !entry.label ||
        (entry.scene !== undefined && (typeof entry.scene !== 'number' || !Number.isSafeInteger(entry.scene)))) {
        throw new Error('Invalid montage history entry');
      }
      return { draft: montageDraft(scenes, ratio, entry.draft), label: entry.label, scene: entry.scene as number | undefined };
    };
    return { draft, history: { undo: record.undo.map(decode), redo: record.redo.map(decode) } };
  } catch {
    return { draft, history: emptyMontageHistory, historyFailed: true };
  }
}

export function writeMontageRecovery(key: string, draft: Draft, history: MontageHistory) {
  const snapshot = ({ draft, label, scene }: HistoryEntry) => ({ draft, label, scene });
  // One storage write keeps the current draft and both stacks in sync. Gesture identities stay in memory.
  writeRecovery(key, { ...draft, history: { version: 1, undo: history.undo.map(snapshot), redo: history.redo.map(snapshot) } });
}

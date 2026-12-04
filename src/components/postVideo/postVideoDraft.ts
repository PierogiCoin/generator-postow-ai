import { z } from 'zod';
import { videoDraftMedia } from './postVideoDraftMedia';

const captionList = z.array(z.object({ id: z.string().max(100), startMs: z.number().finite(), endMs: z.number().finite(), text: z.string().max(300) })).max(120);

const schema = z.object({
  version: z.literal(1),
  pendingStoryboard: z.object({ source: z.string(), scenes: z.array(z.object({ sourceId: z.string(), headline: z.string().max(70), visual: z.string().max(300), layout: z.enum(['classic', 'background', 'split']), icon: z.enum(['none', 'sparkles', 'check', 'target', 'heart', 'arrow']) })) }).nullable().optional(),
  slides: z.array(z.object({ id: z.string().max(100), label: z.string().max(100), text: z.string(), originalText: z.string().optional(), visualBrief: z.string().max(300).optional(), durationSeconds: z.number().finite().optional(), layout: z.enum(['classic', 'background', 'split']).optional(), icon: z.enum(['none', 'sparkles', 'check', 'target', 'heart', 'arrow']).optional(), imageDataUrl: z.string().startsWith('data:image/').nullable().optional() })),
  brand: z.object({ background: z.string().regex(/^#[0-9a-f]{6}$/i), accent: z.string().regex(/^#[0-9a-f]{6}$/i), fontFamily: z.enum(['Arial', 'Georgia', 'Verdana']), logoDataUrl: z.string().startsWith('data:image/').nullable() }).optional(),
  aspectRatio: z.enum(['9:16', '16:9']).optional(),
  captions: captionList,
  captionsBeforeImport: captionList.optional(),
  brandName: z.string().max(36),
  imageDataUrl: z.string().startsWith('data:image/').nullable(),
  durableId: z.string().uuid().optional(),
  backgroundVideoUrl: z.string().url().refine((url) => /^https?:\/\//.test(url)).nullable(),
});
export type PostVideoDraft = z.infer<typeof schema>;

export function postVideoDraftKey(userId: string | undefined, source: string): string | null {
  if (!userId || userId === 'guest_user_demo') return null;
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
  return `post-video-draft:v1:${userId}:${(hash >>> 0).toString(16)}`;
}
export function readPostVideoDraft(key: string | null): PostVideoDraft | null {
  if (!key) return null;
  const raw = localStorage.getItem(key);
  return raw ? schema.parse(JSON.parse(raw)) : null;
}
export function writePostVideoDraft(key: string, draft: PostVideoDraft): void {
  localStorage.setItem(key, JSON.stringify(schema.parse(draft)));
}

const conflictPrefix = (key: string) => `${key}:conflict:`;

type VideoDraftCopy = { key: string; draft: PostVideoDraft; raw: string };
export type VideoDraftSession = { key: string; expected: string | null; materialized?: string; ownCopy?: string; pending?: Promise<boolean> };

export function readPostVideoDraftCopy(key: string): VideoDraftCopy | null {
  const raw = localStorage.getItem(key);
  return raw === null ? null : { key, raw, draft: schema.parse(JSON.parse(raw)) };
}

export function listPostVideoDraftCopies(key: string): VideoDraftCopy[] {
  return Object.keys(localStorage).filter(item => item.startsWith(conflictPrefix(key))).sort().flatMap(item => {
    try {
      const copy = readPostVideoDraftCopy(item);
      return copy ? [copy] : [];
    } catch {
      return [];
    }
  });
}

const INLINE_DRAFT_LIMIT = 256 * 1024;
const durableKey = (key: string) => `current:${key}`;

type DurableDraft = { key: string; raw: string; pointer: string };

function decodeDurableDraft(stored: DurableDraft, key: string, summaryOnly = false): VideoDraftCopy {
  if (stored.key !== key || typeof stored.pointer !== 'string') throw new Error('Nieprawidłowy zapis szkicu wideo.');
  return { key, raw: stored.pointer, draft: schema.parse(JSON.parse(summaryOnly ? stored.pointer : stored.raw)) };
}

async function readDurableDraft(key: string): Promise<DurableDraft | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  return videoDraftMedia('readonly', store => store.get(durableKey(key)));
}

export async function loadPostVideoDraft(key: string): Promise<VideoDraftCopy | null> {
  const stored = await readDurableDraft(key);
  if (stored) return decodeDurableDraft(stored, key);
  const copy = readPostVideoDraftCopy(key);
  return copy ? restorePostVideoDraftMedia(copy) : null;
}

export async function listRecoverablePostVideoDraftCopies(key: string): Promise<VideoDraftCopy[]> {
  const copies = new Map(listPostVideoDraftCopies(key).map(copy => [copy.key, copy]));
  if (typeof indexedDB !== 'undefined') {
    const prefix = durableKey(conflictPrefix(key));
    const records = await videoDraftMedia('readonly', store => store.getAll(IDBKeyRange.bound(prefix, `${prefix}￿`)));
    for (const record of records) {
      try { copies.set(record.key, decodeDurableDraft(record, record.key, true)); }
      catch { /* Other copies are still available. */ }
    }
  }
  return [...copies.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const discardMedia = (id: string) => { void videoDraftMedia('readwrite', store => store.delete(id)).catch(() => {}); };

async function restorePostVideoDraftMedia(copy: VideoDraftCopy): Promise<VideoDraftCopy> {
  const id = copy.draft.durableId;
  if (!id) return copy;
  const stored = await videoDraftMedia('readonly', store => store.get(id));
  if (stored?.key !== copy.key || typeof stored?.raw !== 'string') {
    // A concurrent writer may have committed a newer pointer and removed the previous payload.
    const current = readPostVideoDraftCopy(copy.key);
    if (current && current.raw !== copy.raw) {
      const next = current.draft.durableId
        ? await videoDraftMedia('readonly', store => store.get(current.draft.durableId!)) : null;
      if (!current.draft.durableId) return current;
      if (next?.key === current.key && typeof next?.raw === 'string') {
        return { ...current, draft: schema.parse(JSON.parse(next.raw)) };
      }
    }
    throw new Error('Nie udało się odczytać grafiki ze szkicu wideo.');
  }
  return { ...copy, draft: schema.parse(JSON.parse(stored.raw)) };
}

/**
 * The IndexedDB entry is authoritative once a draft needs durable storage.
 * The localStorage summary can lag behind after a browser crash.
 */
export function savePostVideoDraft(key: string, session: VideoDraftSession, draft: PostVideoDraft): Promise<boolean> {
  const parsed = schema.parse(draft);
  const raw = JSON.stringify(parsed);
  const locks = navigator.locks;
  const save = async () => {
    if (raw === (session.materialized ?? session.expected)) return session.key !== key;
    const durable = typeof indexedDB === 'undefined' ? undefined : await readDurableDraft(session.key);
    const current = durable?.pointer ?? localStorage.getItem(session.key);
    const fork = (!locks && session.ownCopy !== session.key) || current !== session.expected;
    const nextKey = fork ? `${conflictPrefix(key)}${Date.now()}-${crypto.randomUUID()}` : session.key;
    const previousId = !fork && session.expected ? schema.parse(JSON.parse(session.expected)).durableId : undefined;
    let pointer = raw;
    // Keep later revisions here even if removing images makes the draft small again.
    if (raw.length > INLINE_DRAFT_LIMIT || durable || previousId) {
      pointer = JSON.stringify({ ...parsed, durableId: crypto.randomUUID(), imageDataUrl: null,
        slides: parsed.slides.map(slide => ({ ...slide, imageDataUrl: undefined })),
        brand: parsed.brand && { ...parsed.brand, logoDataUrl: null } });
      await videoDraftMedia('readwrite', store => store.put({ key: nextKey, raw, pointer }, durableKey(nextKey)));
      try { localStorage.setItem(nextKey, pointer); }
      catch { /* Loading can find the complete draft directly in IndexedDB. */ }
      if (previousId && !durable) discardMedia(previousId);
    } else {
      localStorage.setItem(nextKey, raw);
    }
    session.key = nextKey;
    if (fork) session.ownCopy = nextKey;
    session.expected = pointer;
    session.materialized = raw;
    return nextKey !== key;
  };
  if (locks) return locks.request(key, save);
  // Without Web Locks, an editor only writes its own copies; queue its own asynchronous saves.
  session.pending = session.pending ? session.pending.catch(() => false).then(save) : save();
  return session.pending;
}

import { v5 as uuidv5 } from 'uuid';
import type { StoryboardSourceVersion } from '@/shared/storyboardSourceVersion';
import { getSupabase } from './supabaseClient';
import type { PostVideoAspectRatio, PostVideoCaption, VideoFileDetails } from '@/components/postVideo/postVideoModel';
import { PRIVATE_VIDEO_BUCKET, VIDEO_PLAYBACK_SECONDS, privateVideoPath, veoLibraryAssetId } from '@/shared/veoLibraryAsset';
import { storageObjectExists } from '@/shared/storageObjectExists';

const STORYBOARD_NOTE_COPY_NAMESPACE = 'f826be5a-0ef1-44ce-9ba2-d267bde440a7';
const VIDEO_LIBRARY_PAGE_SIZE = 6;
const MONTAGE_BACKUP_BUCKET = 'private-storyboard-backups';
export const MP4_LIBRARY_LIMIT = 150 * 1024 * 1024;
export const MONTAGE_BACKUP_LIMIT = MP4_LIBRARY_LIMIT;
const montageBackupPath = (userId: string, exportId: string) => `${userId}/${exportId}.storyboard`;

export const VEO_LIBRARY_CLIP_KINDS = ['veo-storyboard-source', 'veo-omni-source', 'veo-post-source'] as const;
export type VideoAssetKind = typeof VEO_LIBRARY_CLIP_KINDS[number] | 'remotion-export';

export interface VideoLibraryAsset {
  id: string;
  user_id: string;
  content_type: 'video';
  provider: string;
  prompt: string | null;
  result_url: string | null;
  playbackUnavailable?: boolean;
  searchMatch?: true;
  metadata: {
    assetKind?: VideoAssetKind;
    aspectRatio?: PostVideoAspectRatio;
    sceneNumber?: number;
    visualDescription?: string;
    narrationText?: string;
    brandName?: string;
    sourceVideoUrl?: string | null;
    postText?: string;
    captions?: PostVideoCaption[];
    createdBy?: string;
    privateVideoPath?: string;
    title?: string;
    storyboardId?: string;
    videoDetails?: VideoFileDetails;
    hasMontageBackup?: true;
    sourceVersion?: StoryboardSourceVersion;
  };
  created_at: string | null;
}

export type VideoLibraryCursor = Pick<VideoLibraryAsset, 'created_at' | 'id'>;

export interface VideoLibraryPage {
  assets: VideoLibraryAsset[];
  nextCursor: VideoLibraryCursor | null;
}

export function groupStoryboardExports(assets: VideoLibraryAsset[]) {
  const cards = new Map<string, [VideoLibraryAsset, ...VideoLibraryAsset[]]>();
  for (const asset of assets) {
    const { assetKind, createdBy, storyboardId } = asset.metadata;
    const hasStoryboard = assetKind === 'remotion-export' && createdBy === 'storyboard-montage' &&
      typeof storyboardId === 'string' && storyboardId.trim();
    const key = hasStoryboard ? `storyboard:${storyboardId}` : `asset:${asset.id}`;
    const versions = cards.get(key);
    if (versions) versions.push(asset);
    else cards.set(key, [asset]);
  }
  return cards;
}

export interface SaveStoryboardVideoInput {
  userId: string;
  operationName: string;
  sourceUrl?: string;
  privateVideoPath?: string;
  aspectRatio: PostVideoAspectRatio;
  sceneNumber: number;
  visualDescription: string;
  narrationText: string;
  signal?: AbortSignal;
}

export interface SaveRemotionExportInput {
  userId: string;
  exportId: string;
  file: Blob;
  aspectRatio: PostVideoAspectRatio;
  postText: string;
  brandName: string;
  sourceVideoUrl: string | null;
  captions?: PostVideoCaption[];
  createdBy?: 'storyboard-montage';
  title?: string;
  storyboardId?: string;
  videoDetails?: VideoFileDetails;
  sourceVersion?: StoryboardSourceVersion;
  montageBackup?: Blob;
  signal?: AbortSignal;
}

type VideoResolution = Pick<VideoFileDetails, 'width' | 'height'>;

export function storyboardDownloadName(resolution?: VideoResolution): string {
  if (!resolution || !Number.isSafeInteger(resolution.width) || resolution.width <= 0 ||
    !Number.isSafeInteger(resolution.height) || resolution.height <= 0) return 'storyboard.mp4';
  return `storyboard-${resolution.width}x${resolution.height}.mp4`;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function videoLibraryQuery(userId: string) {
  return getSupabase()
    .from('generated_content')
    .select('id,user_id,content_type,provider,prompt,result_url,metadata,created_at')
    .eq('user_id', userId)
    .eq('content_type', 'video')
    .neq('metadata->>assetKind', '')
    .or('result_url.neq."",metadata->>privateVideoPath.neq.""')
    .order('created_at', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false });
}

export async function fetchVideoLibrary(userId: string, { cursor, signal, assetKinds }: {
  cursor?: VideoLibraryCursor;
  signal?: AbortSignal;
  assetKinds?: readonly VideoAssetKind[];
} = {}): Promise<VideoLibraryPage> {
  if (!userId) return { assets: [], nextCursor: null };
  const query = videoLibraryQuery(userId);
  if (assetKinds?.length) query.in('metadata->>assetKind', assetKinds);
  if (cursor) {
    if (cursor.created_at === null) {
      query.is('created_at', null).lt('id', cursor.id);
    } else {
      query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id}),created_at.is.null`);
    }
  }
  const pageQuery = query.limit(VIDEO_LIBRARY_PAGE_SIZE + 1);
  const { data, error } = await (signal ? pageQuery.abortSignal(signal) : pageQuery);

  if (error) throw error;
  signal?.throwIfAborted();
  const rows = (data ?? []) as VideoLibraryAsset[];
  const page = rows.slice(0, VIDEO_LIBRARY_PAGE_SIZE);
  const assets = await Promise.all(page.map(asset => refreshLibraryVideoPlayback(userId, asset, signal)));
  signal?.throwIfAborted();
  const last = page.at(-1);
  const nextCursor = rows.length > VIDEO_LIBRARY_PAGE_SIZE && last
    ? { created_at: last.created_at, id: last.id }
    : null;
  return { assets, nextCursor };
}

export async function searchVideoLibrary(userId: string, text: string, signal: AbortSignal): Promise<VideoLibraryPage> {
  const search = text.trim().toLocaleLowerCase('pl-PL');
  if (!userId || !search) return { assets: [], nextCursor: null };
  const batchSize = 200;
  async function collect<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
    const rows: T[] = [];
    for (let from = 0; ; from += batchSize) {
      signal.throwIfAborted();
      const { data, error } = await read(from, from + batchSize - 1);
      if (error) throw error;
      if (data) rows.push(...data);
      if (!data || data.length < batchSize) return rows;
    }
  }
  // PostgREST treats an asterisk in LIKE filters as an alias for %. Verify the literal
  // substring against returned titles and names before including them in results.
  const pattern = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
  const includes = (value?: string) => value?.toLocaleLowerCase('pl-PL').includes(search);
  const [titleRows, nameRows] = await Promise.all([
    collect<VideoLibraryAsset>((from, to) => videoLibraryQuery(userId).ilike('metadata->>title', pattern).range(from, to).abortSignal(signal)),
    collect<{ export_id: string; name: string }>((from, to) => getSupabase().from('storyboard_export_names').select('export_id,name')
      .eq('user_id', userId).ilike('name', pattern).order('export_id').range(from, to).abortSignal(signal)),
  ]);
  const matches = new Map(titleRows.filter(asset => includes(asset.metadata.title)).map(asset => [asset.id, asset]));
  const namedIds = nameRows.filter(row => includes(row.name) && !matches.has(row.export_id)).map(row => row.export_id);
  for (let i = 0; i < namedIds.length; i += 50) {
    const rows = await collect<VideoLibraryAsset>((from, to) => videoLibraryQuery(userId)
      .in('id', namedIds.slice(i, i + 50)).range(from, to).abortSignal(signal));
    for (const asset of rows) matches.set(asset.id, asset);
  }
  const results = new Map(matches);
  const storyboardIds = [...groupStoryboardExports([...matches.values()]).keys()]
    .filter(key => key.startsWith('storyboard:')).map(key => key.slice('storyboard:'.length));
  for (let i = 0; i < storyboardIds.length; i += 50) {
    const siblings = await collect<VideoLibraryAsset>((from, to) => videoLibraryQuery(userId)
      .eq('metadata->>assetKind', 'remotion-export').eq('metadata->>createdBy', 'storyboard-montage')
      .in('metadata->>storyboardId', storyboardIds.slice(i, i + 50)).range(from, to).abortSignal(signal));
    for (const asset of siblings) results.set(asset.id, asset);
  }
  const ordered = [...results.values()].sort((a, b) =>
    (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.id.localeCompare(a.id));
  const assets: VideoLibraryAsset[] = [];
  for (let i = 0; i < ordered.length; i += batchSize) {
    assets.push(...await Promise.all(ordered.slice(i, i + batchSize).map(asset =>
      refreshLibraryVideoPlayback(userId, matches.has(asset.id) ? { ...asset, searchMatch: true } : asset, signal))));
  }
  signal.throwIfAborted();
  return { assets, nextCursor: null };
}

async function waitForVideoRequest<T>(request: () => PromiseLike<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return request();
  signal.throwIfAborted();
  let abort: () => void = () => undefined;
  const interrupted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([request(), interrupted]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function signStorageObject(bucketName: string, path: string, seconds: number, signal?: AbortSignal, download?: string) {
  const timeout = AbortSignal.timeout(6000);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  return waitForVideoRequest(() => {
    const bucket = getSupabase().storage.from(bucketName);
    return download ? bucket.createSignedUrl(path, seconds, { download }) : bucket.createSignedUrl(path, seconds);
  }, deadline);
}

export async function getPrivateVideoPlaybackUrl(userId: string, path: string, signal?: AbortSignal): Promise<string> {
  if (!userId || !path.startsWith(`${userId}/post-videos/`)) throw new Error('Nieprawidłowa ścieżka prywatnego filmu.');
  const { data, error } = await signStorageObject(PRIVATE_VIDEO_BUCKET, path, VIDEO_PLAYBACK_SECONDS, signal);
  if (error || !data?.signedUrl) throw new Error('Nie udało się otworzyć prywatnego filmu.');
  return data.signedUrl;
}

async function withLibraryPlaybackUrl(userId: string, asset: VideoLibraryAsset, signal?: AbortSignal): Promise<VideoLibraryAsset> {
  const path = asset.metadata?.privateVideoPath;
  if (!path) return asset;
  return { ...asset, result_url: await getPrivateVideoPlaybackUrl(userId, path, signal), playbackUnavailable: false };
}

export async function refreshLibraryVideoPlayback(userId: string, asset: VideoLibraryAsset, signal?: AbortSignal): Promise<VideoLibraryAsset> {
  try { return await withLibraryPlaybackUrl(userId, asset, signal); }
  catch {
    signal?.throwIfAborted();
    return { ...asset, result_url: null, playbackUnavailable: true };
  }
}

export async function getPrivateVideoDownloadUrl(userId: string, asset: VideoLibraryAsset, detectedResolution?: VideoResolution): Promise<string> {
  const path = asset.metadata.privateVideoPath;
  if (asset.user_id !== userId || !path || path !== `${userId}/post-videos/${asset.id}.mp4`) {
    throw new Error('Nie można pobrać tego filmu.');
  }
  const download = storyboardDownloadName(asset.metadata.videoDetails ?? detectedResolution);
  try {
    const { data, error } = await signStorageObject(PRIVATE_VIDEO_BUCKET, path, 300, undefined, download);
    if (!error && data?.signedUrl) return data.signedUrl;
  } catch {
    // A signing deadline and a rejected request both allow a fresh attempt.
  }
  throw new Error('Nie udało się przygotować pobrania filmu. Spróbuj ponownie.');
}

async function findVideoAsset(userId: string, id: string, signal?: AbortSignal): Promise<VideoLibraryAsset | null> {
  const query = getSupabase()
    .from('generated_content')
    .select('id,user_id,content_type,provider,prompt,result_url,metadata,created_at')
    .eq('id', id)
    .eq('user_id', userId);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();

  if (error) throw error;
  return data as VideoLibraryAsset | null;
}

export async function fetchStoryboardVersion(userId: string, id: string, signal: AbortSignal) {
  if (!userId || !isUuid(id)) return null;
  const asset = await findVideoAsset(userId, id, signal);
  if (!asset || asset.metadata?.assetKind !== 'remotion-export' ||
      asset.metadata.createdBy !== 'storyboard-montage') return null;
  return refreshLibraryVideoPlayback(userId, asset, signal);
}

export async function hasSavedRemotionExport(userId: string, exportId: string, signal?: AbortSignal): Promise<boolean> {
  const asset = await findVideoAsset(userId, exportId, signal);
  return asset?.metadata?.assetKind === 'remotion-export';
}

export async function fetchPrimaryStoryboardExport(userId: string, storyboardId: string, signal: AbortSignal): Promise<VideoLibraryAsset | null> {
  const { data, error } = await getSupabase()
    .from('storyboard_primary_exports')
    .select('export_id')
    .eq('user_id', userId)
    .eq('storyboard_id', storyboardId)
    .abortSignal(signal)
    .maybeSingle();

  if (error) throw error;
  return data ? findVideoAsset(userId, data.export_id, signal) : null;
}

export async function setPrimaryStoryboardExport(userId: string, storyboardId: string, exportId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('storyboard_primary_exports')
    .upsert({ user_id: userId, storyboard_id: storyboardId, export_id: exportId }, { onConflict: 'user_id,storyboard_id' });
  if (error) throw error;
}

export const storyboardExportNameLimit = 80;
export const storyboardNoteLimit = 500;

export async function fetchStoryboardExportArchive(userId: string, ids: string[], signal: AbortSignal): Promise<Record<string, boolean>> {
  const { data, error } = await getSupabase().from('storyboard_export_archive').select('export_id')
    .eq('user_id', userId).in('export_id', ids).abortSignal(signal);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map(row => [row.export_id, true]));
}

export async function setStoryboardExportArchived(userId: string, exportId: string, archived: boolean): Promise<void> {
  const table = getSupabase().from('storyboard_export_archive');
  const { error } = archived
    ? await table.upsert({ user_id: userId, export_id: exportId }, { onConflict: 'export_id', ignoreDuplicates: true })
    : await table.delete().eq('user_id', userId).eq('export_id', exportId);
  if (error) throw error;
}

export interface StoryboardExportNote {
  id: string;
  export_id: string;
  position_ms: number;
  scene_id?: number | null;
  body: string;
  resolved: boolean;
  copied_from_note_id?: string | null;
  copy_source?: {
    exportId: string;
    positionMs: number;
    createdAt: string | null;
    name: string | null;
  } | null;
}

const storyboardExportNoteColumns = 'id,export_id,position_ms,scene_id,body,resolved,copied_from_note_id,copy_source';

export async function fetchStoryboardNoteOriginal(userId: string, noteId: string, exportId: string, signal: AbortSignal) {
  const { data, error } = await getSupabase().from('storyboard_export_notes').select('body')
    .eq('user_id', userId).eq('id', noteId).eq('export_id', exportId).abortSignal(signal).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const asset = await findVideoAsset(userId, exportId, signal);
  if (asset?.metadata.assetKind !== 'remotion-export' || asset.metadata.createdBy !== 'storyboard-montage') return null;
  const playable = await withLibraryPlaybackUrl(userId, asset, signal);
  return { body: data.body as string, url: playable.result_url };
}

export interface StoryboardNoteCopy {
  note: StoryboardExportNote;
  positionMs: number;
}

export async function copyStoryboardExportNotes(userId: string, exportId: string, copies: StoryboardNoteCopy[], linkedVersion = false): Promise<StoryboardExportNote[]> {
  if (!copies.length) return [];
  const rows = copies.map(({ note, positionMs }) => {
    const body = note.body.trim();
    if (
      note.resolved || note.export_id === exportId || !body || Array.from(body).length > storyboardNoteLimit ||
      !Number.isSafeInteger(positionMs) || positionMs < 0 || positionMs > 2147483647
    ) throw new Error('Niepoprawna notatka do skopiowania.');
    const identity = linkedVersion ? ['linked-version', userId, exportId, note.id] : [userId, exportId, note.id, positionMs, body];
    const id = uuidv5(JSON.stringify(identity), STORYBOARD_NOTE_COPY_NAMESPACE);
    return { id, export_id: exportId, user_id: userId, position_ms: positionMs, body, copied_from_note_id: note.id };
  });
  const table = getSupabase().from('storyboard_export_notes');
  const { data, error } = await table.upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select(storyboardExportNoteColumns);
  if (!error && data?.length === rows.length) return data;

  // A retry can return an empty response if the previous request already inserted the copies.
  const existing = await table.select(storyboardExportNoteColumns).eq('user_id', userId).eq('export_id', exportId)
    .in('id', rows.map(row => row.id));
  if (!existing.error && existing.data?.length === rows.length) return existing.data;
  if (linkedVersion && (error?.code === '23505' || !error)) {
    const saved = await table.select(storyboardExportNoteColumns).eq('user_id', userId).eq('export_id', exportId)
      .eq('linked_version_copy', true).in('copied_from_note_id', [...new Set(copies.map(copy => copy.note.id))]);
    if (!saved.error && saved.data?.length === rows.length) return saved.data;
  }
  throw error ?? existing.error ?? new Error('Nie udało się potwierdzić zapisu kopii notatek.');
}

export async function fetchOpenStoryboardNoteCount(userId: string, exportId: string, signal: AbortSignal): Promise<number> {
  const { count, error } = await getSupabase().from('storyboard_export_notes').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).eq('export_id', exportId).eq('resolved', false).abortSignal(signal);
  if (error) throw error;
  if (count === null) throw new Error('Brak liczby otwartych notatek.');
  return count;
}

export async function fetchStoryboardExportNotes(userId: string, ids: string[], signal: AbortSignal): Promise<StoryboardExportNote[]> {
  const { data, error } = await getSupabase().from('storyboard_export_notes').select(storyboardExportNoteColumns)
    .eq('user_id', userId).in('export_id', ids).order('position_ms').order('id').abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}

export async function fetchStoryboardNoteCopyTimes(userId: string, exportId: string, signal: AbortSignal): Promise<Map<string, number[]>> {
  const pageSize = 200;
  const times = new Map<string, number[]>();
  let lastId: string | undefined;
  for (;;) {
    const query = getSupabase().from('storyboard_export_notes').select('id,copied_from_note_id,position_ms')
      .eq('user_id', userId).eq('export_id', exportId).not('copied_from_note_id', 'is', null)
      .order('id').limit(pageSize).abortSignal(signal);
    if (lastId) query.gt('id', lastId);
    const { data, error } = await query;
    if (error) throw error;
    const rows = data ?? [];
    for (const row of rows) {
      const positions = times.get(row.copied_from_note_id);
      if (positions) positions.push(row.position_ms);
      else times.set(row.copied_from_note_id, [row.position_ms]);
    }
    if (rows.length < pageSize) break;
    lastId = rows[rows.length - 1].id;
  }
  times.forEach(positions => positions.sort((a, b) => a - b));
  return times;
}

export async function addStoryboardExportNote(userId: string, exportId: string, positionMs: number, text: string, id: string): Promise<StoryboardExportNote> {
  const body = text.trim();
  if (!body || Array.from(body).length > storyboardNoteLimit || !Number.isSafeInteger(positionMs) || positionMs < 0) {
    throw new Error('Niepoprawna notatka.');
  }
  const table = getSupabase().from('storyboard_export_notes');
  const row = { id, export_id: exportId, user_id: userId, position_ms: positionMs, body };
  const { data, error } = await table.insert(row).select(storyboardExportNoteColumns).single();
  if (!error) return data;
  const existing = await table.select(storyboardExportNoteColumns).eq('user_id', userId).eq('id', id).maybeSingle();
  if (existing.data?.export_id === exportId && existing.data.position_ms === positionMs && existing.data.body === body) return existing.data;
  throw error;
}

export async function setStoryboardExportNoteResolved(userId: string, id: string, resolved: boolean): Promise<StoryboardExportNote> {
  return updateStoryboardExportNote(userId, id, { resolved });
}

export async function assignStoryboardNoteScene(userId: string, id: string, sceneId: number | null): Promise<StoryboardExportNote> {
  if (sceneId !== null && (!Number.isSafeInteger(sceneId) || sceneId <= 0 || sceneId > 2_147_483_647)) {
    throw new Error('Nieprawidłowy numer sceny.');
  }
  return updateStoryboardExportNote(userId, id, { scene_id: sceneId });
}

export async function editStoryboardExportNote(userId: string, id: string, text: string): Promise<StoryboardExportNote> {
  const body = text.trim();
  if (!body || Array.from(body).length > storyboardNoteLimit) throw new Error('Niepoprawna notatka.');
  return updateStoryboardExportNote(userId, id, { body });
}

async function updateStoryboardExportNote(userId: string, id: string,
  changes: { body: string } | { resolved: boolean } | { scene_id: number | null }): Promise<StoryboardExportNote> {
  const { data, error } = await getSupabase().from('storyboard_export_notes').update(changes)
    .eq('user_id', userId).eq('id', id).select(storyboardExportNoteColumns).single();
  if (error) throw error;
  return data;
}

export async function fetchStoryboardExportNames(userId: string, ids: string[], signal: AbortSignal): Promise<Record<string, string>> {
  const { data, error } = await getSupabase().from('storyboard_export_names').select('export_id,name')
    .eq('user_id', userId).in('export_id', ids).abortSignal(signal);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map(row => [row.export_id, row.name]));
}

export async function saveStoryboardExportName(userId: string, exportId: string, value: string): Promise<string> {
  const name = value.trim();
  if (Array.from(name).length > storyboardExportNameLimit) throw new Error('Nazwa wersji może mieć najwyżej 80 znaków.');
  const table = getSupabase().from('storyboard_export_names');
  const { error } = name
    ? await table.upsert({ user_id: userId, export_id: exportId, name }, { onConflict: 'export_id' })
    : await table.delete().eq('user_id', userId).eq('export_id', exportId);
  if (error) throw error;
  return name;
}

async function insertVideoAsset(asset: Omit<VideoLibraryAsset, 'created_at'>, signal?: AbortSignal): Promise<VideoLibraryAsset> {
  const read = () => waitForVideoRequest(() => findVideoAsset(asset.user_id, asset.id, signal), signal);
  const existing = await read();
  signal?.throwIfAborted();
  if (existing) return existing;

  const query = getSupabase()
    .from('generated_content')
    .insert(asset)
    .select('id,user_id,content_type,provider,prompt,result_url,metadata,created_at');
  const { data, error } = await waitForVideoRequest(() => (signal ? query.abortSignal(signal) : query).single(), signal);
  signal?.throwIfAborted();

  if (!error && data) return data as VideoLibraryAsset;

  // A retry can race with the first successful insert. Read back the stable id
  // instead of creating a second library entry or charging for generation.
  const afterInsert = await read();
  if (afterInsert) return afterInsert;
  throw error ?? new Error('Nie udało się zapisać filmu w bibliotece.');
}

export async function saveStoryboardVideo(input: SaveStoryboardVideoInput): Promise<VideoLibraryAsset> {
  const { signal } = input;
  const id = veoLibraryAssetId(input.userId, input.operationName);
  if (input.privateVideoPath && input.privateVideoPath !== privateVideoPath(input.userId, id)) {
    throw new Error('Klip Veo ma nieprawidłową ścieżkę prywatnego zapisu.');
  }
  if (!input.privateVideoPath && !input.sourceUrl) throw new Error('Brakuje adresu klipu Veo.');
  const existing = await waitForVideoRequest(() => findVideoAsset(input.userId, id, signal), signal);
  signal?.throwIfAborted();
  if (existing) return existing;

  return insertVideoAsset({
    id,
    user_id: input.userId,
    content_type: 'video',
    provider: 'google-vertex-veo',
    prompt: input.visualDescription,
    result_url: input.privateVideoPath ? null : input.sourceUrl ?? null,
    metadata: {
      assetKind: 'veo-storyboard-source',
      aspectRatio: input.aspectRatio,
      sceneNumber: input.sceneNumber,
      visualDescription: input.visualDescription,
      narrationText: input.narrationText,
      createdBy: 'storyboard',
      ...(input.privateVideoPath && { privateVideoPath: input.privateVideoPath }),
    },
  }, signal);
}

export async function saveStandaloneVeoVideo(input: {
  userId: string;
  operationName: string;
  path: string;
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  purpose: 'omni' | 'post';
}): Promise<VideoLibraryAsset> {
  const id = veoLibraryAssetId(input.userId, input.operationName);
  if (input.path !== privateVideoPath(input.userId, id)) throw new Error('Klip Veo ma nieprawidłową ścieżkę prywatnego zapisu.');
  return insertVideoAsset({
    id, user_id: input.userId, content_type: 'video', provider: 'google-vertex-veo', prompt: input.prompt, result_url: null,
    metadata: { assetKind: input.purpose === 'omni' ? 'veo-omni-source' : 'veo-post-source', createdBy: input.purpose, aspectRatio: input.aspectRatio,
      visualDescription: input.prompt, privateVideoPath: input.path },
  });
}

export async function downloadStoryboardMontage(userId: string, asset: VideoLibraryAsset, signal: AbortSignal) {
  if (!userId || asset.user_id !== userId || !isUuid(asset.id) || !asset.metadata.hasMontageBackup ||
      asset.metadata.assetKind !== 'remotion-export' || asset.metadata.createdBy !== 'storyboard-montage') {
    throw new Error('Kopia montażu tej wersji jest niedostępna.');
  }
  signal.throwIfAborted();
  let signedUrl: string;
  try {
    const { data, error } = await signStorageObject(MONTAGE_BACKUP_BUCKET, montageBackupPath(userId, asset.id), 60, signal);
    if (error || !data?.signedUrl) throw error ?? new Error('Brak podpisanego linku.');
    signedUrl = data.signedUrl;
  } catch (cause) {
    signal.throwIfAborted();
    throw new Error('Nie udało się uzyskać linku do kopii montażu. Ponów odczyt.', { cause });
  }
  signal.throwIfAborted();
  const response = await fetch(signedUrl, { signal, credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw new Error('Nie udało się pobrać kopii montażu tej wersji.');
  return response.blob();
}

async function ensureExportFile(
  bucket: string, path: string, file: Blob,
  options: { contentType: string; cacheControl: string }, signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const storage = getSupabase().storage.from(bucket);
  const exists = () => waitForVideoRequest(() => storageObjectExists(storage, path, signal), signal);
  if (await exists()) return;
  signal?.throwIfAborted();
  try {
    const { error } = await waitForVideoRequest(() => storage.upload(path, file, { ...options, upsert: false }), signal);
    signal?.throwIfAborted();
    if (error) throw error;
  } catch (error) {
    signal?.throwIfAborted();
    // The upload may have committed even if the client lost its response.
    if (!await exists()) throw error;
  }
}

export async function saveRemotionExport(input: SaveRemotionExportInput): Promise<VideoLibraryAsset> {
  const { signal } = input;
  signal?.throwIfAborted();
  if (!isUuid(input.exportId)) throw new Error('Nieprawidłowy identyfikator eksportu.');
  if (!input.userId || input.userId === 'guest_user_demo') throw new Error('Zaloguj się, aby zapisać film w bibliotece.');
  if (!input.file.type.startsWith('video/') || input.file.size === 0 || input.file.size > MP4_LIBRARY_LIMIT) {
    throw new Error('Plik wideo jest pusty albo przekracza limit 150 MB.');
  }

  const backup = input.montageBackup;
  if (backup && (input.createdBy !== 'storyboard-montage' || backup.type !== 'application/octet-stream' ||
      !backup.size || backup.size > MONTAGE_BACKUP_LIMIT)) {
    throw new Error('Kopia montażu jest nieprawidłowa albo przekracza limit 150 MB.');
  }
  const existing = await waitForVideoRequest(() => findVideoAsset(input.userId, input.exportId, signal), signal);
  signal?.throwIfAborted();
  if (existing) return existing;

  if (backup) {
    await ensureExportFile(MONTAGE_BACKUP_BUCKET, montageBackupPath(input.userId, input.exportId), backup, {
      contentType: backup.type, cacheControl: '0',
    }, signal);
  }
  const path = `${input.userId}/post-videos/${input.exportId}.mp4`;
  await ensureExportFile(PRIVATE_VIDEO_BUCKET, path, input.file, {
    contentType: 'video/mp4', cacheControl: '3600',
  }, signal);

  signal?.throwIfAborted();
  const source = input.sourceVersion;
  const sourceVersion = input.createdBy === 'storyboard-montage' && source &&
    isUuid(source.id) && source.id !== input.exportId && source.label.trim()
    ? { id: source.id, label: source.label.trim().slice(0, 120) } : undefined;

  return insertVideoAsset({
    id: input.exportId,
    user_id: input.userId,
    content_type: 'video',
    provider: 'remotion',
    prompt: input.postText,
    result_url: null,
    metadata: {
      assetKind: 'remotion-export',
      aspectRatio: input.aspectRatio,
      postText: input.postText,
      captions: input.captions ?? [],
      brandName: input.brandName,
      sourceVideoUrl: input.sourceVideoUrl,
      createdBy: input.createdBy ?? 'post-video-studio',
      privateVideoPath: path,
      title: input.title?.trim() || undefined,
      storyboardId: input.storyboardId || undefined,
      videoDetails: input.videoDetails,
      ...(backup && { hasMontageBackup: true }),
      ...(sourceVersion && { sourceVersion }),
    },
  }, signal);
}

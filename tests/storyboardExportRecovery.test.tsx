// @vitest-environment happy-dom
import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import { IDBFactory } from 'fake-indexeddb';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useMontageExport } from '@/components/storyboard/useMontageExport';
import * as storage from '@/components/postVideo/postVideoExportStorage';
import { MONTAGE_BACKUP_LIMIT } from '@/services/videoLibraryService';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('protects an existing export and offers the newly rendered file even when local storage is full', async () => {
  const previous = new Blob(['previous'], { type: 'video/mp4' });
  const current = new Blob(['current'], { type: 'video/mp4' });
  const create = vi.fn().mockReturnValueOnce('blob:previous').mockReturnValueOnce('blob:current');
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() });
  vi.spyOn(storage, 'readVideoExport').mockResolvedValue({ key: 'project', blob: previous, fingerprint: 'one', revision: 3 });
  const write = vi.spyOn(storage, 'writeVideoExport').mockRejectedValue(new Error('QuotaExceededError'));
  const { result } = renderHook(() => useMontageExport('project'));
  await waitFor(() => expect(result.current.download?.url).toBe('blob:previous'));
  await act(() => result.current.save(current, 'two', new AbortController().signal));
  expect(write).toHaveBeenCalledWith('project', current, 'two', 3, expect.anything());
  expect(result.current.download?.url).toBe('blob:current');
  expect(result.current.message).toContain('Gotowy film możesz pobrać teraz.');
  expect(create.mock.calls).toEqual([[previous], [current]]);
});

it('keeps a downloadable MP4 after remount without storing the oversized archive', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('URL', { createObjectURL: vi.fn().mockReturnValue('blob:local-mp4'), revokeObjectURL: vi.fn() });
  const mp4 = new Blob(['video'], { type: 'video/mp4' });
  const archive = new Blob(['large archive'], { type: 'application/octet-stream' });
  Object.defineProperty(archive, 'size', { value: MONTAGE_BACKUP_LIMIT + 1 });
  const hook = renderHook(() => useMontageExport('large-archive'));
  await waitFor(() => expect(hook.result.current.load?.failed).toBe(false));
  await act(() => hook.result.current.save(mp4, 'source', new AbortController().signal, undefined, archive));
  expect(hook.result.current.download).toMatchObject({ url: 'blob:local-mp4', montageBackupOverLimit: true });
  const saved = await storage.readVideoExport('large-archive');
  expect(saved?.montageBackup).toBeUndefined();
  expect(saved?.montageBackupOverLimit).toBe(true);
  await expect(saved?.blob.text()).resolves.toBe('video');
  hook.unmount();

  const reopened = renderHook(() => useMontageExport('large-archive'));
  await waitFor(() => expect(reopened.result.current.download?.exportId).toBe(saved?.exportId));
  expect(reopened.result.current.download).toMatchObject({ url: 'blob:local-mp4', montageBackupOverLimit: true });
});

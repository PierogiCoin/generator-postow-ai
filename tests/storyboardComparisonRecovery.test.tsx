// @vitest-environment happy-dom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StoryboardVersionComparison } from '@/components/storyboard/StoryboardVersionComparison';
import type { VideoLibraryAsset } from '@/services/videoLibraryService';

const sign = vi.hoisted(() => vi.fn());
vi.mock('@/services/videoLibraryService', () => ({ getPrivateVideoPlaybackUrl: sign }));
vi.mock('@/components/storyboard/StoryboardComparisonNotes', () => ({
  formatComparisonTime: String,
  StoryboardComparisonNotes: ({ renderControls }: { renderControls: (children: null) => React.ReactNode }) => renderControls(null),
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('renews both comparison URLs and preserves the paused position after a media error', async () => {
  sign.mockImplementation(async (_owner, path) => 'https://storage.example/fresh/' + path);
  const assets: VideoLibraryAsset[] = ['first', 'second'].map(id => ({
    id, user_id: 'owner', content_type: 'video', provider: 'remotion', created_at: null, prompt: '',
    result_url: 'https://storage.example/expired/' + id,
    metadata: { privateVideoPath: 'owner/post-videos/' + id + '.mp4' },
  }));
  render(<StoryboardVersionComparison userId="owner" versions={assets} names={{}}
    openNoteCounts={{}} onNotesChanged={() => {}} />);
  const videos = ['A', 'B'].map(side => screen.getByLabelText('Podgląd wersji ' + side) as HTMLVideoElement);
  for (const video of videos) {
    Object.defineProperty(video, 'duration', { value: 6 });
    Object.defineProperty(video, 'readyState', { value: 2 });
    fireEvent.loadedMetadata(video);
  }
  fireEvent.change(screen.getByLabelText('Wspólny suwak odtwarzania'), { target: { value: '2' } });
  expect(videos.map(video => video.currentTime)).toEqual([2, 2]);
  fireEvent.error(videos[0]);
  await waitFor(() => expect(videos.every(video => video.src.includes('/fresh/'))).toBe(true));
  for (const video of videos) fireEvent.canPlay(video);
  expect(sign).toHaveBeenCalledTimes(2);
  expect(videos.map(video => video.currentTime)).toEqual([2, 2]);
  expect(videos.every(video => video.paused)).toBe(true);
  expect(screen.queryByText('Odnawiam linki do filmów…')).toBeNull();
});

import React from 'react';
import { AbsoluteFill, Freeze, Sequence, useVideoConfig } from 'remotion';
import { Audio, Video } from '@remotion/media';
import { defaultFraming, framingRect } from './sceneFraming';
import type { montageTimeline } from './montageTimeline';
import { captionBottom, captionFont, captionReferenceSize } from './captionTiming';

export type PreviewAudioMode = 'mix' | 'voice' | 'clip' | 'music';
export type FilmProps = {
  timeline: ReturnType<typeof montageTimeline>;
  captionBottomPercent?: number;
  showCaptionGuides?: boolean;
  previewAudioMode?: PreviewAudioMode;
  music?: { src: string; gain: number };
};
export function StoryboardFilm({ timeline, captionBottomPercent = captionBottom.default, showCaptionGuides = false, previewAudioMode = 'mix', music }: FilmProps) {
  const { width, height } = useVideoConfig();
  return <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: 'black' }}>
    {(previewAudioMode === 'mix' || previewAudioMode === 'music') && music && music.gain > 0 &&
      <Audio src={music.src} volume={music.gain} loop onError={() => 'fail'} />}
    {timeline.map(scene => {
      const loopClip = scene.ending === 'loop' && scene.frames > scene.videoFrames;
      const rect = scene.picture && framingRect(scene.picture, { width, height }, scene.framing ?? defaultFraming);
      return <Sequence key={scene.id} from={scene.from} durationInFrames={scene.frames}>
        <Freeze frame={scene.videoFrames - 1} active={frame => scene.ending === 'freeze' && frame >= scene.videoFrames}>
          <Video src={scene.video} muted trimBefore={scene.trim?.start} trimAfter={scene.trim?.end} loop={loopClip} onError={() => 'fail'}
            objectFit="cover" style={rect ? { position: 'absolute', ...rect } : { width: '100%', height: '100%' }} />
        </Freeze>
        {(previewAudioMode === 'mix' || previewAudioMode === 'clip') && Boolean(scene.clipGain) && <Sequence layout="none" durationInFrames={loopClip ? scene.frames : scene.videoFrames}>
          <Audio src={scene.video} volume={scene.clipGain} trimBefore={scene.trim?.start}
            trimAfter={scene.trim?.end} loop={loopClip} onError={() => 'fail'} />
        </Sequence>}
        {(previewAudioMode === 'mix' || previewAudioMode === 'voice') && scene.audio && <Audio src={scene.audio} volume={scene.voiceGain ?? 1} onError={() => 'fail'} />}
        {scene.captions.filter(cue => cue.end > cue.start).map(cue => <Sequence key={cue.start} from={cue.start} durationInFrames={cue.end - cue.start}>
          <div style={{ position: 'absolute', bottom: `${captionBottomPercent}%`, left: '6%', right: '6%', textAlign: 'center',
            fontFamily: captionFont, fontWeight: 700, fontSize: width * captionReferenceSize / 360,
            lineHeight: 1.2, color: 'white' }}>
            <div data-storyboard-caption style={{ display: 'inline-block', backgroundColor: 'rgba(0,0,0,0.88)',
              padding: '0.22em 0.48em', borderRadius: '0.28em' }}>
              {cue.lines.map((line, i) => <div key={i} style={{ whiteSpace: 'pre' }}>{line}</div>)}
            </div>
          </div>
        </Sequence>)}
      </Sequence>;
    })}
    {showCaptionGuides && <div aria-hidden="true" data-storyboard-caption-guides style={{
      position: 'absolute', inset: '12% 14% 22% 6%', pointerEvents: 'none',
      border: '2px dashed #fef08a', boxShadow: '0 0 0 1px #0f172a',
    }} />}
  </AbsoluteFill>;
}

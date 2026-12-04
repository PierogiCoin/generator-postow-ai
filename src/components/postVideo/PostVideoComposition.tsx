import React from 'react';
import { ArrowRight, Check, Heart, Sparkles, Target } from 'lucide-react';
import { sceneVisualBoxes } from './postVideoVisuals';
import { Video } from '@remotion/media';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { VideoImage } from './VideoImage';
import {
  getPostVideoDuration,
  type PostVideoCaption,
  getSceneFrames,
  POST_VIDEO_FPS,
  type PostVideoAspectRatio,
  type PostVideoSlide,
} from './postVideoModel';
import { contrastText, type PostVideoBrand } from './postVideoBrand';
import { videoTextStyle, type TextFit, type VideoTextLayout } from './postVideoLayout';

function MeasuredLines({ text, fit, lineHeight }: { text: string; fit: TextFit; lineHeight: number }) {
  return <>{(fit.lineText ?? text.split('\n')).map((line, index) => <div key={index} data-video-line="true" style={{ display: 'block', whiteSpace: 'pre', overflowWrap: 'normal', wordBreak: 'normal', height: fit.fontSize * lineHeight }}>{line || '\u00a0'}</div>)}</>;
}

export interface PostVideoProps extends Record<string, unknown> {
  slides: PostVideoSlide[];
  imageDataUrl: string | null;
  backgroundVideoUrl: string | null;
  brandName: string;
  aspectRatio?: PostVideoAspectRatio;
  captions?: PostVideoCaption[];
  brand?: PostVideoBrand;
  textLayout?: VideoTextLayout;
}

const palette = [
  { background: '#251545', accent: '#d9c6ff' },
  { background: '#7046d5', accent: '#f7eaff' },
  { background: '#18152d', accent: '#e5d5ff' },
];

function Scene({ slide, index, imageDataUrl, hasVideoBackground, brandName, durationInFrames, brand, textLayout }: {
  slide: PostVideoSlide;
  index: number;
  imageDataUrl: string | null;
  hasVideoBackground: boolean;
  brandName: string;
  durationInFrames: number;
  brand?: PostVideoBrand;
  textLayout: VideoTextLayout;
}) {
  const frame = useCurrentFrame();
  const colors = brand ?? palette[index % palette.length];
  const textColor = contrastText(colors.background);
  const font = brand?.fontFamily ?? 'Arial';
  const fit = textLayout.scenes[index];
  const boxes = sceneVisualBoxes(textLayout.main, slide, textLayout.caption.y > 700);
  const textTop = boxes.text.y + (slide.layout && slide.text.length < 70 ? Math.max(0, (boxes.text.height - fit.title.height) / 2) : 0);
  const sceneImage = slide.imageDataUrl ?? imageDataUrl;
  const icons = { sparkles: Sparkles, check: Check, target: Target, heart: Heart, arrow: ArrowRight };
  const Icon = slide.icon && slide.icon !== 'none' ? icons[slide.icon] : null;
  const reveal = interpolate(frame, [0, 20], [0.35, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const exit = interpolate(frame, [Math.max(0, durationInFrames - 18), durationInFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{ backgroundColor: hasVideoBackground ? 'transparent' : colors.background, overflow: 'hidden' }}>
      {sceneImage && (!hasVideoBackground || Boolean(slide.imageDataUrl)) && !boxes.media && (
        <AbsoluteFill style={{ opacity: slide.layout ? 1 : 0.48, scale: interpolate(frame, [0, durationInFrames], [1, 1.06], { extrapolateRight: 'clamp' }) }}>
          <VideoImage src={sceneImage} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ backgroundColor: colors.background, opacity: slide.layout ? 0.25 : 0.72 }} />
      {boxes.media && sceneImage && <VideoImage src={sceneImage} style={{ position: 'absolute', left: boxes.media.x, top: boxes.media.y, width: boxes.media.width, height: boxes.media.height, objectFit: 'cover', borderRadius: 24 }} />}
      {boxes.icon && Icon && <div data-video-icon={slide.icon} style={{ position: 'absolute', left: boxes.icon.x, top: boxes.icon.y, color: colors.accent, opacity: reveal, translate: `0 ${interpolate(frame, [0, 12], [12, 0], { extrapolateRight: 'clamp' })}px` }}><Icon size={56} strokeWidth={2} /></div>}
      <AbsoluteFill>
        {brand?.logoDataUrl && <VideoImage src={brand.logoDataUrl} style={{ position: 'absolute', left: textLayout.header.x - 100, top: textLayout.header.y, width: 80, height: 64, objectFit: 'contain' }} />}
        <div data-video-text="header" style={{ ...videoTextStyle(fit.header.fontSize, font, 1.2), position: 'absolute', left: textLayout.header.x, top: textLayout.header.y, width: textLayout.header.width, color: textColor }}>
          <MeasuredLines text={`${brandName || 'Wideo z posta'} / ${String(index + 1).padStart(2, '0')}`} fit={fit.header} lineHeight={1.2} />
        </div>
        <div style={{ position: 'absolute', left: boxes.text.x - 16, top: textTop - 16, width: boxes.text.width + 32, opacity: reveal * exit }}>
          <div style={{ position: 'absolute', top: -24, left: 16, width: 78, height: 7, borderRadius: 4, backgroundColor: colors.accent }} />
          <div style={{ backgroundColor: colors.background, padding: 16, borderRadius: 12 }}>
            <div data-video-text="main" style={{ ...videoTextStyle(fit.title.fontSize, font, 1.15), width: boxes.text.width, color: textColor }}>
              <MeasuredLines text={slide.text} fit={fit.title} lineHeight={1.15} />
            </div>
          </div>
        </div>
        <div data-video-text="label" style={{ ...videoTextStyle(fit.label.fontSize, font, 1.2), position: 'absolute', left: textLayout.label.x, top: textLayout.label.y, width: textLayout.label.width, color: textColor }}>
          <MeasuredLines text={slide.label} fit={fit.label} lineHeight={1.2} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function SubtitleOverlay({ captions, textLayout, font }: { captions: PostVideoCaption[]; textLayout: VideoTextLayout; font: string }) {
  const frame = useCurrentFrame();
  const timeMs = (frame / POST_VIDEO_FPS) * 1000;
  const index = captions.findIndex((caption) => caption.startMs <= timeMs && caption.endMs > timeMs);
  if (index < 0) return null;
  const cue = captions[index];
  const fit = textLayout.captions[index];

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: textLayout.caption.x - 12, top: textLayout.caption.y - 12, padding: 12, borderRadius: 12, backgroundColor: 'rgba(18, 11, 37, 0.92)' }}>
        <div data-video-text="caption" style={{ ...videoTextStyle(fit.fontSize, font, 1.18), width: textLayout.caption.width, color: '#ffffff', textAlign: 'center' }}><MeasuredLines text={cue.text} fit={fit} lineHeight={1.18} /></div>
      </div>
    </AbsoluteFill>
  );
}

export const PostVideoComposition: React.FC<PostVideoProps> = ({ slides, imageDataUrl, backgroundVideoUrl, brandName, captions = [], brand, textLayout }) => {
  const durationInFrames = getPostVideoDuration(slides, captions);
  if (!textLayout || textLayout.error || textLayout.scenes.length !== slides.length || textLayout.captions.length !== captions.length) return <AbsoluteFill style={{ backgroundColor: '#251545', color: 'white' }}>Sprawdź układ tekstu przed renderowaniem.</AbsoluteFill>;
  return (
    <AbsoluteFill>
      {backgroundVideoUrl && (
        <Video
          src={backgroundVideoUrl}
          muted
          loop
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      )}
      {slides.map((slide, index) => {
        const from = slides.slice(0, index).reduce((sum, item) => sum + getSceneFrames(item), 0);
        const sceneDuration = index === slides.length - 1 ? durationInFrames - from : getSceneFrames(slide);
        return (
          <Sequence key={slide.id} from={from} durationInFrames={sceneDuration}>
            <Scene slide={slide} index={index} imageDataUrl={imageDataUrl} hasVideoBackground={Boolean(backgroundVideoUrl)} brandName={brandName} durationInFrames={sceneDuration} brand={brand} textLayout={textLayout} />
          </Sequence>
        );
      })}
      <SubtitleOverlay captions={captions} textLayout={textLayout} font={brand?.fontFamily ?? 'Arial'} />
    </AbsoluteFill>
  );
};

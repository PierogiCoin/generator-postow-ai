import type { PostVideoSlide } from './postVideoModel';
import type { TextBox } from './postVideoLayout';

export const VIDEO_ICONS = { none: 'Bez ikony', sparkles: 'Pomysł', check: 'Korzyść', target: 'Cel', heart: 'Relacja', arrow: 'Następny krok' } as const;
export type VideoIcon = keyof typeof VIDEO_ICONS;
export type VideoSceneLayout = 'classic' | 'background' | 'split';
export type VideoTemplate = 'offer' | 'advice' | 'story';
export const VIDEO_TEMPLATES: Record<VideoTemplate, string> = { offer: 'Oferta', advice: 'Porada', story: 'Historia marki' };

/** An explicit user action changes presentation only, never copy or timing. */
export function applyVideoTemplate(slides: PostVideoSlide[], template: VideoTemplate): PostVideoSlide[] {
  return slides.map((slide, index) => ({ ...slide,
    layout: template === 'offer' ? (index % 2 ? 'background' : 'split') : template === 'story' ? (index % 2 ? 'split' : 'background') : 'classic',
    icon: template === 'advice' ? (index === 0 ? 'sparkles' : 'check') : index === slides.length - 1 ? 'arrow' : 'none',
  }));
}

/** The same boxes drive font measurement and rendering. Captions stay untouched. */
export function sceneVisualBoxes(main: TextBox, slide: PostVideoSlide, portrait: boolean) {
  let text = { ...main };
  let media: TextBox | undefined;
  if (slide.layout === 'split' && slide.imageDataUrl) {
    if (portrait) {
      // Short copy leaves more space for the photograph; long copy keeps its safe area.
      const mediaHeight = Math.min(400, Math.max(200, main.height * (slide.text.length < 70 ? 0.52 : 0.34)));
      media = { ...main, height: mediaHeight };
      text = { ...main, y: main.y + mediaHeight + 32, height: main.height - mediaHeight - 32 };
    } else {
      const mediaWidth = Math.floor(main.width * 0.42);
      media = { ...main, width: mediaWidth };
      text = { ...main, x: main.x + mediaWidth + 32, width: main.width - mediaWidth - 32 };
    }
  }
  const icon = slide.icon && slide.icon !== 'none' ? { x: text.x, y: text.y, width: 56, height: 56 } : undefined;
  if (icon) text = { ...text, y: text.y + 80, height: text.height - 80 };
  return { text, media, icon };
}

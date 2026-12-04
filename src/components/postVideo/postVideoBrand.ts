import type { BrandVoiceSettings } from '../../types/brand';

export interface PostVideoBrand {
  background: string;
  accent: string;
  fontFamily: 'Arial' | 'Georgia' | 'Verdana';
  logoDataUrl: string | null;
}
export function videoBrand(settings?: Partial<BrandVoiceSettings>): PostVideoBrand {
  const colors = settings?.brandColors?.filter((color) => /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color)).map((color) => color.length === 4 ? `#${[...color.slice(1)].map((c) => c + c).join('')}` : color) ?? [];
  const fontFamily = settings?.videoFontFamily;
  return { background: colors[0] ?? '#251545', accent: colors[1] ?? '#d9c6ff', fontFamily: fontFamily === 'Georgia' || fontFamily === 'Verdana' ? fontFamily : 'Arial', logoDataUrl: null };
}
export function contrastText(hex: string): string {
  const value = hex.slice(1);
  const full = value.length === 3 ? [...value].map((c) => c + c).join('') : value;
  const channels = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179 ? '#111111' : '#ffffff';
}

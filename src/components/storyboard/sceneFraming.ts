export interface PictureSize { width: number; height: number }
export interface SceneFraming { x: number; y: number; zoom: number }

export const defaultFraming: Readonly<SceneFraming> = { x: 50, y: 50, zoom: 100 };
export const maximumZoom = 200;

export function readFraming(value?: SceneFraming): SceneFraming {
  const clamp = (amount: number | undefined, minimum: number, maximum: number, fallback: number) =>
    typeof amount === 'number' && Number.isFinite(amount) ? Math.max(minimum, Math.min(maximum, amount)) : fallback;
  return { x: clamp(value?.x, 0, 100, 50), y: clamp(value?.y, 0, 100, 50), zoom: clamp(value?.zoom, 100, maximumZoom, 100) };
}

export function framingRect(source: PictureSize, frame: PictureSize, { x, y, zoom }: SceneFraming) {
  const scale = Math.max(frame.width / source.width, frame.height / source.height) * zoom / 100;
  const width = Math.max(frame.width, source.width * scale);
  const height = Math.max(frame.height, source.height * scale);
  // 0 and 100 align the matching edges of the source and output frame.
  return { width, height, left: (frame.width - width) * x / 100, top: (frame.height - height) * y / 100 };
}

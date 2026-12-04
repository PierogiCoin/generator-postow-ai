import React, { useEffect, useRef } from 'react';
import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';
import type { ClipRange } from './montageDraft';

interface Props {
  range: ClipRange;
  sourceFrames: number;
  disabled: boolean;
  onChange: (range: ClipRange, boundary: 'start' | 'end', recordUndo: boolean) => boolean;
  onPreview: (boundary: 'start' | 'end') => void;
}

const time = (frame: number) => `${(frame / fps).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`;

export function SceneTrimEditor({ range, sourceFrames, disabled, onChange, onPreview }: Props) {
  const gesture = useRef<{ recorded: boolean } | null>(null);
  const beginGesture = () => { gesture.current = { recorded: false }; };
  const endGesture = () => { gesture.current = null; };
  useEffect(() => {
    const clear = () => { gesture.current = null; };
    window.addEventListener('pointerup', clear);
    window.addEventListener('pointercancel', clear);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
      window.removeEventListener('blur', clear);
    };
  }, []);

  const sliderEvents = {
    onPointerDown: beginGesture,
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (!event.repeat && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
        beginGesture();
      }
    },
    onKeyUp: endGesture,
  };
  function changeRange(next: ClipRange, boundary: 'start' | 'end') {
    const currentGesture = gesture.current;
    if (onChange(next, boundary, !currentGesture?.recorded) && currentGesture) currentGesture.recorded = true;
  }

  return <fieldset disabled={disabled} className="space-y-3 rounded-lg border p-3">
    <legend className="px-1 font-semibold">Przycinanie ujęcia</legend>
    <label className="block">Początek ujęcia <span>{time(range.start)}</span>
      <input {...sliderEvents} type="range" className="block w-full" min={0} max={range.end - 1} value={range.start}
        aria-label="Początek ujęcia" aria-valuetext={time(range.start)} disabled={range.end < 2}
        onChange={event => changeRange({ ...range, start: Number(event.target.value) }, 'start')} />
    </label>
    <label className="block">Ostatnia klatka ujęcia <span>{time(range.end - 1)}</span>
      <input {...sliderEvents} type="range" className="block w-full" min={range.start} max={sourceFrames - 1} value={range.end - 1}
        aria-label="Ostatnia klatka ujęcia" aria-valuetext={time(range.end - 1)} disabled={range.start >= sourceFrames - 1}
        onChange={event => changeRange({ ...range, end: Number(event.target.value) + 1 }, 'end')} />
    </label>
    <p className="text-sm">Długość ujęcia {time(range.end - range.start)}</p>
    <div className="flex flex-wrap gap-x-3 gap-y-2">
      <button type="button" className="underline" onClick={() => onPreview('start')}>Pokaż początek</button>
      <button type="button" className="underline" onClick={() => onPreview('end')}>Pokaż ostatnią klatkę</button>
      <button type="button" className="underline disabled:opacity-50" disabled={range.start === 0 && range.end === sourceFrames}
        onClick={() => onChange({ start: 0, end: sourceFrames }, 'start', true)}>Przywróć pełne ujęcie</button>
    </div>
  </fieldset>;
}

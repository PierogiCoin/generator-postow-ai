import React from 'react';
import { defaultFraming, framingRect, maximumZoom, type PictureSize, type SceneFraming } from './sceneFraming';

interface Props {
  picture: PictureSize;
  frame: PictureSize;
  framing: SceneFraming;
  disabled: boolean;
  onChange: (values: Partial<SceneFraming>, slider?: HTMLInputElement) => void;
  rangeEvents?: Pick<React.InputHTMLAttributes<HTMLInputElement>, 'onPointerDown' | 'onKeyUp' | 'onBlur'>;
}

export function SceneFramingEditor({ picture, frame, framing, disabled, onChange, rangeEvents }: Props) {
  const rect = framingRect(picture, frame, framing);
  const centered = framing.x === defaultFraming.x && framing.y === defaultFraming.y && framing.zoom === defaultFraming.zoom;
  return <fieldset disabled={disabled} className="space-y-3 rounded-lg border p-3">
    <legend className="px-1 font-semibold">Kadrowanie</legend>
    <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-1">
      <label className="block min-w-0">Poziom
        <input {...rangeEvents} className="block w-full" type="range" min={0} max={100} value={framing.x} aria-label="Pozycja kadru w poziomie"
          disabled={rect.width - frame.width < 0.01} onChange={event => onChange({ x: Number(event.target.value) }, event.currentTarget)} />
      </label>
      <label className="block min-w-0">Pion
        <input {...rangeEvents} className="block w-full" type="range" min={0} max={100} value={framing.y} aria-label="Pozycja kadru w pionie"
          disabled={rect.height - frame.height < 0.01} onChange={event => onChange({ y: Number(event.target.value) }, event.currentTarget)} />
      </label>
      <label className="block min-w-0">Powiększenie <span>{framing.zoom}%</span>
        <input {...rangeEvents} className="block w-full" type="range" min={100} max={maximumZoom} value={framing.zoom} aria-label="Powiększenie kadru"
          aria-valuetext={`${framing.zoom}%`} onChange={event => onChange({ zoom: Number(event.target.value) }, event.currentTarget)} />
      </label>
    </div>
    <button type="button" className="underline disabled:opacity-50" disabled={centered} onClick={() => onChange(defaultFraming)}>
      Przywróć domyślny kadr
    </button>
  </fieldset>;
}

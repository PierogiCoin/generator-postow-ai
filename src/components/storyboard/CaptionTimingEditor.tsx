import React from 'react';
import { POST_VIDEO_FPS as fps } from '../postVideo/postVideoModel';
import type { FilmProps } from './StoryboardFilm';

const seconds = (frame: number) => (frame / fps).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function CaptionTimingEditor({ timeline, disabled, onChange, rangeEvents }: FilmProps & {
  disabled: boolean;
  onChange: (scene: number, index: number, frame: number | null, slider?: HTMLInputElement) => void;
  rangeEvents?: Pick<React.InputHTMLAttributes<HTMLInputElement>, 'onPointerDown' | 'onKeyUp' | 'onBlur'>;
}) {
  if (!timeline.some(scene => scene.captions.length)) return null;
  return <details className="rounded-lg border p-3">
    <summary className="cursor-pointer font-semibold">Dopasuj czas napisów</summary>
    {timeline.filter(scene => scene.captions.length).map(scene => <fieldset disabled={disabled} key={scene.id} className="mt-4 space-y-3">
      <legend className="font-medium">Scena {scene.id}</legend>
      <p className="text-sm">{scene.pauseCount ? 'Czasy oszacowane z pauz w nagraniu.' : 'Czasy oszacowane według długości fraz.'} Początek liczony od początku sceny.</p>
      {scene.captions.map((cue, index) => <div key={index} className="grid gap-1">
        <label>{cue.text} <output>{seconds(cue.start)} s</output>
          <input {...rangeEvents} type="range" aria-label={`Początek napisu ${index + 1} w scenie ${scene.id}`}
            aria-valuetext={`${seconds(cue.start)} s`} className="block w-full"
            min={index ? scene.captions[index - 1].start + 1 : 0} max={cue.end - 1} step={1}
            value={cue.start} onChange={event => onChange(scene.id, index, Number(event.target.value), event.currentTarget)} />
        </label>
        {cue.start !== cue.autoStart && <button className="justify-self-start underline" type="button"
          disabled={cue.autoStart >= cue.end || (index > 0 && cue.autoStart <= scene.captions[index - 1].start)}
          onClick={() => onChange(scene.id, index, null)}>Przywróć automatyczny czas napisu {index + 1}</button>}
      </div>)}
    </fieldset>)}
  </details>;
}

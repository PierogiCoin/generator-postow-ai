import React, { useRef, useState } from 'react';
import type { PostVideoCaption, PostVideoSlide } from './postVideoModel';

type Props = { slides: PostVideoSlide[]; captions: PostVideoCaption[]; disabled: boolean; playheadMs?: number; seekDisabled?: boolean; onSeek?: (ms: number) => void; onCaptionChange: (id: string, startMs: number, endMs: number) => void };
type Gesture = { id: string; pointer: number; x: number; width: number; start: number; end: number; kind: 'move' | 'resize'; total: number };

/** Visual tracks use one time scale. The existing labelled sliders remain the keyboard alternative. */
export function PostVideoTracks({ slides, captions, disabled, playheadMs = 0, seekDisabled, onSeek, onCaptionChange }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<{ id: string; startMs: number; endMs: number } | null>(null);
  const valid = captions.filter(cue => Number.isFinite(cue.startMs) && Number.isFinite(cue.endMs) && cue.startMs >= 0 && cue.endMs > cue.startMs && cue.endMs <= 60000);
  const duration = (slide: PostVideoSlide) => Number.isFinite(slide.durationSeconds ?? 4) && (slide.durationSeconds ?? 4) > 0 ? (slide.durationSeconds ?? 4) * 1000 : 0;
  const total = Math.max(1000, slides.reduce((sum, slide) => sum + duration(slide), 0), ...valid.map(cue => cue.endMs));
  const begin = (event: React.PointerEvent<HTMLButtonElement>, cue: PostVideoCaption, kind: Gesture['kind']) => {
    const width = rail.current?.getBoundingClientRect().width ?? 0;
    if (disabled || width <= 0 || gesture.current || event.button > 0) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { id: cue.id, pointer: event.pointerId, x: event.clientX, width, start: cue.startMs, end: cue.endMs, kind, total };
  };
  const position = (event: React.PointerEvent<HTMLButtonElement>) => {
    const item = gesture.current;
    if (!item || item.pointer !== event.pointerId || disabled) return null;
    const delta = Math.round((event.clientX - item.x) / item.width * item.total / 100) * 100;
    if (item.kind === 'resize') return { id: item.id, startMs: item.start, endMs: Math.max(item.start + 100, Math.min(60000, item.end + delta)) };
    const length = item.end - item.start;
    const startMs = Math.max(0, Math.min(60000 - length, item.start + delta));
    return { id: item.id, startMs, endMs: startMs + length };
  };
  const cancel = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (gesture.current?.pointer !== event.pointerId) return;
    gesture.current = null;
    setPreview(null);
  };
  const finish = (event: React.PointerEvent<HTMLButtonElement>) => {
    const result = position(event);
    cancel(event);
    if (result) onCaptionChange(result.id, result.startMs, result.endMs);
  };
  const dragEvents = {
    onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
      const result = position(event);
      if (result) setPreview(result);
    },
    onPointerUp: finish,
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
  };
  return <div className="mt-3 rounded-xl bg-violet-50 p-3 text-xs" aria-label="Wizualna oś czasu">
    {onSeek && <label className="mb-2 block font-medium text-violet-950">
      Pozycja podglądu · {(playheadMs / 1000).toFixed(1).replace('.', ',')} s
      <input type="range" aria-label="Pozycja podglądu na osi czasu" min={0} max={total} step={1}
        value={Math.max(0, Math.min(playheadMs, total))} disabled={disabled || seekDisabled}
        onChange={event => onSeek(Number(event.target.value))} className="block h-11 w-full accent-violet-700" />
    </label>}
    <div className="relative flex h-8 overflow-hidden rounded-lg" aria-label="Długości scen">{slides.map((slide, i) => <div key={slide.id} title={`Scena ${i + 1}`} style={{ width: `${duration(slide) / total * 100}%` }} className="min-w-0 overflow-hidden border-r border-white bg-violet-600 px-1 py-2 text-white">{i + 1}</div>)}</div>
    <div ref={rail} className="relative mt-2 min-h-12 rounded-lg bg-violet-100" aria-label="Położenie napisów">
      {valid.map((cue, index) => {
        const active = preview?.id === cue.id ? preview : null;
        const start = Math.min(100, (active?.startMs ?? cue.startMs) / total * 100);
        const end = Math.min(100, (active?.endMs ?? cue.endMs) / total * 100);
        return <React.Fragment key={cue.id}>
          <div aria-hidden="true" className="pointer-events-none absolute h-11 rounded-lg bg-violet-300"
            style={{ left: `${start}%`, width: `${end - start}%`, top: index * 48 }} />
          <div className="absolute flex h-11 overflow-hidden rounded-lg border border-violet-400 bg-violet-50/90 text-violet-950"
            style={{ left: `min(${start}%, calc(100% - 88px))`, width: `max(88px, ${end - start}%)`, top: index * 48 }}>
            <button type="button" disabled={disabled} aria-label={`Przeciągnij napis ${index + 1}`}
              onPointerDown={event => begin(event, cue, 'move')} {...dragEvents} style={{ touchAction: 'pan-y' }}
              className="min-w-11 flex-1 truncate px-1 text-left">{cue.text || `Napis ${index + 1}`}</button>
            <button type="button" disabled={disabled} aria-label={`Przeciągnij koniec napisu ${index + 1}`}
              onPointerDown={event => begin(event, cue, 'resize')} {...dragEvents} style={{ touchAction: 'pan-y' }}
              className="w-11 shrink-0 border-l border-violet-400">↔</button>
          </div>
        </React.Fragment>;
      })}
      <div aria-hidden="true" style={{ height: `${Math.max(48, valid.length * 48)}px` }} />
    </div>
    {preview && <output className="block pt-1 tabular-nums">{(preview.startMs / 1000).toFixed(1)}–{(preview.endMs / 1000).toFixed(1)} s</output>}
    <p className="mt-2 text-[#655d79]">Przesuń napis lub jego prawą krawędź; dokładne wartości ustawisz suwakami poniżej.</p>
  </div>;
}

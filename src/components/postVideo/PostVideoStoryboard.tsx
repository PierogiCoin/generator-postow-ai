import React, { useState } from 'react';
import type { PostVideoSlide } from './postVideoModel';
import { VIDEO_ICONS, type VideoIcon, type VideoSceneLayout } from './postVideoVisuals';
import { callApi } from '@/services/apiClient';
import { parseStoryboardPlan, STORYBOARD_CREDITS } from '@/shared/videoStoryboard';

export interface StoryboardScene {
  sourceId: string;
  headline: string;
  visual: string;
  layout: VideoSceneLayout;
  icon: VideoIcon;
}
export interface PendingStoryboard { source: string; scenes: StoryboardScene[] }

/** Local editing scaffold, not an AI summary. Originals remain in the editor until explicit approval. */
export function prepareStoryboard(slides: PostVideoSlide[]): StoryboardScene[] {
  return slides.map((slide) => ({ sourceId: slide.id, headline: '', visual: '', layout: slide.layout ?? 'background', icon: slide.icon ?? 'none' }));
}

export function applyStoryboard(slides: PostVideoSlide[], plan: StoryboardScene[]): PostVideoSlide[] {
  if (plan.length !== slides.length || new Set(plan.map((scene) => scene.sourceId)).size !== slides.length) throw new Error('Plan nie odpowiada scenom. Otwórz go ponownie.');
  return slides.map((slide) => {
    const scene = plan.find((item) => item.sourceId === slide.id);
    if (!scene || !scene.headline.trim() || scene.headline.trim().length > 70) throw new Error('Każda scena wymaga nagłówka do 70 znaków.');
    return { ...slide, originalText: slide.originalText ?? slide.text, visualBrief: scene.visual, text: scene.headline.trim(), layout: scene.layout, icon: scene.icon };
  });
}

export function PostVideoStoryboard({ slides, disabled, onApply, initialPlan = null, onPlanChange }: { slides: PostVideoSlide[]; disabled: boolean; onApply: (slides: PostVideoSlide[]) => void; initialPlan?: PendingStoryboard | null; onPlanChange?: (plan: PendingStoryboard | null) => void }) {
  const [pending, setPending] = useState<PendingStoryboard | null>(initialPlan);
  const plan = pending?.scenes ?? null;
  const setPlan = (scenes: StoryboardScene[] | null) => {
    const next = scenes ? { source: pending?.source ?? JSON.stringify(slides), scenes } : null;
    setPending(next); onPlanChange?.(next);
  };
  const [error, setError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  const propose = async () => {
    if (proposing || disabled || plan) return;
    setProposing(true); setError(null);
    const source = JSON.stringify(slides);
    try {
      const result = await callApi<{ scenes: StoryboardScene[] }>('video-storyboard', { acceptedCost: STORYBOARD_CREDITS, scenes: slides.map((slide) => ({ id: slide.id, text: slide.text })) }, undefined, {}, 0);
      const scenes = parseStoryboardPlan(JSON.stringify(result.scenes), slides.map((slide) => slide.id), 'STOP');
      const next = { source, scenes }; setPending(next); onPlanChange?.(next);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Nie udało się zaproponować planu.'); }
    finally { setProposing(false); }
  };
  const update = (index: number, patch: Partial<StoryboardScene>) => setPlan(plan?.map((scene, i) => i === index ? { ...scene, ...patch } : scene) ?? null);
  return <section className="rounded-2xl border border-violet-200 bg-white p-4 text-sm text-[#342953]" aria-label="Storyboard filmu">
    <h3 className="font-bold">Najpierw zaplanuj sceny</h3>
    <p className="mt-1 text-xs">Jedna myśl na ekranie. Wpisz krótki nagłówek i zaplanuj obraz; pełna treść pozostaje w poście. Ręczne planowanie jest bezpłatne; Vertex uruchamia się tylko osobnym przyciskiem.</p>
    {!plan && <div className="mt-3 rounded-xl border border-violet-200 p-3"><p>Opcjonalna propozycja Vertex: {STORYBOARD_CREDITS} kredytów za plan. Bez generowania obrazów. Edycja i zatwierdzenie są bezpłatne.</p><button type="button" disabled={disabled || proposing} className="mt-2 min-h-11 rounded-lg bg-violet-700 px-3 text-white disabled:opacity-50" onClick={() => void propose()}>{proposing ? 'Vertex przygotowuje plan…' : `Zaproponuj plan przez Vertex · ${STORYBOARD_CREDITS} kredytów`}</button></div>}
    {!plan && error && <p role="alert">{error}</p>}
    {!plan ? <button type="button" disabled={disabled || proposing} onClick={() => { setPlan(prepareStoryboard(slides)); setError(null); }} className="mt-3 min-h-11 rounded-lg border border-violet-300 px-3 font-semibold">Ułóż storyboard · bez AI</button> : <fieldset disabled={disabled} className="mt-3 space-y-3">
      {plan.map((scene, index) => <div key={scene.sourceId} className="space-y-2 rounded-xl border border-violet-200 p-3">
        <h4 className="font-bold">Scena {index + 1}</h4>
        <details><summary>Oryginalna treść sceny</summary><p className="whitespace-pre-wrap break-words text-xs">{slides.find((slide) => slide.id === scene.sourceId)?.text}</p></details>
        <label className="block">Nagłówek sceny {index + 1}<textarea value={scene.headline} maxLength={70} rows={2} onChange={(e) => update(index, { headline: e.target.value })} className="mt-1 w-full rounded-lg border border-violet-200 p-2" /><span className="text-xs">{scene.headline.length}/70 znaków · skrót do zatwierdzenia</span></label>
        <label className="block">Pomysł na obraz sceny {index + 1}<input value={scene.visual} maxLength={300} onChange={(e) => update(index, { visual: e.target.value })} placeholder="Np. własne zdjęcie produktu z bliska" className="mt-1 w-full rounded-lg border border-violet-200 p-2" /></label>
        <label className="block">Układ storyboardu {index + 1}<select value={scene.layout} onChange={(e) => update(index, { layout: e.target.value as VideoSceneLayout })} className="ml-2 max-w-full"><option value="background">Obraz w tle</option><option value="split">Obraz i nagłówek osobno</option><option value="classic">Typografia i ikona</option></select></label>
        <label className="block">Ikona storyboardu {index + 1}<select value={scene.icon} onChange={(e) => update(index, { icon: e.target.value as VideoIcon })} className="ml-2">{Object.entries(VIDEO_ICONS).map(([value, title]) => <option value={value} key={value}>{title}</option>)}</select></label>
        <p className="text-xs">{slides[index]?.imageDataUrl ? 'Własne zdjęcie sceny jest zachowane.' : 'Brak osobnego zdjęcia. Po zatwierdzeniu możesz dodać własny plik w ustawieniach sceny. Generowanie grafik nie jest uruchamiane.'}</p>
      </div>)}
      {error && <p role="alert">{error}</p>}
      {pending?.source !== JSON.stringify(slides) && <p role="status">Sceny zmieniły się od rozpoczęcia planu. Skopiuj nagłówki i odrzuć nieaktualny plan przed przygotowaniem nowego.</p>}
      <div className="flex flex-wrap gap-2"><button type="button" disabled={pending?.source !== JSON.stringify(slides)} className="min-h-11 rounded-lg bg-violet-700 px-3 text-white disabled:opacity-50" onClick={() => { try { if (pending?.source !== JSON.stringify(slides)) throw new Error('Plan jest nieaktualny.'); onApply(applyStoryboard(slides, plan)); setPlan(null); setError(null); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Sprawdź plan.'); } }}>Zatwierdź nagłówki i układy</button><button type="button" className="min-h-11 px-3" onClick={() => { setPlan(null); setError(null); }}>Odrzuć plan bez zmian</button></div>
    </fieldset>}
  </section>;
}

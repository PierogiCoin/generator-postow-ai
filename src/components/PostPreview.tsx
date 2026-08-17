import React from 'react';
import type { GenerationResult, FormData, AIAssistantAction, Tone } from '../types';
import { Platform } from '../types';
import { UserCircleIcon } from './icons/UserCircleIcon';
import { EllipsisHorizontalIcon } from './icons/EllipsisHorizontalIcon';
import { HeartIcon } from './icons/HeartIcon';
import { ChatBubbleIcon } from './icons/ChatBubbleIcon';
import { ShareIcon } from './icons/ShareIcon';
import { BookmarkIcon } from './icons/BookmarkIcon';
import { MusicNoteIcon } from './icons/MusicNoteIcon';
import { ThumbsUpIcon } from './icons/ThumbsUpIcon';
import { PencilIcon } from './icons/PencilIcon';
import { VideoPlayer } from './VideoPlayer';
import { InteractiveEditor } from './ai/InteractiveEditor';
import { SendIcon } from './icons/SendIcon';
import { DislikeIcon } from './icons/DislikeIcon';
import { FilmIcon } from './icons/FilmIcon';

interface PostPreviewProps {
  result: GenerationResult;
  formData: FormData | null;
  onEditImage?: () => void;
  hideText?: boolean;
  onUpdateResult: (result: GenerationResult) => void;
  onAIAssistantAction: (action: AIAssistantAction, selectedText: string, fullText: string, contextFormData: FormData | null, customPrompt?: string, options?: { tone?: Tone }) => void;
  isAssistantLoading: boolean;
  streaming?: boolean;
  lite?: boolean;
}

const XPreview: React.FC<PostPreviewProps> = ({ result, formData, onEditImage, hideText, onUpdateResult, onAIAssistantAction, isAssistantLoading, streaming, lite }) => (
  <div className={`border border-slate-200/80 dark:border-white/10 ${lite ? 'rounded-2xl border-none p-2' : 'rounded-2xl p-5 sm:p-6 shadow-xl shadow-slate-900/5'} bg-white dark:bg-[#080d0b]/95 max-w-full text-sm backdrop-blur-xl`}>
    <div className="flex items-start gap-3.5">
      <div className="flex-shrink-0 relative">
        <div className="w-11 h-11 rounded-full bg-slate-900 dark:bg-white flex items-center justify-center font-black text-sm text-white dark:text-slate-950 shadow-md">
          {formData?.audience ? formData.audience.slice(0, 2).toUpperCase() : 'TY'}
        </div>
      </div>
      <div className="flex-grow min-w-0 overflow-hidden">
        <div className="flex justify-between items-center mb-1">
          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden flex-wrap">
            <span className="font-extrabold text-slate-900 dark:text-white truncate">Twoja Marka</span>
            <svg className="w-4 h-4 text-sky-400 fill-sky-400 shrink-0" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" /></svg>
            <span className="text-xs text-slate-400 font-medium">@twoja_marka · Teraz</span>
          </div>
          <span className="text-slate-400 text-xs font-bold">•••</span>
        </div>
        {!hideText && (
          <div className="relative group/editor mt-1">
            <InteractiveEditor
              lite
              className="text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap font-normal"
              value={result.postText}
              onChange={(newText) => onUpdateResult({ ...result, postText: newText })}
              onAction={onAIAssistantAction}
              isLoading={isAssistantLoading}
              formData={formData}
              streaming={streaming}
            />
          </div>
        )}
        <div className="relative group mt-3.5 overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-md">
          {result.videoUrl ? (
            <div className="aspect-video bg-black overflow-hidden">
              <VideoPlayer src={result.videoUrl} className="w-full h-full object-cover" />
            </div>
          ) : result.imageUrl && (
            <>
              <img src={result.imageUrl} alt="Podgląd posta" className="w-full object-cover aspect-video hover:scale-[1.02] transition-transform duration-500" />
              {onEditImage && (
                <button
                  onClick={onEditImage}
                  className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/70 hover:bg-black/90 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all duration-200"
                >
                  <PencilIcon className="w-3.5 h-3.5" />
                  Edytuj grafikę
                </button>
              )}
            </>
          )}
        </div>
        <div className="flex justify-between text-slate-400 dark:text-slate-400 mt-4 px-2 max-w-md text-xs font-semibold">
          <button className="flex items-center gap-1.5 hover:text-sky-400 transition-colors"><ChatBubbleIcon className="w-4 h-4" /> <span>24</span></button>
          <button className="flex items-center gap-1.5 hover:text-emerald-400 transition-colors"><ShareIcon className="w-4 h-4" /> <span>12</span></button>
          <button className="flex items-center gap-1.5 hover:text-rose-400 transition-colors"><HeartIcon className="w-4 h-4" /> <span>189</span></button>
          <button className="flex items-center gap-1.5 hover:text-sky-400 transition-colors"><BookmarkIcon className="w-4 h-4" /> <span>45</span></button>
        </div>
      </div>
    </div>
  </div>
);

const FacebookPreview: React.FC<PostPreviewProps> = ({ result, formData, onEditImage, hideText, onUpdateResult, onAIAssistantAction, isAssistantLoading, streaming, lite }) => (
  <div className={`border border-slate-200/80 dark:border-white/10 ${lite ? 'rounded-2xl border-none' : 'rounded-2xl shadow-xl shadow-slate-900/5'} bg-white dark:bg-[#080d0b]/95 max-w-full overflow-hidden text-sm backdrop-blur-xl`}>
    <div className="p-4 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center font-black text-xs text-white shadow-md">
          {formData?.audience ? formData.audience.slice(0, 2).toUpperCase() : 'FB'}
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <p className="font-extrabold text-slate-900 dark:text-white text-sm">Twoja Marka</p>
            <span className="w-3.5 h-3.5 rounded-full bg-blue-500 text-white flex items-center justify-center text-[8px] font-black">✓</span>
          </div>
          <p className="text-[11px] text-slate-400 font-medium">Sponsorowane · 🌍 Publiczne</p>
        </div>
      </div>
      <span className="text-slate-400 text-sm font-bold">•••</span>
    </div>
    {!hideText && (
      <InteractiveEditor
        lite
        className="px-4 pb-3 text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed text-sm"
        value={result.postText}
        onChange={(newText) => onUpdateResult({ ...result, postText: newText })}
        onAction={onAIAssistantAction}
        isLoading={isAssistantLoading}
        formData={formData}
        streaming={streaming}
      />
    )}
    <div className="relative group w-full bg-slate-100 dark:bg-slate-900 max-h-[440px] overflow-hidden">
      {result.videoUrl ? (
        <VideoPlayer src={result.videoUrl} className="w-full h-full object-cover bg-black" />
      ) : result.imageUrl && (
        <>
          <img src={result.imageUrl} alt="Podgląd posta" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.01]" />
          {onEditImage && (
            <button
              onClick={onEditImage}
              className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/70 hover:bg-black/90 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all duration-200"
            >
              <PencilIcon className="w-3.5 h-3.5" />
              Edytuj grafikę
            </button>
          )}
        </>
      )}
    </div>
    <div className="px-4 py-2.5 flex justify-between items-center text-xs text-slate-400 border-b border-slate-100 dark:border-white/5">
      <div className="flex items-center gap-1.5 font-bold">
        <span className="flex items-center gap-1 text-blue-500 font-semibold">👍❤️ 1.4K</span>
      </div>
      <div className="font-semibold text-[11px]">
        <span>48 komentarzy</span> · <span className="ml-1">19 udostępnień</span>
      </div>
    </div>
    <div className="p-1.5 flex justify-around text-slate-600 dark:text-slate-300 font-bold text-xs">
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 transition-colors">👍 Lubię to!</button>
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 transition-colors">💬 Komentarz</button>
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 transition-colors">↗ Udostępnij</button>
    </div>
  </div>
);

const InstagramPreview: React.FC<PostPreviewProps> = ({ result, formData, onEditImage, hideText, onUpdateResult, onAIAssistantAction, isAssistantLoading, streaming, lite }) => (
  <div className={`border border-slate-200/80 dark:border-white/10 ${lite ? 'rounded-2xl border-none' : 'rounded-2xl shadow-xl shadow-slate-900/5'} bg-white dark:bg-[#080d0b]/95 max-w-full overflow-hidden text-sm backdrop-blur-xl`}>
    <div className="p-3.5 sm:p-4 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-full p-[2px] bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600">
          <div className="w-full h-full rounded-full bg-white dark:bg-[#080d0b] p-0.5 flex items-center justify-center font-extrabold text-[10px] text-slate-900 dark:text-white">
            {formData?.audience ? formData.audience.slice(0, 2).toUpperCase() : 'IG'}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1">
            <p className="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm">twoja_marka</p>
            <span className="text-sky-400 text-xs">✓</span>
          </div>
          <p className="text-[10px] text-slate-400">Oryginalne audio · Sponsorowane</p>
        </div>
      </div>
      <span className="text-slate-400 text-xs font-bold">•••</span>
    </div>
    <div className="relative group w-full aspect-square bg-slate-100 dark:bg-slate-900 overflow-hidden">
      {result.videoUrl ? (
        <VideoPlayer src={result.videoUrl} className="w-full h-full object-cover bg-black" />
      ) : result.imageUrl && (
        <>
          <img src={result.imageUrl} alt="Podgląd posta" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.01]" />
          {onEditImage && (
            <button
              onClick={onEditImage}
              className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/70 hover:bg-black/90 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all duration-200"
            >
              <PencilIcon className="w-3.5 h-3.5" />
              Edytuj grafikę
            </button>
          )}
        </>
      )}
    </div>
    <div className="p-4 sm:p-5 space-y-2.5">
      <div className="flex items-center justify-between text-slate-800 dark:text-slate-200">
        <div className="flex items-center gap-4">
          <HeartIcon className="w-6 h-6 hover:text-rose-500 cursor-pointer transition-colors" />
          <ChatBubbleIcon className="w-6 h-6 hover:text-sky-500 cursor-pointer transition-colors" />
          <ShareIcon className="w-6 h-6 hover:text-emerald-500 cursor-pointer transition-colors" />
        </div>
        <BookmarkIcon className="w-6 h-6 hover:text-amber-500 cursor-pointer transition-colors" />
      </div>
      <p className="font-extrabold text-xs text-slate-900 dark:text-white">Liczba polubień: 342</p>
      {!hideText && (
        <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
          <span className="font-extrabold mr-1.5 text-slate-900 dark:text-white">twoja_marka</span>
          <InteractiveEditor
            lite
            inline
            className="whitespace-pre-wrap"
            value={result.postText}
            onChange={(newText) => onUpdateResult({ ...result, postText: newText })}
            onAction={onAIAssistantAction}
            isLoading={isAssistantLoading}
            formData={formData}
            streaming={streaming}
          />
        </div>
      )}
      {result.hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {result.hashtags.map(h => (
            <span key={h} className="text-[11px] font-bold text-[var(--hero-accent)] hover:underline cursor-pointer">
              #{h.replace('#', '')}
            </span>
          ))}
        </div>
      )}
    </div>
  </div>
);

const TikTokPreview: React.FC<PostPreviewProps> = ({ result, formData, hideText, onUpdateResult, onAIAssistantAction, isAssistantLoading, streaming }) => (
  <div className="relative bg-black rounded-3xl overflow-hidden aspect-[9/16] max-w-[340px] mx-auto shadow-2xl border border-white/10">
    {result.videoUrl ? (
      <VideoPlayer src={result.videoUrl} className="w-full h-full object-cover" />
    ) : (
      <div className="w-full h-full bg-slate-950 flex flex-col items-center justify-center text-white p-8 text-center opacity-60">
        <FilmIcon className="w-12 h-12 mb-3 animate-pulse text-[var(--hero-accent)]" />
        <span className="text-xs font-semibold">Podgląd wideo TikTok / Reels</span>
      </div>
    )}
    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/30 pointer-events-none" />
    <div className="absolute bottom-0 left-0 right-16 p-4 text-white text-xs">
      <p className="font-black text-sm mb-1.5">@twoja_marka</p>
      {!hideText && (
        <InteractiveEditor
          lite
          className="whitespace-pre-wrap text-xs leading-snug drop-shadow-md text-slate-200"
          value={result.postText}
          onChange={(newText) => onUpdateResult({ ...result, postText: newText })}
          onAction={onAIAssistantAction}
          isLoading={isAssistantLoading}
          formData={formData}
          streaming={streaming}
        />
      )}
      <div className="flex items-center gap-2 mt-3 text-[10px] font-bold uppercase tracking-wider bg-white/15 w-fit px-2.5 py-1 rounded-full backdrop-blur-md">
        <MusicNoteIcon className="w-3.5 h-3.5 animate-spin-slow" />
        <span>Dźwięk oryginalny - Trendy</span>
      </div>
    </div>
    <div className="absolute right-3 bottom-8 flex flex-col items-center gap-4 text-white text-xs">
      <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-rose-500 to-amber-500 p-0.5 shadow-lg">
        <div className="w-full h-full rounded-full bg-black flex items-center justify-center font-bold text-[10px]">
          TY
        </div>
      </div>
      <div className="text-center cursor-pointer">
        <HeartIcon className="w-7 h-7 text-rose-500 fill-rose-500 drop-shadow" />
        <span className="text-[10px] font-bold mt-0.5 block">24.5k</span>
      </div>
      <div className="text-center cursor-pointer">
        <ChatBubbleIcon className="w-7 h-7 drop-shadow" />
        <span className="text-[10px] font-bold mt-0.5 block">312</span>
      </div>
      <div className="text-center cursor-pointer">
        <ShareIcon className="w-7 h-7 drop-shadow" />
        <span className="text-[10px] font-bold mt-0.5 block">850</span>
      </div>
    </div>
  </div>
);

const LinkedInPreview: React.FC<PostPreviewProps> = ({ result, formData, onEditImage, hideText, onUpdateResult, onAIAssistantAction, isAssistantLoading, streaming }) => (
  <div className="border border-slate-200/80 dark:border-white/10 rounded-2xl bg-white dark:bg-[#080d0b]/95 max-w-full shadow-xl shadow-slate-900/5 overflow-hidden text-sm font-sans backdrop-blur-xl">
    <div className="p-4 sm:p-5 flex items-start justify-between">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-full bg-sky-700 flex items-center justify-center font-black text-xs text-white shadow-md">
          {formData?.audience ? formData.audience.slice(0, 2).toUpperCase() : 'LI'}
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <p className="font-extrabold text-slate-900 dark:text-white text-sm">Twoja Marka · B2B</p>
            <span className="text-[11px] text-slate-400 font-semibold">· 1. stopień</span>
          </div>
          <p className="text-[11px] text-slate-400 font-medium">Ekspert w branży · 4 520 obserwujących</p>
          <p className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1"><span>1 godz.</span> · <span>🌐 Publiczny</span></p>
        </div>
      </div>
      <button type="button" className="px-3 py-1 rounded-full border border-sky-500 text-sky-500 text-xs font-bold hover:bg-sky-500/10 transition-colors">
        + Obserwuj
      </button>
    </div>
    {!hideText && (
      <InteractiveEditor
        lite
        className="px-4 sm:px-5 pb-4 text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed text-sm sm:text-[15px]"
        value={result.postText}
        onChange={(newText) => onUpdateResult({ ...result, postText: newText })}
        onAction={onAIAssistantAction}
        isLoading={isAssistantLoading}
        formData={formData}
        streaming={streaming}
      />
    )}

    {(result.imageUrl || result.videoUrl) && (
      <div className="relative group w-full border-y border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-slate-900">
        {result.videoUrl ? (
          <VideoPlayer src={result.videoUrl} className="w-full h-full object-cover bg-black aspect-video" />
        ) : result.imageUrl && (
          <>
            <img src={result.imageUrl} alt="Podgląd posta" className="w-full h-full object-cover max-h-[500px] transition-transform duration-500 group-hover:scale-[1.01]" />
            {onEditImage && (
              <button
                onClick={onEditImage}
                className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/70 hover:bg-black/90 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all duration-200"
              >
                <PencilIcon className="w-3.5 h-3.5" />
                Edytuj grafikę
              </button>
            )}
          </>
        )}
      </div>
    )}

    <div className="p-2 sm:p-3 px-4 flex justify-around text-slate-600 dark:text-slate-400 font-bold text-xs">
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 hover:text-sky-500 transition-colors"><ThumbsUpIcon className="w-4 h-4 text-sky-500" /> Doceń</button>
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 hover:text-sky-500 transition-colors"><ChatBubbleIcon className="w-4 h-4" /> Skomentuj</button>
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 hover:text-sky-500 transition-colors"><ShareIcon className="w-4 h-4" /> Udostępnij</button>
      <button className="flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 hover:text-sky-500 transition-colors"><SendIcon className="w-4 h-4" /> Wyślij</button>
    </div>
  </div>
);

const YouTubePreview: React.FC<PostPreviewProps> = ({ result, formData, onEditImage, hideText, onUpdateResult, onAIAssistantAction, isAssistantLoading, streaming, lite }) => (
  <div className={`border-2 border-slate-100 dark:border-slate-800 ${lite ? 'rounded-2xl border-none' : 'rounded-[2rem] shadow-xl shadow-slate-200/50 dark:shadow-none'} bg-white dark:bg-slate-900/50 max-w-full overflow-hidden text-sm font-sans`}>
    <div className="relative group w-full aspect-video bg-black overflow-hidden">
      {result.videoUrl ? (
        <VideoPlayer src={result.videoUrl} className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
      ) : result.imageUrl ? (
        <img src={result.imageUrl} alt="Podgląd posta" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
      ) : (
        <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center text-white/30 text-center italic">
          <FilmIcon className="w-12 h-12 mb-2" />
          Brak wideo
        </div>
      )}
      <div className="absolute bottom-4 right-4 bg-black/80 px-2 py-1 rounded text-[10px] font-black text-white">12:34</div>
    </div>
    <div className="p-6">
      <h3 className="font-black text-xl text-slate-900 dark:text-white leading-tight line-clamp-2">{result.videoTitle || formData?.topic || 'Tytuł Twojego Wideo'}</h3>
      <div className="flex items-center gap-3 mt-3 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-600">
        <span>123 tys. wyświetleń</span>
        <span>&bull;</span>
        <span>2 dni temu</span>
      </div>

      <div className="flex items-center gap-4 mt-8">
        <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center flex-shrink-0">
          <UserCircleIcon className="w-full h-full text-slate-300 dark:text-slate-700" />
        </div>
        <div className="min-w-0">
          <p className="font-black text-slate-900 dark:text-white truncate">Twoja Marka</p>
          <p className="text-[10px] uppercase font-black tracking-widest text-slate-400 dark:text-slate-600">123 tys. subskrybentów</p>
        </div>
        <button className="ml-auto px-6 py-3 text-[10px] font-black uppercase tracking-widest text-white bg-slate-900 dark:bg-white dark:text-black rounded-full hover:scale-105 transition-transform active:scale-95 shadow-lg shadow-black/10 dark:shadow-white/10">Subskrybuj</button>
      </div>

      <div className="flex items-center gap-3 mt-8 overflow-x-auto pb-2 scrollbar-hide">
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-full flex-shrink-0">
          <button className="flex items-center gap-2 pl-5 pr-3 py-2.5 rounded-l-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors border-r border-slate-200 dark:border-slate-700">
            <ThumbsUpIcon className="w-4 h-4" />
            <span className="text-[10px] font-black uppercase tracking-widest">12 tys.</span>
          </button>
          <button className="pl-3 pr-5 py-2.5 rounded-r-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
            <DislikeIcon className="w-4 h-4" />
          </button>
        </div>
        <button className="flex items-center gap-2 px-5 py-2.5 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex-shrink-0">
          <ShareIcon className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-widest">Udostępnij</span>
        </button>
        <button className="flex items-center gap-2 px-5 py-2.5 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex-shrink-0">
          <BookmarkIcon className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-widest">Zapisz</span>
        </button>
      </div>

      {!hideText && (
        <div className="mt-8 p-6 bg-slate-50 dark:bg-slate-900/50 rounded-[1.5rem] border-2 border-slate-100 dark:border-slate-800">
          <InteractiveEditor
            lite
            className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap text-xs leading-relaxed"
            value={result.videoDescription || result.postText}
            onChange={(newText) => onUpdateResult({ ...result, videoDescription: newText })}
            onAction={onAIAssistantAction}
            isLoading={isAssistantLoading}
            formData={formData}
            streaming={streaming}
          />
        </div>
      )}
    </div>
  </div>
);


export const PostPreview: React.FC<PostPreviewProps> = (props) => {
  const { result, formData, streaming } = props;

  if (!formData) {
    return (
      <div className="p-4 text-center text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800/50 rounded-lg">
        Podgląd będzie dostępny po wygenerowaniu treści.
      </div>
    );
  }

  if (!result.imageUrl && !result.videoUrl && !result.postText) {
    return (
      <div className="p-4 text-red-500 dark:text-red-400 bg-red-100 dark:bg-red-900/50 rounded-lg text-center">
        <p className="font-semibold">Błąd generowania wizualizacji</p>
        <p className="text-sm mt-1 text-red-400/80">Nie udało się wygenerować obrazu, wideo ani tekstu.</p>
      </div>
    );
  }

  const platform = formData.platform;

  switch (platform) {
    case Platform.X:
      return <XPreview {...props} />;
    case Platform.Facebook:
      return <FacebookPreview {...props} />;
    case Platform.Instagram:
      return <InstagramPreview {...props} />;
    case Platform.TikTok:
      return <TikTokPreview {...props} />;
    case Platform.LinkedIn:
      return <LinkedInPreview {...props} />;
    case Platform.YouTube:
      return <YouTubePreview {...props} />;
    default:
      return <FacebookPreview {...props} />;
  }
};

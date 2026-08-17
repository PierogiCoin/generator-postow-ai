/**
 * ReferralCard — komponent UI pokazujący kod polecający, link,
 * statystyki i listę poleconych osób.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { referralService, ReferralData } from '../services/referralService';
import { analytics, AnalyticsEvents } from '../services/analytics';
import { Gift, Copy, Check, Users, Coins, Share2 } from 'lucide-react';

export const ReferralCard: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<ReferralData | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const result = await referralService.getReferralData();
    setData(result);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!user || loading || !data) return null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(data.referralLink);
    setCopied(true);
    analytics.track(AnalyticsEvents.REFERRAL_LINK_SHARED, { code: data.referralCode });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'AI Content Pro',
          text: 'Spróbuj AI Content Pro — twórz viralowe posty z AI! Otrzymasz 200 kredytów na start.',
          url: data.referralLink,
        });
        analytics.track(AnalyticsEvents.REFERRAL_LINK_SHARED, { method: 'native_share' });
      } catch {
        // user cancelled
      }
    } else {
      handleCopy();
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-[#080d0b]/95 p-5 shadow-lg shadow-slate-900/5 backdrop-blur-xl space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20 text-white">
          <Gift className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h4 className="font-display font-black tracking-tight text-slate-900 dark:text-white text-sm">
              Program Poleceń
            </h4>
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20">
              Win-Win
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dajesz <span className="text-emerald-400 font-bold">100 kredytów</span> · Otrzymujesz <span className="text-emerald-400 font-bold">100 kredytów</span>
          </p>
        </div>
      </div>

      {/* Referral Link Box */}
      <div className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-slate-50/90 dark:bg-black/40 p-2 pl-3 flex items-center gap-2">
        <input
          type="text"
          readOnly
          value={data.referralLink}
          className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none truncate"
        />
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--hero-accent)] text-white text-xs font-extrabold shadow-sm hover:brightness-110 active:scale-95 transition-all"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Skopiowano!' : 'Kopiuj'}</span>
        </button>
      </div>

      {/* Stats Counter */}
      <div className="grid grid-cols-3 gap-2">
        <div className="border border-slate-200/80 dark:border-white/5 rounded-xl p-2.5 text-center bg-white/60 dark:bg-white/[0.02]">
          <Users className="w-4 h-4 mx-auto mb-1 text-sky-400" />
          <p className="text-base font-black text-slate-900 dark:text-white tabular-nums">{data.stats.totalReferrals}</p>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Poleconych</p>
        </div>
        <div className="border border-slate-200/80 dark:border-white/5 rounded-xl p-2.5 text-center bg-white/60 dark:bg-white/[0.02]">
          <Check className="w-4 h-4 mx-auto text-emerald-400 mb-1" />
          <p className="text-base font-black text-slate-900 dark:text-white tabular-nums">{data.stats.completedReferrals}</p>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Aktywnych</p>
        </div>
        <div className="border border-slate-200/80 dark:border-white/5 rounded-xl p-2.5 text-center bg-white/60 dark:bg-white/[0.02]">
          <Coins className="w-4 h-4 mx-auto text-amber-400 mb-1" />
          <p className="text-base font-black text-slate-900 dark:text-white tabular-nums">{data.stats.totalEarned}</p>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Kredytów</p>
        </div>
      </div>

      {/* Social Quick Share Buttons */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleShare}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--hero-accent)] hover:brightness-110 active:scale-[0.99] text-white text-xs font-extrabold shadow-md shadow-emerald-500/20 transition-all"
        >
          <Share2 className="w-4 h-4" />
          <span>Udostępnij link (+100 kr)</span>
        </button>

        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Cześć! Odbierz 100 darmowych kredytów na generator postów i grafik AI (tekst + grafika FLUX Pro): ${data.referralLink}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center py-1.5 px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            WhatsApp
          </a>
          <a
            href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(data.referralLink)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center py-1.5 px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            LinkedIn
          </a>
          <a
            href={`mailto:?subject=${encodeURIComponent('Prezent: 100 darmowych kredytów AI na posty i grafiki')}&body=${encodeURIComponent(`Hej, sprawdź AI Content Pro do tworzenia treści na social media. Z mojego polecenia otrzymujesz 100 darmowych kredytów (wystarczy na 10 postów lub grafikę HD + 5 postów): ${data.referralLink}`)}`}
            className="flex items-center justify-center py-1.5 px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            E-mail
          </a>
        </div>
      </div>
    </div>
  );
};

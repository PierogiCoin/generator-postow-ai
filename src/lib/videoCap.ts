import { NextResponse } from 'next/server';
import { supabase } from '@server/supabase';
import { UserPlan } from '@/types';
import { videoCapForUser } from '@/config/subscriptionPlans';
import { VIDEO_CREDIT_ACTIONS } from '@/config/creditCosts';
import { parseDealTier } from '@/config/dealTiers';

const VIDEO_ACTIONS = new Set<string>(VIDEO_CREDIT_ACTIONS);

export async function assertVideoCap(
  userId: string,
  action: string
): Promise<{ ok: true } | { ok: false; error: NextResponse }> {
  if (!VIDEO_ACTIONS.has(action)) return { ok: true };

  const { data: profile } = await supabase
    .from('profiles')
    .select('plan, deal_tier, deal_source')
    .eq('id', userId)
    .maybeSingle();

  const plan = (profile?.plan as UserPlan) || UserPlan.Free;
  const dealSource =
    profile?.deal_source === 'appsumo' || profile?.deal_source === 'own' ? profile.deal_source : null;
  const dealTier = parseDealTier(profile?.deal_tier);
  const cap = videoCapForUser(plan, dealSource, dealTier);

  if (cap <= 0) {
    return {
      ok: false,
      error: NextResponse.json(
        {
          error: 'video_not_in_plan',
          message: 'Wideo AI nie jest dostępne w Twoim planie. Ulepsz plan lub wybierz wyższy tier.',
        },
        { status: 403 }
      ),
    };
  }

  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);

  const { count, error } = await supabase
    .from('usage_tracking')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('action', [...VIDEO_CREDIT_ACTIONS])
    .gte('created_at', start.toISOString());

  if (error) return { ok: true };

  if ((count ?? 0) >= cap) {
    return {
      ok: false,
      error: NextResponse.json(
        {
          error: 'video_cap_reached',
          message: `Osiągnięto limit ${cap} wideo w tym miesiącu. Dokup pakiet lub wróć w kolejnym okresie.`,
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true };
}

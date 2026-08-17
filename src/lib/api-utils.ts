import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@server/supabase';
import { checkCredits, deductCredits, PRICING } from '@server/stripe';
import { AppError } from '@server/middleware/errorHandler';
import { assertVideoCap } from '@/lib/videoCap';

export async function getAuthUser(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const headerId = req.headers.get('x-user-id');

  // Obsługa konta gościa / trybu demo, gdy jest jawnie wywołana
  if (headerId === 'guest_user_demo' || authHeader === 'Bearer guest_token_demo') {
    return {
      id: 'guest_user_demo',
      email: 'gosc@generator-postow.pl',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: { name: 'Gość Demo' },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    };
  }

  if (!authHeader?.startsWith('Bearer ')) {
    throw new AppError(401, 'Brak tokenu autoryzacji');
  }

  const token = authHeader.substring(7);
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    throw new AppError(401, 'Nieprawidłowy lub wygasły token');
  }

  if (headerId && headerId !== data.user.id) {
    throw new AppError(403, 'Nagłówek x-user-id nie zgadza się z tokenem');
  }

  return data.user;
}

export function jsonError(error: unknown, fallbackStatus = 500): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message, message: error.message }, { status: error.statusCode });
  }
  const message = error instanceof Error ? error.message : 'Unknown error';
  return NextResponse.json({ error: message, message }, { status: fallbackStatus });
}

export async function withCredits(
  req: NextRequest,
  action: keyof typeof PRICING.costs,
  costOverride?: number
) {
  const user = await getAuthUser(req);
  const amount = costOverride ?? PRICING.costs[action];

  const videoGate = await assertVideoCap(user.id, action);
  if (!videoGate.ok) {
    return { error: videoGate.error };
  }

  const check = await checkCredits(user.id, amount);

  if (!check.hasEnough) {
    return {
      error: NextResponse.json(
        {
          error: 'insufficient_credits',
          message: 'Brak kredytów na tę operację. Ulepsz plan lub dokup pakiet kredytów.',
          required: amount,
          current: check.currentCredits,
          plan: check.plan,
        },
        { status: 402 }
      ),
    };
  }

  return {
    user,
    cost: amount,
    deduct: async (path: string, method: string) => {
      const result = await deductCredits(user.id, amount, action, { path, method });
      return result.remainingCredits;
    },
  };
}

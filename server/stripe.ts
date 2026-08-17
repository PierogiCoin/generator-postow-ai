import Stripe from 'stripe';
import { supabase } from './supabase';
import logger from './logger';
import { buildCreditPacksConfig, buildSubscriptionsConfig } from './lib/pricingConfig';
import { resolveUserIdFromInvoice } from './lib/stripeUserResolve';
import { creditRpcThrowMessage, isInsufficientCreditsError } from './lib/creditRpc';

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

if (!stripeSecretKey) {
  logger.warn('[Stripe] STRIPE_SECRET_KEY is not set — payment endpoints will return 503');
}

const stripe = new Stripe(stripeSecretKey || 'sk_test_disabled', {
  apiVersion: '2024-11-20.acacia' as Stripe.LatestApiVersion,
});

export function isStripeConfigured(): boolean {
  return Boolean(stripeSecretKey);
}

// ============================================
// PRICING CONFIGURATION
// ============================================

export const PRICING = {
  subscriptions: buildSubscriptionsConfig(),

  // Koszty per-use (w kredytach)
  costs: {
    // Generowanie treści
    generatePost: 10,
    generateHashtags: 5,
    generateImage: 50,
    generateVideo: 200,

    // Publishing
    publishPost: 20,
    schedulePost: 15,

    // Analityka
    analyticsSync: 5,

    // AI Features
    brandVoiceAnalysis: 30,
    contentOptimization: 25,
    sentimentAnalysis: 15,

    // Video Features (based on length)
    videoStoryShort: 200,    // 0-15s
    videoStoryMedium: 350,   // 16-30s
    videoStoryLong: 500,     // 31-60s

    // Image Features
    imageBasic: 50,          // Basic generation
    imageAdvanced: 100,      // With style transfer
    imageBatch: 40,          // Per image in batch (discount)
  },

  // Pakiety kredytów (one-time purchase)
  creditPacks: buildCreditPacksConfig(),
};

// ============================================
// SUBSCRIPTION MANAGEMENT
// ============================================

const frontendUrl = () =>
  (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

async function getBillingUser(userId: string) {
  const { data: authData, error: authError } = await supabase.auth.admin.getUserById(userId);
  if (authError || !authData.user?.email) {
    throw new Error('Nie znaleziono użytkownika');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, plan, stripe_customer_id')
    .eq('id', userId)
    .maybeSingle();

  return {
    email: authData.user.email,
    stripeCustomerId: profile?.stripe_customer_id as string | undefined,
  };
}

export async function createCheckoutSession(
  userId: string,
  priceId: string,
  mode: 'subscription' | 'payment' = 'subscription',
  extraMetadata: Record<string, string> = {}
) {
  const billingUser = await getBillingUser(userId);
  let customerId = billingUser.stripeCustomerId;

  if (!customerId) {
    const customer = await stripe.customers.create({
      email: billingUser.email,
      metadata: { userId },
    });
    customerId = customer.id;

    await supabase
      .from('profiles')
      .update({ stripe_customer_id: customerId })
      .eq('id', userId);
  }

  const automaticTax = process.env.STRIPE_AUTOMATIC_TAX !== 'false';
  const isLifetime = extraMetadata.type === 'lifetime';

  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode,
    // payment_method_types pominięte — Stripe dobiera metody (card/BLIK/P24) wg waluty Price + lokalizacji
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: isLifetime
      ? `${frontendUrl()}/dashboard?checkout=lifetime&session_id={CHECKOUT_SESSION_ID}`
      : `${frontendUrl()}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: isLifetime
      ? `${frontendUrl()}/deal?canceled=1`
      : `${frontendUrl()}/pricing?canceled=1`,
    metadata: { userId, ...extraMetadata },
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    customer_update: { address: 'auto', name: 'auto' },
    ...(automaticTax ? { automatic_tax: { enabled: true } } : {}),
    locale: 'pl',
    ...(mode === 'subscription'
      ? { subscription_data: { metadata: { userId } } }
      : {
          invoice_creation: { enabled: true },
        }),
  });

  // Zaloguj rozpoczęty checkout dla abandoned checkout recovery
  try {
    await supabase.from('abandoned_checkouts').upsert({
      user_id: userId,
      session_id: session.id,
      plan: isLifetime ? 'lifetime' : mode === 'subscription' ? 'subscription' : 'credit_pack',
      price_id: priceId,
      status: 'pending',
      created_at: new Date().toISOString(),
    }, { onConflict: 'session_id' });
  } catch {
    // tabela może nie istnieć — ignore
  }

  return session;
}

/**
 * Tworzy checkout session z 7-dniowym darmowym trialem.
 * Po trialu automatycznie pobiera płatność (nie wymaga ponownej akcji).
 * Wymaga karty na start.
 */
export async function createTrialCheckoutSession(
  userId: string,
  priceId: string,
  trialDays: number = 7
) {
  const billingUser = await getBillingUser(userId);
  let customerId = billingUser.stripeCustomerId;

  if (!customerId) {
    const customer = await stripe.customers.create({
      email: billingUser.email,
      metadata: { userId },
    });
    customerId = customer.id;

    await supabase
      .from('profiles')
      .update({ stripe_customer_id: customerId })
      .eq('id', userId);
  }

  // Sprawdź czy użytkownik już miał trial
  const { data: existingTrial } = await supabase
    .from('trial_history')
    .select('id')
    .eq('user_id', userId)
    .limit(1);

  if (existingTrial && existingTrial.length > 0) {
    throw new Error('Trial już był wykorzystany');
  }

  const trialEnd = Math.floor(Date.now() / 1000) + trialDays * 24 * 60 * 60;

  const automaticTax = process.env.STRIPE_AUTOMATIC_TAX !== 'false';

  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    subscription_data: {
      trial_end: trialEnd,
      metadata: { userId, trial: 'true' },
    },
    success_url: `${frontendUrl()}/dashboard?checkout=trial&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${frontendUrl()}/pricing?canceled=1`,
    metadata: { userId, trial: 'true' },
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    customer_update: { address: 'auto', name: 'auto' },
    ...(automaticTax ? { automatic_tax: { enabled: true } } : {}),
    locale: 'pl',
  });

  // trial_history zapisujemy dopiero po udanym checkout.session.completed
  return session;
}

export async function createPortalSession(userId: string) {
  const billingUser = await getBillingUser(userId);

  if (!billingUser.stripeCustomerId) {
    throw new Error('Brak aktywnej subskrypcji Stripe');
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: billingUser.stripeCustomerId,
    return_url: `${frontendUrl()}/account`,
  });

  return session;
}

// ============================================
// CREDIT MANAGEMENT
// ============================================

const creditsDisabled = () => process.env.DISABLE_CREDIT_LIMITS === 'true';

export async function deductCredits(
  userId: string,
  amount: number,
  action: string,
  metadata?: Record<string, unknown>
) {
  if (creditsDisabled() || userId === 'guest_user_demo') {
    try {
      await supabase.from('usage_tracking').insert({
        user_id: userId,
        action,
        credits_used: amount,
        metadata,
      });
    } catch {
      // ignore
    }
    return { success: true, remainingCredits: 500 };
  }

  const { data: rpcBalance, error: rpcError } = await supabase.rpc('debit_credits', {
    p_user_id: userId,
    p_amount: amount,
  });

  if (rpcError || typeof rpcBalance !== 'number') {
    throw new Error(creditRpcThrowMessage(rpcError ?? new Error('debit_credits failed')));
  }

  const remainingCredits = rpcBalance;

  try {
    await supabase.from('usage_tracking').insert({
      user_id: userId,
      action,
      credits_used: amount,
      metadata,
    });
  } catch {
    // ignore tracking errors
  }

  try {
    await supabase.from('credit_transactions').insert({
      user_id: userId,
      amount: -amount,
      type: 'debit',
      reason: action,
      balance_after: remainingCredits,
    });
  } catch {
    // optional table
  }

  return { success: true, remainingCredits };
}

export async function addCredits(userId: string, amount: number, reason: string) {
  const { data: rpcBalance, error: rpcError } = await supabase.rpc('credit_credits', {
    p_user_id: userId,
    p_amount: amount,
  });

  if (rpcError || typeof rpcBalance !== 'number') {
    throw new Error(creditRpcThrowMessage(rpcError ?? new Error('credit_credits failed')));
  }

  const newBalance = rpcBalance;

  try {
    await supabase.from('credit_transactions').insert({
      user_id: userId,
      amount,
      type: 'credit',
      reason,
      balance_after: newBalance,
    });
  } catch {
    // optional table
  }

  return { success: true, newBalance };
}

export async function checkCredits(userId: string, requiredAmount: number) {
  if (creditsDisabled() || userId === 'guest_user_demo') {
    return {
      hasEnough: true,
      currentCredits: 500,
      requiredCredits: requiredAmount,
      plan: 'creator',
    };
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('credits, plan')
    .eq('id', userId)
    .maybeSingle();

  if (error || !profile) {
    return {
      hasEnough: false,
      currentCredits: 0,
      requiredCredits: requiredAmount,
      plan: 'free',
    };
  }

  const currentCredits = profile.credits ?? 0;
  return {
    hasEnough: currentCredits >= requiredAmount,
    currentCredits,
    requiredCredits: requiredAmount,
    plan: profile.plan || 'free',
  };
}

// ============================================
// WEBHOOK HANDLERS
// ============================================

export async function handleStripeWebhook(event: Stripe.Event) {
  const { error: claimError } = await supabase.from('stripe_events').insert({
    event_id: event.id,
    type: event.type,
    processed_at: new Date().toISOString(),
  });

  if (claimError) {
    if (claimError.code === '23505') {
      logger.info('[Stripe] Event already processed (idempotent skip)', {
        eventId: event.id,
        type: event.type,
      });
      return;
    }
    logger.error('[Stripe] Failed to claim event', claimError);
    throw claimError;
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await handleCheckoutComplete(event.data.object as Stripe.Checkout.Session);
        break;

      case 'customer.subscription.created':
        await handleSubscriptionUpdate(event.data.object as Stripe.Subscription, {
          grantInitialCredits: true,
        });
        break;

      case 'customer.subscription.updated':
        await handleSubscriptionUpdate(event.data.object as Stripe.Subscription, {
          grantInitialCredits: false,
        });
        break;

      case 'customer.subscription.deleted':
        await handleSubscriptionCancelled(event.data.object as Stripe.Subscription);
        break;

      case 'invoice.payment_succeeded':
        await handlePaymentSucceeded(event.data.object as Stripe.Invoice);
        break;

      case 'invoice.payment_failed':
        await handlePaymentFailed(event.data.object as Stripe.Invoice);
        break;

      default:
        logger.warn(`Unhandled Stripe event type: ${event.type}`);
    }
  } catch (err) {
    await supabase.from('stripe_events').delete().eq('event_id', event.id);
    throw err;
  }
}

async function handleCheckoutComplete(session: Stripe.Checkout.Session) {
  const userId = session.metadata?.userId;
  if (!userId) return;

  if (session.metadata?.trial === 'true') {
    await supabase.from('trial_history').upsert(
      {
        user_id: userId,
        trial_days: 7,
        stripe_session_id: session.id,
      },
      { onConflict: 'user_id' }
    );
  }

  // Get session details
  const sessionWithLineItems = await stripe.checkout.sessions.retrieve(
    session.id,
    { expand: ['line_items.data.price.product'] }
  );

  const lineItem = sessionWithLineItems.line_items?.data[0];
  const priceId = lineItem?.price?.id;

  // Check if it's a subscription or credit pack
  if (session.mode === 'subscription') {
    // Handled by subscription.created webhook
    return;
  }

  // Lifetime Deal (one-time payment)
  const lifetimePriceId = PRICING.subscriptions.lifetime?.priceId;
  const isLifetimeMeta = session.metadata?.type === 'lifetime';
  const isLifetimePrice = Boolean(lifetimePriceId && priceId === lifetimePriceId);

  if (isLifetimeMeta || isLifetimePrice) {
    const { assignLifetimePlan } = await import('./deals');
    const tierRaw = Number(session.metadata?.dealTier || '1');
    const tier = (tierRaw === 2 || tierRaw === 3 ? tierRaw : 1) as 1 | 2 | 3;
    const source = session.metadata?.dealSource === 'appsumo' ? 'appsumo' : 'own';
    await assignLifetimePlan(userId, tier, source);
    logger.info('[Stripe] Lifetime plan assigned', { userId, tier, source });
    try {
      await supabase
        .from('abandoned_checkouts')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('session_id', session.id);
    } catch {
      // ignore
    }
    return;
  }

  // Handle credit pack purchase
  const creditPack = Object.values(PRICING.creditPacks).find(
    pack => pack.priceId === priceId
  );

  if (creditPack) {
    await addCredits(userId, creditPack.credits, 'Credit pack purchase');
  }
}

async function handleSubscriptionUpdate(
  subscription: Stripe.Subscription,
  options: { grantInitialCredits: boolean }
) {
  let userId = subscription.metadata?.userId;

  if (!userId && subscription.customer) {
    const customerId =
      typeof subscription.customer === 'string'
        ? subscription.customer
        : subscription.customer.id;
    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('stripe_customer_id', customerId)
      .maybeSingle();
    userId = profile?.id;
  }

  if (!userId) return;

  const priceId = subscription.items.data[0]?.price.id;
  if (!priceId) return;

  let plan = 'free';
  for (const [key, value] of Object.entries(PRICING.subscriptions)) {
    if (value.priceId === priceId || value.yearlyPriceId === priceId) {
      plan = key;
      break;
    }
  }

  const planConfig = PRICING.subscriptions[plan as keyof typeof PRICING.subscriptions];
  const periodEnd = (subscription as unknown as { current_period_end?: number }).current_period_end;

  const patch: Record<string, unknown> = {
    plan,
    subscription_id: subscription.id,
    subscription_status: subscription.status,
    ...(typeof periodEnd === 'number'
      ? { subscription_current_period_end: new Date(periodEnd * 1000).toISOString() }
      : {}),
  };

  // Tylko nowe subskrypcje dostają pulę planu. `updated` nie kasuje dokupionych pakietów.
  if (options.grantInitialCredits && planConfig) {
    patch.credits = planConfig.credits;
  }

  await supabase.from('profiles').update(patch).eq('id', userId);

  await supabase.from('subscriptions').upsert({
    user_id: userId,
    stripe_subscription_id: subscription.id,
    plan,
    status: subscription.status,
    current_period_start: new Date((subscription as unknown as { current_period_start: number }).current_period_start * 1000),
    current_period_end: new Date((subscription as unknown as { current_period_end: number }).current_period_end * 1000),
    cancel_at_period_end: subscription.cancel_at_period_end,
  });
}

async function handleSubscriptionCancelled(subscription: Stripe.Subscription) {
  let userId = subscription.metadata?.userId;

  if (!userId && subscription.customer) {
    const customerId =
      typeof subscription.customer === 'string'
        ? subscription.customer
        : subscription.customer.id;
    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('stripe_customer_id', customerId)
      .maybeSingle();
    userId = profile?.id;
  }

  if (!userId) return;

  await supabase
    .from('profiles')
    .update({
      plan: 'free',
      credits: PRICING.subscriptions.free.credits,
      subscription_id: null,
      subscription_status: 'canceled',
    })
    .eq('id', userId);

  await supabase
    .from('subscriptions')
    .update({ status: 'canceled' })
    .eq('stripe_subscription_id', subscription.id);
}

async function handlePaymentSucceeded(invoice: Stripe.Invoice) {
  const userId = await resolveUserIdFromInvoice(invoice, stripe);
  if (!userId) return;

  const { data: profile } = await supabase
    .from('profiles')
    .select('plan, credits')
    .eq('id', userId)
    .maybeSingle();

  if (profile?.plan) {
    const planConfig = PRICING.subscriptions[profile.plan as keyof typeof PRICING.subscriptions];
    if (planConfig) {
      // Credit Rollover — loss aversion retention tactic
      // Niewykorzystane kredyty przechodzą na kolejny miesiąc (max 50% limitu planu)
      const currentCredits = typeof profile.credits === 'number' ? profile.credits : 0;
      const unusedCredits = Math.max(0, currentCredits);
      const rolloverCap = Math.floor(planConfig.credits * 0.5);
      const rollover = Math.min(unusedCredits, rolloverCap);
      const newCredits = planConfig.credits + rollover;

      await supabase
        .from('profiles')
        .update({
          credits: newCredits,
          subscription_status: 'active',
        })
        .eq('id', userId);

      // Zaloguj rollover do tabeli credit_rollover_log
      if (rollover > 0) {
        try {
          await supabase.from('credit_rollover_log').insert({
            user_id: userId,
            rolled_over: rollover,
            previous_balance: currentCredits,
            new_balance: newCredits,
            plan: profile.plan,
          });
        } catch {
          // tabela może nie istnieć — ignore
        }
      }

      logger.info('[Stripe] Credits renewed with rollover', {
        userId,
        plan: profile.plan,
        baseCredits: planConfig.credits,
        rollover,
        total: newCredits,
      });

      // Oznacz abandoned checkout jako completed
      try {
        await supabase
          .from('abandoned_checkouts')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('user_id', userId)
          .eq('status', 'pending');
      } catch {
        // silent
      }
    }
  }
}

async function handlePaymentFailed(invoice: Stripe.Invoice) {
  const userId = await resolveUserIdFromInvoice(invoice, stripe);
  if (!userId) {
    logger.warn('[Stripe] payment_failed without resolvable user', { invoiceId: invoice.id });
    return;
  }

  await supabase
    .from('profiles')
    .update({ subscription_status: 'past_due' })
    .eq('id', userId);

  await supabase.from('notifications').insert({
    user_id: userId,
    type: 'payment_failed',
    title: 'Płatność nieudana',
    message:
      'Nie udało się pobrać opłaty za subskrypcję. Zaktualizuj metodę płatności w ustawieniach konta.',
    metadata: { invoiceId: invoice.id },
  });
}

// ============================================
// USAGE TRACKING
// ============================================

export async function trackUsage(
  userId: string,
  action: keyof typeof PRICING.costs,
  metadata?: Record<string, unknown>
) {
  const cost = PRICING.costs[action];

  try {
    await deductCredits(userId, cost, action, metadata);
    return { success: true, cost };
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === 'Insufficient credits' || isInsufficientCreditsError(error))) {
      return { success: false, error: 'insufficient_credits', cost };
    }
    throw error;
  }
}

export async function getUsageStats(userId: string, days: number = 30) {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const { data } = await supabase
    .from('usage_tracking')
    .select('*')
    .eq('user_id', userId)
    .gte('created_at', startDate.toISOString())
    .order('created_at', { ascending: false });

  const stats = {
    totalCreditsUsed: 0,
    byAction: {} as Record<string, number>,
    byDay: {} as Record<string, number>
  };

  data?.forEach(usage => {
    stats.totalCreditsUsed += usage.credits_used;
    stats.byAction[usage.action] = (stats.byAction[usage.action] || 0) + usage.credits_used;

    const day = new Date(usage.created_at).toISOString().split('T')[0];
    stats.byDay[day] = (stats.byDay[day] || 0) + usage.credits_used;
  });

  return stats;
}

export default stripe;

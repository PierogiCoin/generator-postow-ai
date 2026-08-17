import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const constructEvent = vi.fn();
const handleStripeWebhook = vi.fn();

vi.mock('@server/stripe', () => ({
  default: {
    webhooks: {
      constructEvent: (...args: unknown[]) => constructEvent(...args),
    },
  },
  handleStripeWebhook: (...args: unknown[]) => handleStripeWebhook(...args),
}));

vi.mock('@server/logger', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { POST } from '../src/app/api/payments/webhook/route';

describe('stripe webhook Next.js route', () => {
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;

  beforeEach(() => {
    constructEvent.mockReset();
    handleStripeWebhook.mockReset();
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  });

  it('returns 503 when STRIPE_WEBHOOK_SECRET is not set', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;
    const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
      method: 'POST',
      body: 'body',
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
  });

  it('returns 400 when signature header is missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
      method: 'POST',
      body: 'body',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Missing stripe signature');
  });

  it('returns 400 when signature verification fails', async () => {
    constructEvent.mockImplementation(() => {
      throw new Error('invalid signature');
    });

    const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'sig_bad' },
      body: 'raw_body',
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('invalid signature');
  });

  it('calls handleStripeWebhook and returns 200 on valid event', async () => {
    const event = { id: 'evt_1', type: 'checkout.session.completed' };
    constructEvent.mockReturnValue(event);
    handleStripeWebhook.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'sig_valid' },
      body: 'raw_body',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.received).toBe(true);
    expect(handleStripeWebhook).toHaveBeenCalledWith(event);
  });
});

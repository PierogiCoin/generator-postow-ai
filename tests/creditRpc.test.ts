import { describe, expect, it, afterEach } from 'vitest';
import { creditRpcThrowMessage, isInsufficientCreditsError } from '../server/lib/creditRpc';
import { isAuthorizedCron } from '../server/lib/cronAuth';

describe('creditRpcThrowMessage', () => {
  it('mapuje insufficient_credits z PostgREST', () => {
    expect(creditRpcThrowMessage({ message: 'insufficient_credits' })).toBe('Insufficient credits');
    expect(isInsufficientCreditsError({ message: 'ERROR: insufficient_credits' })).toBe(true);
  });

  it('mapuje user_not_found', () => {
    expect(creditRpcThrowMessage({ message: 'user_not_found', details: '' })).toBe('User not found');
  });

  it('mapuje invalid_amount', () => {
    expect(creditRpcThrowMessage({ message: 'invalid_amount' })).toBe('invalid_amount');
  });

  it('zachowuje nieznany komunikat', () => {
    expect(creditRpcThrowMessage({ message: 'connection refused' })).toBe('connection refused');
  });
});

describe('isAuthorizedCron', () => {
  const previous = process.env.CRON_SECRET;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = previous;
    }
  });

  it('odrzuca request gdy brak CRON_SECRET', () => {
    delete process.env.CRON_SECRET;
    const req = new Request('http://localhost/api/cron/scheduler', {
      headers: { authorization: 'Bearer x' },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('akceptuje Bearer zgodny z CRON_SECRET', () => {
    process.env.CRON_SECRET = 'test-cron-secret';
    const ok = new Request('http://localhost/api/cron/scheduler', {
      headers: { authorization: 'Bearer test-cron-secret' },
    });
    const bad = new Request('http://localhost/api/cron/scheduler', {
      headers: { authorization: 'Bearer other' },
    });
    expect(isAuthorizedCron(ok)).toBe(true);
    expect(isAuthorizedCron(bad)).toBe(false);

    const viaHeader = new Request('http://localhost/api/cron/scheduler', {
      headers: { 'x-cron-key': 'test-cron-secret' },
    });
    expect(isAuthorizedCron(viaHeader)).toBe(true);
  });
});

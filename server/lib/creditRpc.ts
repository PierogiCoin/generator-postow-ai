/** Parsowanie błędów RPC debit_credits / credit_credits (Postgres RAISE EXCEPTION). */

function rpcErrorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object') {
    const o = error as { message?: string; details?: string; hint?: string };
    return [o.message, o.details, o.hint].filter(Boolean).join(' ');
  }
  return String(error);
}

export function isInsufficientCreditsError(error: unknown): boolean {
  return /insufficient_credits/i.test(rpcErrorText(error));
}

export function creditRpcThrowMessage(error: unknown): string {
  const text = rpcErrorText(error);
  if (/insufficient_credits/i.test(text)) return 'Insufficient credits';
  if (/user_not_found/i.test(text)) return 'User not found';
  if (/invalid_amount/i.test(text)) return 'invalid_amount';
  return text || 'Credit operation failed';
}

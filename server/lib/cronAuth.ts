/**
 * Vercel Cron wysyła `Authorization: Bearer $CRON_SECRET`.
 * Ręczny trigger może użyć tego samego sekretu w `x-cron-key`.
 */
export function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get('authorization');
  if (auth === `Bearer ${secret}`) return true;
  return req.headers.get('x-cron-key') === secret;
}


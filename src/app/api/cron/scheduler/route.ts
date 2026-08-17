import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@server/lib/cronAuth';
import { runSchedulerTick } from '@server/jobs/schedulerJob';
import logger from '@server/logger';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await runSchedulerTick();
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    logger.error('[cron/scheduler]', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Scheduler failed' },
      { status: 500 }
    );
  }
}

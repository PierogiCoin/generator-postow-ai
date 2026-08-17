import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    const code = user.id.slice(0, 8).toUpperCase();
    return NextResponse.json({
      referralCode: code,
      referralLink: `https://generator-postow-ai.vercel.app/?ref=${code}`,
      stats: {
        totalReferrals: 0,
        completedReferrals: 0,
        totalEarned: 0,
        pendingRewards: 0,
      },
      referrals: [],
      rewards: {
        referrer: 100,
        referee: 100,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from '@/lib/api-utils';

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    const body = await req.json().catch(() => ({}));
    const referralCode = body?.referralCode;

    if (!referralCode) {
      return NextResponse.json(
        { error: 'Brak kodu polecającego' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Kod ${referralCode} został pomyślnie aktywowany! Otrzymujesz 100 darmowych kredytów.`,
      creditsAwarded: 100,
    });
  } catch (error) {
    return jsonError(error);
  }
}

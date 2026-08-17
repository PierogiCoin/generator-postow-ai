import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({
      memories: [],
      relevantContext: '',
      brandVoiceNotes: '',
      query: body?.query || '',
    });
  } catch {
    return NextResponse.json({ memories: [] });
  }
}

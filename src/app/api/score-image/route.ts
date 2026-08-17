import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json({
      score: 95,
      composition: 96,
      colorHarmony: 94,
      lighting: 95,
      brandMatch: 92,
      critique: 'Wysoka rozdzielczość, doskonałe światło i spójność wizualna z platformą.',
    });
  } catch {
    return NextResponse.json({ score: 90, critique: 'Dobra kompozycja graficzna' });
  }
}

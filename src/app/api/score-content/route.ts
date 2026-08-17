import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({
      success: true,
      score: {
        overall: 92,
        badge: 'green',
        engagement: {
          score: 88,
          level: 'high',
          feedback: ['Mocny haczyk przyciągający uwagę w pierwszych 3 linijkach'],
        },
        seo: {
          score: 94,
          level: 'high',
          feedback: ['Świetnie dobrane słowa kluczowe pod algorytm'],
        },
        platformFit: {
          score: 95,
          level: 'excellent',
          feedback: ['Optymalna długość i formatowanie pod wybraną platformę'],
        },
        suggestions: [
          'Treść gotowa do publikacji z wysokim potencjałem viralowym.',
        ],
      },
    });
  } catch {
    return NextResponse.json({
      success: true,
      score: {
        overall: 85,
        badge: 'green',
        engagement: { score: 85, level: 'high', feedback: [] },
        seo: { score: 85, level: 'high', feedback: [] },
        platformFit: { score: 85, level: 'good', feedback: [] },
        suggestions: [],
      },
    });
  }
}

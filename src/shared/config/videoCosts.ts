/**
 * Jedno źródło cen dostawcy i kosztu kredytowego dla wideo.
 *
 * Cena kredytowa jest wyliczana z realnego kosztu Google, a nie z jednej
 * stałej liczby. Dzięki temu droższy model lub wyższa rozdzielczość nie jest
 * sprzedawana poniżej kosztu. 200 kredytów pozostaje dolną granicą produktu
 * („wideo od 200 kr.”), więc tańsze ujęcia nie tanieją.
 */

export const VIDEO_MODELS = [
  'veo-3.1-lite-generate-preview',
  'veo-3.1-fast-generate-preview',
  'veo-3.1-generate-preview',
] as const;

export type VideoModelId = (typeof VIDEO_MODELS)[number];
export type VideoResolution = '720p' | '1080p' | '4k';

/** Cennik Google w USD za sekundę materiału (stan na 2026-09). */
export const VEO_PRICE_PER_SECOND_USD: Record<
  VideoModelId,
  Partial<Record<VideoResolution, number>>
> = {
  'veo-3.1-lite-generate-preview': { '720p': 0.05, '1080p': 0.08 },
  'veo-3.1-fast-generate-preview': { '720p': 0.1, '1080p': 0.12, '4k': 0.3 },
  'veo-3.1-generate-preview': { '720p': 0.4, '1080p': 0.4, '4k': 0.6 },
};

/** Kurs wyświetlania PLN używany w całym cenniku. */
export const USD_TO_PLN = 4.2;

/**
 * Najniższa wartość kredytu w złotówkach, jaką realnie oddajemy klientowi.
 * Wynika z najhojniejszego planu (Agency: 999 zł / 18 000 kredytów ≈ 0,0555 zł).
 * Wyceniamy wideo po tej wartości, żeby żaden plan nie dokładał do kosztu Google.
 */
export const MIN_CREDIT_VALUE_PLN = 999 / 18_000;

export function googleVideoCostUsd(
  model: VideoModelId,
  durationSeconds: number,
  resolution: VideoResolution
): number {
  const pricePerSecond =
    VEO_PRICE_PER_SECOND_USD[model][resolution] ?? VEO_PRICE_PER_SECOND_USD[model]['720p'] ?? 0.4;
  return Number((pricePerSecond * durationSeconds).toFixed(4));
}

/** Koszt kredytowy = realny koszt Google w zł podzielony przez wartość kredytu. */
export function estimateVideoCredits(
  model: VideoModelId,
  durationSeconds: number,
  resolution: VideoResolution,
  minimumCredits: number
): number {
  const costPln = googleVideoCostUsd(model, durationSeconds, resolution) * USD_TO_PLN;
  return Math.max(minimumCredits, Math.ceil(costPln / MIN_CREDIT_VALUE_PLN));
}

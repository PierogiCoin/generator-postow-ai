/** Public support inbox — one address for landing, pricing modal, and 404. */
export const SUPPORT_EMAIL = 'support@generatorpostow.pl';

export function supportMailto(subject?: string): string {
  if (!subject) return `mailto:${SUPPORT_EMAIL}`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

export interface StoryboardSourceVersion {
  id: string;
  label: string;
}

export function storyboardSourceVersionLabel(name?: string, createdAt?: string | null) {
  if (name?.trim()) return name.trim().slice(0, 120);
  const time = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(time)
    ? new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }).format(time)
    : 'Eksport storyboardu';
}

const briefKey = (owner: string) => JSON.stringify(['storyboard-post-brief', owner]);

export function saveStoryboardPostBrief(owner: string, text: string) {
  const brief = text.trim();
  if (!brief) return false;
  try {
    sessionStorage.setItem(briefKey(owner), brief);
    return true;
  } catch {
    return false;
  }
}

export function readStoryboardPostBrief(owner: string) {
  try {
    return sessionStorage.getItem(briefKey(owner)) ?? '';
  } catch {
    return '';
  }
}

export function clearStoryboardPostBrief(owner: string) {
  try { sessionStorage.removeItem(briefKey(owner)); }
  catch { /* Browser storage can be unavailable. */ }
}

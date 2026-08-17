export interface UserAuthInfo {
  id?: string;
  email?: string;
  appMetadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

/**
 * Checks if a user has admin privileges based on env allowlists or Supabase app_metadata.
 */
export function isAdminUser(user: UserAuthInfo | null | undefined): boolean {
  if (!user) return false;

  const adminIds = (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (user.id && adminIds.includes(user.id)) {
    return true;
  }

  const adminEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (user.email && adminEmails.includes(user.email.toLowerCase())) {
    return true;
  }

  const appMeta = user.appMetadata || {};
  if (appMeta.role === 'admin' || appMeta.is_admin === true) {
    return true;
  }

  return false;
}

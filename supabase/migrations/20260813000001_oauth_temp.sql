-- OAuth temp store for Twitter 1.0a (serverless-safe)
-- 2026-08-13

CREATE TABLE IF NOT EXISTS public.oauth_temp (
  key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  secret text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS oauth_temp_expires_at_idx ON public.oauth_temp (expires_at);

ALTER TABLE public.oauth_temp ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oauth_temp FROM anon, authenticated;
GRANT ALL ON public.oauth_temp TO service_role;

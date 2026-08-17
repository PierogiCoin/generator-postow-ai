import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  '';
const supabaseServiceKey =
  process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseServiceKey && process.env.VERCEL) {
  console.warn('[supabase] SUPABASE_SERVICE_KEY is missing — admin/billing calls will fail');
}

export const supabase = createClient(
  supabaseUrl || 'https://mock-url.supabase.co',
  supabaseServiceKey || 'mock-supabase-service-key'
);

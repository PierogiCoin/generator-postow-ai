-- Billing hardening: atomowe kredyty, ochrona kolumn, idempotencja Stripe
-- 2026-08-13

-- ----------------------------------------------------------------------
-- 1. debit_credits / credit_credits — tylko service_role
-- ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.debit_credits(p_user_id uuid, p_amount integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_bal integer;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  UPDATE public.profiles
  SET credits = credits - p_amount
  WHERE id = p_user_id
    AND credits >= p_amount
  RETURNING credits INTO new_bal;

  IF new_bal IS NULL THEN
    RAISE EXCEPTION 'insufficient_credits';
  END IF;

  RETURN new_bal;
END;
$$;

CREATE OR REPLACE FUNCTION public.credit_credits(p_user_id uuid, p_amount integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_bal integer;
BEGIN
  IF p_amount IS NULL OR p_amount < 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  IF p_amount = 0 THEN
    SELECT credits INTO new_bal FROM public.profiles WHERE id = p_user_id;
    IF new_bal IS NULL THEN
      RAISE EXCEPTION 'user_not_found';
    END IF;
    RETURN new_bal;
  END IF;

  UPDATE public.profiles
  SET credits = credits + p_amount
  WHERE id = p_user_id
  RETURNING credits INTO new_bal;

  IF new_bal IS NULL THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;

  RETURN new_bal;
END;
$$;

REVOKE ALL ON FUNCTION public.debit_credits(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.debit_credits(uuid, integer) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.debit_credits(uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.credit_credits(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.credit_credits(uuid, integer) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_credits(uuid, integer) TO service_role;

-- ----------------------------------------------------------------------
-- 2. authenticated nie może zmieniać kolumn billingowych (plan/credits/stripe/deal)
-- ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_billing_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text;
BEGIN
  jwt_role := COALESCE(auth.role(), '');

  IF jwt_role IN ('service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  -- Migracje / SQL editor bez JWT
  IF jwt_role = '' AND current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.plan := 'free';
    NEW.credits := 100;
    NEW.stripe_customer_id := NULL;
    NEW.subscription_id := NULL;
    NEW.subscription_status := NULL;
    NEW.subscription_current_period_end := NULL;
    NEW.deal_source := NULL;
    NEW.deal_tier := NULL;
    NEW.deal_redeemed_at := NULL;
    RETURN NEW;
  END IF;

  NEW.plan := OLD.plan;
  NEW.credits := OLD.credits;
  NEW.stripe_customer_id := OLD.stripe_customer_id;
  NEW.subscription_id := OLD.subscription_id;
  NEW.subscription_status := OLD.subscription_status;
  NEW.subscription_current_period_end := OLD.subscription_current_period_end;
  NEW.deal_source := OLD.deal_source;
  NEW.deal_tier := OLD.deal_tier;
  NEW.deal_redeemed_at := OLD.deal_redeemed_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_billing ON public.profiles;
CREATE TRIGGER profiles_protect_billing
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_billing_columns();

-- ----------------------------------------------------------------------
-- 3. stripe_events — unique event_id do insert-first idempotencji
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stripe_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL,
  type text,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS stripe_events_event_id_key
  ON public.stripe_events (event_id);

ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_events FROM anon, authenticated;
GRANT ALL ON public.stripe_events TO service_role;

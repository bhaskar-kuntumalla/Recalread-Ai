-- DRAFT MIGRATION 0001 (UNEXECUTED) — Canonical User Profile & Auth Trigger.
-- Strictly additive & idempotent. Do NOT execute until reviewed against target Supabase project.

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.user_learning_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  preferred_language text NOT NULL DEFAULT 'same_as_input',
  auto_detect_enabled boolean NOT NULL DEFAULT true,
  difficulty text NOT NULL DEFAULT 'intermediate'
    CHECK (difficulty IN ('beginner', 'intermediate', 'advanced')),
  simple_explanations boolean NOT NULL DEFAULT true,
  include_examples boolean NOT NULL DEFAULT true,
  step_by_step boolean NOT NULL DEFAULT true,
  explanation_styles text[] NOT NULL DEFAULT ARRAY['simple'],
  current_topics text[] NOT NULL DEFAULT ARRAY[]::text[],
  daily_page_goal integer NOT NULL DEFAULT 15 CHECK (daily_page_goal >= 1),
  daily_minutes_goal integer NOT NULL DEFAULT 30 CHECK (daily_minutes_goal >= 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Additive column safety if table already exists from an earlier draft
ALTER TABLE public.user_learning_profiles ADD COLUMN IF NOT EXISTS simple_explanations boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_learning_profiles ADD COLUMN IF NOT EXISTS include_examples boolean NOT NULL DEFAULT true;
ALTER TABLE public.user_learning_profiles ADD COLUMN IF NOT EXISTS step_by_step boolean NOT NULL DEFAULT true;

ALTER TABLE public.user_learning_profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_learning_profiles'
      AND policyname = 'Users manage own learning profile'
  ) THEN
    CREATE POLICY "Users manage own learning profile"
      ON public.user_learning_profiles
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_user_learning_profiles_updated_at ON public.user_learning_profiles;
CREATE TRIGGER trg_user_learning_profiles_updated_at
  BEFORE UPDATE ON public.user_learning_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user_rr_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_learning_profiles (user_id, display_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'on_auth_user_created_rr_profile'
  ) THEN
    CREATE TRIGGER on_auth_user_created_rr_profile
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_user_rr_profile();
  END IF;
END $$;

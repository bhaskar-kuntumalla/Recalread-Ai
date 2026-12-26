-- DRAFT MIGRATION 0004 (UNEXECUTED) — Learning, Annotations, Flashcards, Quizzes, Activity & Reminders.
-- Uses canonical public.user_learning_profiles from 0001 (duplicate learning_profiles removed).
-- Includes ON DELETE CASCADE FKs to public.books(id), cross-tenant parent-ownership RLS checks,
-- idempotent DO $$ policy guards, updated_at triggers, and FTS indexes.

CREATE TABLE IF NOT EXISTS public.reading_activity (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_date date NOT NULL,
  pages_read integer NOT NULL DEFAULT 0 CHECK (pages_read >= 0),
  minutes_read integer NOT NULL DEFAULT 0 CHECK (minutes_read >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, activity_date)
);

CREATE TABLE IF NOT EXISTS public.highlights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number >= 1),
  text text NOT NULL,
  color text NOT NULL CHECK (color IN ('yellow', 'green', 'blue', 'pink')),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_highlights_user_book ON public.highlights (user_id, book_id, page_number);

CREATE TABLE IF NOT EXISTS public.bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number >= 1),
  title text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_book ON public.bookmarks (user_id, book_id, page_number);

CREATE TABLE IF NOT EXISTS public.learning_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NULL REFERENCES public.books(id) ON DELETE CASCADE,
  page_number integer NULL CHECK (page_number IS NULL OR page_number >= 1),
  kind text NOT NULL CHECK (kind IN ('personal', 'ai')),
  title text NOT NULL,
  content text NOT NULL,
  source_text text NULL,
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learning_notes_user_book ON public.learning_notes (user_id, book_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_learning_notes_fts
  ON public.learning_notes
  USING GIN (to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(content, '')));

CREATE TABLE IF NOT EXISTS public.summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('book', 'chapter', 'page')),
  label text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_summaries_user_book ON public.summaries (user_id, book_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NULL REFERENCES public.books(id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  explanation text NOT NULL DEFAULT '',
  source_page integer NULL CHECK (source_page IS NULL OR source_page >= 1),
  mastery text NOT NULL DEFAULT 'new' CHECK (mastery IN ('new', 'learning', 'mastered')),
  review_count integer NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  last_reviewed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcards_user_book ON public.flashcards (user_id, book_id, mastery);

CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NULL REFERENCES public.books(id) ON DELETE CASCADE,
  title text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  questions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quizzes_user_book ON public.quizzes (user_id, book_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  book_id uuid NULL REFERENCES public.books(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score >= 0),
  total integer NOT NULL CHECK (total >= 0),
  answers_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_quiz ON public.quiz_attempts (user_id, quiz_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.study_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  type text NOT NULL CHECK (type IN ('reading', 'unfinished_book', 'flashcards', 'quiz', 'goal', 'custom')),
  reminder_time text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  note text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_reminders_user ON public.study_reminders (user_id);

-- updated_at triggers
DROP TRIGGER IF EXISTS trg_reading_activity_updated_at ON public.reading_activity;
CREATE TRIGGER trg_reading_activity_updated_at BEFORE UPDATE ON public.reading_activity FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_highlights_updated_at ON public.highlights;
CREATE TRIGGER trg_highlights_updated_at BEFORE UPDATE ON public.highlights FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_bookmarks_updated_at ON public.bookmarks;
CREATE TRIGGER trg_bookmarks_updated_at BEFORE UPDATE ON public.bookmarks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_learning_notes_updated_at ON public.learning_notes;
CREATE TRIGGER trg_learning_notes_updated_at BEFORE UPDATE ON public.learning_notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_flashcards_updated_at ON public.flashcards;
CREATE TRIGGER trg_flashcards_updated_at BEFORE UPDATE ON public.flashcards FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_study_reminders_updated_at ON public.study_reminders;
CREATE TRIGGER trg_study_reminders_updated_at BEFORE UPDATE ON public.study_reminders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.reading_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.highlights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_reminders ENABLE ROW LEVEL SECURITY;

-- Idempotent RLS policies with cross-tenant parent-ownership checks
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'reading_activity' AND policyname = 'Users manage own reading_activity') THEN
    CREATE POLICY "Users manage own reading_activity" ON public.reading_activity FOR ALL
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_reminders' AND policyname = 'Users manage own study_reminders') THEN
    CREATE POLICY "Users manage own study_reminders" ON public.study_reminders FOR ALL
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'highlights' AND policyname = 'Users manage own highlights') THEN
    CREATE POLICY "Users manage own highlights" ON public.highlights FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bookmarks' AND policyname = 'Users manage own bookmarks') THEN
    CREATE POLICY "Users manage own bookmarks" ON public.bookmarks FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'summaries' AND policyname = 'Users manage own summaries') THEN
    CREATE POLICY "Users manage own summaries" ON public.summaries FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'learning_notes' AND policyname = 'Users manage own learning_notes') THEN
    CREATE POLICY "Users manage own learning_notes" ON public.learning_notes FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (
        auth.uid() = user_id
        AND (book_id IS NULL OR EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flashcards' AND policyname = 'Users manage own flashcards') THEN
    CREATE POLICY "Users manage own flashcards" ON public.flashcards FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (
        auth.uid() = user_id
        AND (book_id IS NULL OR EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'quizzes' AND policyname = 'Users manage own quizzes') THEN
    CREATE POLICY "Users manage own quizzes" ON public.quizzes FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (
        auth.uid() = user_id
        AND (book_id IS NULL OR EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'quiz_attempts' AND policyname = 'Users manage own quiz_attempts') THEN
    CREATE POLICY "Users manage own quiz_attempts" ON public.quiz_attempts FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (SELECT 1 FROM public.quizzes q WHERE q.id = quiz_id AND q.user_id = auth.uid())
        AND (book_id IS NULL OR EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()))
      );
  END IF;
END $$;

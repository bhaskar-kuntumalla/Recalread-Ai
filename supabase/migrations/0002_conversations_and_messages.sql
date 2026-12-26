-- DRAFT MIGRATION 0002 (UNEXECUTED) — Conversations & Messages.
-- Matches src/lib/repositories/types.ts DTOs 1:1.
-- Includes cross-tenant parent-ownership RLS check on messages.
-- Strictly additive & idempotent.

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  context_type text NOT NULL DEFAULT 'general'
    CHECK (context_type IN ('general', 'book', 'image')),
  book_id uuid NULL,
  image_id uuid NULL,
  resource_name text NULL,
  title text NOT NULL DEFAULT 'New conversation',
  title_source text NOT NULL DEFAULT 'auto'
    CHECK (title_source IN ('auto', 'manual')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_context_isolation CHECK (
    (context_type = 'general' AND book_id IS NULL AND image_id IS NULL) OR
    (context_type = 'book'    AND book_id IS NOT NULL AND image_id IS NULL) OR
    (context_type = 'image'   AND image_id IS NOT NULL AND book_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_recent
  ON public.conversations (user_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_user_book
  ON public.conversations (user_id, book_id) WHERE book_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_user_image
  ON public.conversations (user_id, image_id) WHERE image_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_title_fts
  ON public.conversations
  USING GIN (to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(resource_name, '')));

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversations;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  meta text NULL,
  language_code text NULL,
  sources_json jsonb NULL,
  document_name text NULL,
  model_id text NULL,
  status text NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'error')),
  error_message text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_messages_user_created
  ON public.messages (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_content_fts
  ON public.messages
  USING GIN (to_tsvector('english', COALESCE(content, '')));

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'conversations'
      AND policyname = 'Users manage own conversations'
  ) THEN
    CREATE POLICY "Users manage own conversations"
      ON public.conversations
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'messages'
      AND policyname = 'Users manage own messages'
  ) THEN
    CREATE POLICY "Users manage own messages"
      ON public.messages
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
          SELECT 1 FROM public.conversations c
          WHERE c.id = conversation_id AND c.user_id = auth.uid()
        )
      );
  END IF;
END $$;

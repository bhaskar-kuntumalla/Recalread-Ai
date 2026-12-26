-- DRAFT MIGRATION 0003 (UNEXECUTED) — Digital Library, M:N Book-Image Links & Reading Progress.
-- Strictly additive & idempotent. Hardened with cross-tenant parent-ownership RLS checks.
-- Storage buckets and storage.objects RLS live in 0005_storage_buckets_and_policies.sql.

CREATE TABLE IF NOT EXISTS public.folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id uuid NULL REFERENCES public.folders(id) ON DELETE SET NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (user_id, name)
);

CREATE TABLE IF NOT EXISTS public.books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_id uuid NULL REFERENCES public.folders(id) ON DELETE SET NULL,
  title text NOT NULL,
  author text NULL,
  cover_storage_path text NULL,
  file_storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  sha256_hash text NOT NULL,
  page_count integer NULL CHECK (page_count IS NULL OR page_count > 0),
  extraction_status text NOT NULL DEFAULT 'ready'
    CHECK (extraction_status IN ('ready', 'too_large_for_ai', 'scanned_needs_ocr', 'failed')),
  extraction_error text NULL,
  last_opened_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_books_user_recent ON public.books (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_books_user_hash ON public.books (user_id, sha256_hash, file_size_bytes);
CREATE INDEX IF NOT EXISTS idx_books_title_fts
  ON public.books
  USING GIN (to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(author, '') || ' ' || COALESCE(file_name, '')));

CREATE TABLE IF NOT EXISTS public.book_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number >= 1),
  text_content text NOT NULL DEFAULT '',
  ocr_used boolean NOT NULL DEFAULT false,
  UNIQUE (book_id, page_number)
);

CREATE INDEX IF NOT EXISTS idx_book_pages_fts
  ON public.book_pages
  USING GIN (to_tsvector('english', COALESCE(text_content, '')));

CREATE TABLE IF NOT EXISTS public.images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_id uuid NULL REFERENCES public.folders(id) ON DELETE SET NULL,
  title text NOT NULL,
  file_storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  sha256_hash text NOT NULL,
  width integer NULL,
  height integer NULL,
  ocr_text text NULL,
  ocr_status text NULL CHECK (ocr_status IS NULL OR ocr_status IN ('pending', 'ready', 'failed')),
  vision_summary text NULL,
  vision_provider text NULL,
  last_opened_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_images_user_recent ON public.images (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_images_user_hash ON public.images (user_id, sha256_hash, file_size_bytes);
CREATE INDEX IF NOT EXISTS idx_images_fts
  ON public.images
  USING GIN (to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(ocr_text, '') || ' ' || COALESCE(vision_summary, '')));

-- M:N book <-> image links. Deleting a book deletes ONLY the link row.
CREATE TABLE IF NOT EXISTS public.book_images (
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  image_id uuid NOT NULL REFERENCES public.images(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (book_id, image_id)
);

CREATE TABLE IF NOT EXISTS public.resource_collections (
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_type text NOT NULL CHECK (resource_type IN ('book', 'image')),
  resource_id uuid NOT NULL,
  PRIMARY KEY (collection_id, resource_type, resource_id)
);

CREATE TABLE IF NOT EXISTS public.resource_tags (
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_type text NOT NULL CHECK (resource_type IN ('book', 'image')),
  resource_id uuid NOT NULL,
  PRIMARY KEY (tag_id, resource_type, resource_id)
);

CREATE TABLE IF NOT EXISTS public.reading_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  last_page integer NOT NULL DEFAULT 1 CHECK (last_page >= 1),
  max_page_reached integer NOT NULL DEFAULT 1 CHECK (max_page_reached >= 1),
  percent_complete numeric(5,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'reading', 'completed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, book_id)
);

-- updated_at triggers
DROP TRIGGER IF EXISTS trg_folders_updated_at ON public.folders;
CREATE TRIGGER trg_folders_updated_at BEFORE UPDATE ON public.folders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_collections_updated_at ON public.collections;
CREATE TRIGGER trg_collections_updated_at BEFORE UPDATE ON public.collections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_books_updated_at ON public.books;
CREATE TRIGGER trg_books_updated_at BEFORE UPDATE ON public.books FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_images_updated_at ON public.images;
CREATE TRIGGER trg_images_updated_at BEFORE UPDATE ON public.images FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_reading_progress_updated_at ON public.reading_progress;
CREATE TRIGGER trg_reading_progress_updated_at BEFORE UPDATE ON public.reading_progress FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_progress ENABLE ROW LEVEL SECURITY;

-- Non-recursive helper to validate folders.parent_id ownership without PostgreSQL RLS recursion (42P17).
CREATE OR REPLACE FUNCTION public.rr_owns_folder(p_folder_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT p_folder_id IS NULL OR EXISTS (
    SELECT 1 FROM public.folders f
    WHERE f.id = p_folder_id AND f.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.rr_owns_folder(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rr_owns_folder(uuid) TO authenticated;

-- Base policies for top-level owned tables (idempotent DROP + CREATE so reruns pick up hardened checks)
DO $$
BEGIN
  DROP POLICY IF EXISTS "Users manage own folders" ON public.folders;
  CREATE POLICY "Users manage own folders" ON public.folders FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id AND public.rr_owns_folder(parent_id));

  DROP POLICY IF EXISTS "Users manage own collections" ON public.collections;
  CREATE POLICY "Users manage own collections" ON public.collections FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "Users manage own tags" ON public.tags;
  CREATE POLICY "Users manage own tags" ON public.tags FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "Users manage own books" ON public.books;
  CREATE POLICY "Users manage own books" ON public.books FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND (folder_id IS NULL OR EXISTS (SELECT 1 FROM public.folders f WHERE f.id = folder_id AND f.user_id = auth.uid()))
    );

  DROP POLICY IF EXISTS "Users manage own images" ON public.images;
  CREATE POLICY "Users manage own images" ON public.images FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND (folder_id IS NULL OR EXISTS (SELECT 1 FROM public.folders f WHERE f.id = folder_id AND f.user_id = auth.uid()))
    );
END $$;

-- Hardened child/junction policies verifying parent ownership (including polymorphic resource_id) belongs to auth.uid()
DO $$
BEGIN
  DROP POLICY IF EXISTS "Users manage own book_pages" ON public.book_pages;
  CREATE POLICY "Users manage own book_pages" ON public.book_pages FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid())
    );

  DROP POLICY IF EXISTS "Users manage own book_images" ON public.book_images;
  CREATE POLICY "Users manage own book_images" ON public.book_images FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid())
      AND EXISTS (SELECT 1 FROM public.images i WHERE i.id = image_id AND i.user_id = auth.uid())
    );

  DROP POLICY IF EXISTS "Users manage own reading_progress" ON public.reading_progress;
  CREATE POLICY "Users manage own reading_progress" ON public.reading_progress FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid())
    );

  DROP POLICY IF EXISTS "Users manage own resource_collections" ON public.resource_collections;
  CREATE POLICY "Users manage own resource_collections" ON public.resource_collections FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_id AND c.user_id = auth.uid())
      AND (
        (resource_type = 'book' AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = resource_id AND b.user_id = auth.uid()))
        OR (resource_type = 'image' AND EXISTS (SELECT 1 FROM public.images i WHERE i.id = resource_id AND i.user_id = auth.uid()))
      )
    );

  DROP POLICY IF EXISTS "Users manage own resource_tags" ON public.resource_tags;
  CREATE POLICY "Users manage own resource_tags" ON public.resource_tags FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND EXISTS (SELECT 1 FROM public.tags t WHERE t.id = tag_id AND t.user_id = auth.uid())
      AND (
        (resource_type = 'book' AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = resource_id AND b.user_id = auth.uid()))
        OR (resource_type = 'image' AND EXISTS (SELECT 1 FROM public.images i WHERE i.id = resource_id AND i.user_id = auth.uid()))
      )
    );
END $$;

-- Attach additive FKs on conversations (created in 0002) and harden conversations ownership RLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_conversations_book') THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT fk_conversations_book
      FOREIGN KEY (book_id) REFERENCES public.books(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_conversations_image') THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT fk_conversations_image
      FOREIGN KEY (image_id) REFERENCES public.images(id) ON DELETE CASCADE;
  END IF;

  DROP POLICY IF EXISTS "Users manage own conversations" ON public.conversations;
  CREATE POLICY "Users manage own conversations" ON public.conversations FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (
      auth.uid() = user_id
      AND (
        (context_type = 'general' AND book_id IS NULL AND image_id IS NULL)
        OR (context_type = 'book' AND image_id IS NULL AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = book_id AND b.user_id = auth.uid()))
        OR (context_type = 'image' AND book_id IS NULL AND EXISTS (SELECT 1 FROM public.images i WHERE i.id = image_id AND i.user_id = auth.uid()))
      )
    );
END $$;

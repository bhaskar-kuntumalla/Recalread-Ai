-- MIGRATION 0006 (NOT EXECUTED) — PDF documents, page-chunk OCR jobs, private storage.
-- Additive and idempotent. Written for manual execution by the project owner.
--
-- Access model:
--   * RLS is enabled on every table and NO policies are granted to anon/authenticated.
--     All reads and writes go through server route handlers using the service-role key,
--     which bypasses RLS. Every handler must check ownership itself (see src/lib/document-owner.ts).
--   * owner_key is either 'guest:<sha256 of guest session token>' or 'user:<auth user uuid>'.
--     The server derives it from a verified source. It is never accepted from the client.
--   * The storage bucket is private. Objects are reached only through short-lived signed URLs
--     created by the server.

-- ---------------------------------------------------------------------------
-- 1. Private storage bucket (20 MB cap, PDF only)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pdf-documents',
  'pdf-documents',
  false,
  20971520,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 20971520,
    allowed_mime_types = ARRAY['application/pdf'];

-- ---------------------------------------------------------------------------
-- 2. Documents
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pdf_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_key text NOT NULL,
  owner_kind text NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  file_name text NOT NULL DEFAULT 'document.pdf',
  storage_path text NOT NULL UNIQUE,
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 20971520),
  page_count integer NULL CHECK (page_count IS NULL OR (page_count > 0 AND page_count <= 500)),
  -- uploaded -> validating -> ocr_pending -> ocr_running -> ready | failed
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded', 'validating', 'ocr_pending', 'ocr_running', 'ready', 'failed')),
  has_extractable_text boolean NULL,
  -- Token held by the one validation request allowed to write the result. A stale
  -- request whose token no longer matches cannot overwrite a newer result.
  validation_token uuid NULL,
  last_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pdf_documents_owner_key_format CHECK (
    (owner_kind = 'guest' AND owner_key LIKE 'guest:%')
    OR (owner_kind = 'user' AND owner_key LIKE 'user:%')
  )
);

CREATE INDEX IF NOT EXISTS pdf_documents_owner_idx
  ON public.pdf_documents (owner_key, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. OCR chunks: one row per 10-page slice. Original page numbers are stored, so
--    merged text and citations keep the real PDF page numbers.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pdf_ocr_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.pdf_documents(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  start_page integer NOT NULL CHECK (start_page >= 1),
  end_page integer NOT NULL CHECK (end_page >= start_page),
  -- pending -> processing -> done | failed. A failed chunk may be re-queued by retry.
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  -- Lease: a worker owns the chunk only while lease_expires_at is in the future.
  lease_token uuid NULL,
  lease_expires_at timestamptz NULL,
  sarvam_job_id text NULL,
  -- Idempotency key persisted BEFORE the first Sarvam call. A re-claim after a crash reuses it,
  -- so Sarvam returns the original job instead of creating a duplicate.
  submission_key uuid NULL,
  job_submitted_at timestamptz NULL,
  -- Page-tagged OCR text for this chunk only: [{"page": 11, "text": "..."}]
  page_texts jsonb NULL,
  last_error text NULL,
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pdf_ocr_chunks_document_index_unique UNIQUE (document_id, chunk_index),
  CONSTRAINT pdf_ocr_chunks_page_range_unique UNIQUE (document_id, start_page, end_page)
);

CREATE INDEX IF NOT EXISTS pdf_ocr_chunks_claimable_idx
  ON public.pdf_ocr_chunks (document_id, status, lease_expires_at);

-- Idempotent upgrade for databases where the tables already exist without the new columns.
ALTER TABLE public.pdf_ocr_chunks ADD COLUMN IF NOT EXISTS submission_key uuid NULL;
ALTER TABLE public.pdf_ocr_chunks ADD COLUMN IF NOT EXISTS job_submitted_at timestamptz NULL;
ALTER TABLE public.pdf_documents ADD COLUMN IF NOT EXISTS validation_token uuid NULL;

-- ---------------------------------------------------------------------------
-- 4. Row-level security: enabled, with no client policies (service role only)
-- ---------------------------------------------------------------------------
ALTER TABLE public.pdf_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_ocr_chunks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pdf_documents FROM anon, authenticated;
REVOKE ALL ON public.pdf_ocr_chunks FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Atomic chunk claim. Returns at most one claimable chunk per document, and
--    marks it as processing with a fresh lease. Safe under concurrent callers
--    because the row is locked with FOR UPDATE SKIP LOCKED.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_pdf_ocr_chunk(
  p_document_id uuid,
  p_lease_seconds integer,
  p_max_attempts integer DEFAULT 3
)
RETURNS SETOF public.pdf_ocr_chunks
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_row public.pdf_ocr_chunks;
  v_token uuid := gen_random_uuid();
BEGIN
  IF p_lease_seconds IS NULL OR p_lease_seconds < 1 OR p_lease_seconds > 300 THEN
    RAISE EXCEPTION 'invalid lease duration';
  END IF;

  SELECT * INTO v_row
  FROM public.pdf_ocr_chunks
  WHERE document_id = p_document_id
    AND attempts < p_max_attempts
    AND (
      status = 'pending'
      -- An expired lease WITHOUT a Sarvam job means the worker died before submitting.
      -- A chunk that already has a job is never resubmitted here; the status step handles it.
      OR (status = 'processing' AND lease_expires_at < now() AND sarvam_job_id IS NULL)
    )
  ORDER BY chunk_index
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.pdf_ocr_chunks
  SET status = 'processing',
      lease_token = v_token,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempts = attempts + 1,
      updated_at = now()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN NEXT v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pdf_ocr_chunk(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pdf_ocr_chunk(uuid, integer, integer) TO service_role;

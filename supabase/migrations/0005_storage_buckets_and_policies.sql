-- DRAFT MIGRATION 0005 (UNEXECUTED) — Private Storage Buckets & Path-Scoped RLS.
-- Strictly additive & idempotent.
-- Path convention: {auth.uid()}/{resource_id}/{sanitized-filename}

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('books', 'books', false, 26214400, ARRAY['application/pdf']),
  ('covers', 'covers', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('images', 'images', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users access own private RecallRead objects'
  ) THEN
    CREATE POLICY "Users access own private RecallRead objects"
      ON storage.objects
      FOR ALL
      TO authenticated
      USING (
        bucket_id IN ('books', 'covers', 'images')
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
      WITH CHECK (
        bucket_id IN ('books', 'covers', 'images')
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;

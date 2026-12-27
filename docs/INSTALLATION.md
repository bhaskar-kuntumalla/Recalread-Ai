# Developer Installation Guide — RecallRead AI

This guide covers setting up **RecallRead AI** locally on Windows, macOS, or Linux.

---

## A. Prerequisites

- **Node.js**: v20+ (tested with `@types/node` `^20`)
- **npm**: v10+ (comes with Node.js)
- **Git**
- **Sarvam AI account & API key** ([dashboard.sarvam.ai](https://dashboard.sarvam.ai/))
- **Supabase project** ([supabase.com](https://supabase.com/)) for private PDF storage, OCR jobs, and optional cloud auth/sync

---

## B. Clone Repository

```bash
git clone https://github.com/bhaskar-kuntumalla/Recalread-Ai.git
cd Recalread-Ai
```

---

## C. Install Dependencies

```bash
npm install
```

---

## D. Environment Configuration

Create `.env.local` in the project root (see [.env.example](../.env.example)):

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | Yes | Server-only | Powers Sarvam 105B chat, Document Chat, Learning generation, Gemma 4 image vision, Bulbul v4 TTS, Saaras v4 STT, Mayura translation, and Document AI OCR. |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes (for Storage/Auth) | Public | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes (for Auth/Sync) | Public | Supabase anonymous key for client auth. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (for PDF upload/OCR) | Server-only | Used exclusively by server API routes (`src/lib/supabase/service.ts`) for signed upload URLs, ownership-checked PDF storage, and OCR chunk jobs. **Never expose to the browser.** |
| `UPSTASH_REDIS_REST_URL` | Optional | Server-only | Durable rate limiting across Vercel serverless instances. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Server-only | Upstash Redis REST token. |
| `RATE_LIMIT_SALT` | Optional | Server-only | Salt for hashing client IPs in rate-limit keys. |

---

## E. Supabase Configuration

1. Create a new Supabase project.
2. Copy your Project URL, `anon` public key, and `service_role` key into `.env.local`.
3. Open **Supabase SQL Editor** and execute the migrations in `supabase/migrations/` in order:
   - `0001_profiles_and_auth.sql`
   - `0002_conversations_and_messages.sql`
   - `0003_library_resources.sql`
   - `0004_learning_and_profile.sql`
   - `0005_storage_buckets_and_policies.sql`
   - `0006_pdf_documents_and_ocr_jobs.sql` (creates private `pdf-documents` bucket with 20 MB cap, `pdf_documents`, `pdf_ocr_chunks` with RLS enabled, and `claim_pdf_ocr_chunk` RPC)
4. In **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` to Redirect URLs.

---

## F. Sarvam AI Configuration

1. Obtain an API subscription key from Sarvam AI.
2. Set `SARVAM_API_KEY` in `.env.local`.
3. Never prefix `SARVAM_API_KEY` with `NEXT_PUBLIC_`.

---

## G. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## H. Production Build & Checks

```bash
npx tsc --noEmit
npm run lint
npm run build
npm start
```

---

## I. Troubleshooting

- **HTTP 500 / `"Sarvam API key is not configured"`**: Ensure `SARVAM_API_KEY` is in `.env.local` and restart `npm run dev`.
- **PDF upload fails with `503 Document storage is not configured`**: Ensure `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` are set and migration `0006` has been executed.
- **Guest mode works without Supabase**: Local conversations, Library metadata, and My Notes work in guest mode via `localStorage` / IndexedDB even if cloud auth is not configured.

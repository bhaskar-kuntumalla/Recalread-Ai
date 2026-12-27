# Deployment Guide (Vercel) — RecallRead AI

RecallRead AI is built for **Vercel** with **Supabase** and **Sarvam AI**.

---

## 1. Connect GitHub Repository

1. Push your branch to GitHub (`https://github.com/bhaskar-kuntumalla/Recalread-Ai`).
2. Import the repository in **Vercel → Add New Project**.
3. Keep Framework Preset as **Next.js** (build command `npm run build`, output `.next`).

## 2. Configure Production Environment Variables

In **Vercel → Project Settings → Environment Variables**, add:

- `SARVAM_API_KEY` (Server-only)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (Server-only)
- `UPSTASH_REDIS_REST_URL` (Recommended for durable rate limiting)
- `UPSTASH_REDIS_REST_TOKEN` (Recommended)
- `RATE_LIMIT_SALT` (Optional)

## 3. Configure Supabase Production URLs

In **Supabase → Authentication → URL Configuration**:
- Set **Site URL** to `https://recalread-ai.vercel.app/` (or your custom domain).
- Add `https://recalread-ai.vercel.app/auth/callback` to **Redirect URLs**.
- Confirm all migrations `0001`–`0006` have been executed in the production Supabase SQL Editor.

## 4. Deploy & Verify

1. Trigger deployment in Vercel.
2. Verify:
   - `/` loads cleanly.
   - Streaming chat (`POST /api/chat/stream`) returns `200`.
   - Direct PDF upload (`POST /api/documents` → `PUT` to Supabase Storage → `POST /api/documents/[id]/complete`) succeeds without hitting Vercel's 4.5 MB body limit.
   - `POST /api/document-chat` returns grounded `[Page N]` answers.

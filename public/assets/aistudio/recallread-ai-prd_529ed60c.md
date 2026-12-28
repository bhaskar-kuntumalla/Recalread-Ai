# Product Requirements Document (PRD) — RecallRead AI

**Version:** 2.0 (Clean Production Blueprint for Google AI Studio)\
**Author:** K. Bhaskar (Solo Developer)\
**Hackathon:** Sarvam Year-End Hackathon 2026 — Track: *Resolution 01: Read More Books*\
**Tagline:** *Read · Learn · Remember*\
**Repository Reference:** https://github.com/bhaskar-kuntumalla/Recalread-Ai\
**Current Live Reference:** https://recalread-ai.vercel.app/

---

## 1. Executive Summary & Core Vision

**RecallRead AI** is an AI-powered reading, understanding, and knowledge-retention SaaS platform—not just another PDF chatbot. It helps readers, students, exam aspirants, researchers, and lifelong learners actually finish books, understand difficult material in their own language, turn reading into structured study assets, and retain what they learn long-term.

### Core Product Loop

1. **READ** — Upload PDFs (up to 20 MB / 500 pages) into a personal cloud library and read them inside a distraction-free 70:30 split-screen PDF reader.
2. **UNDERSTAND** — Ask book-grounded questions with streaming answers, clickable `[Page N]` citations, image analysis, and instant translation into 10+ Indian languages.
3. **LISTEN & SPEAK** — Talk naturally to a hands-free voice tutor (Speech-to-Text → AI Reasoning → Text-to-Speech) and listen to explanations read aloud.
4. **LEARN & RETAIN** — Generate book-grounded Study Studio materials (`revision_sheet`, `key_concepts`, `question_bank`, `study_guide`), flashcards, quizzes, structured rich-text notes (with Dictate), and Learning Analytics powered by Sarvam Prism.
5. **OWN & SYNC** — Every account is strictly isolated with automatic, invisible background cloud sync across devices (zero manual "Sync to Cloud" buttons).

---

## 2. Target Audience

* **Students & Exam Aspirants:** Need fast chapter summaries, page-cited Q&A, question banks, and revision sheets from large textbooks.
* **General Book Readers:** Want a clean reading workspace that helps them finish more books and remember key takeaways.
* **Multilingual Indian Learners:** Prefer reading in English or regional languages and receiving simple explanations in Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Odia, or Punjabi (including code-mixed input).
* **Researchers & Professionals:** Need grounded document answers with exact page references and zero hallucination.

---

## 3. Brand Identity & Design System

The app must look and feel like a **flagship modern SaaS product** (clean, minimal, crisp typography, generous whitespace, smooth micro-interactions).

### Color Palette (Latest Approved Direction)

* **Light Mode:** Clean **Orange + White** (`#FFFFFF` / `#FAFAFA` surfaces, `#F97316` / `#EA580C` primary orange accents, `#111827` primary text, `#6B7280` muted text, subtle `#E5E7EB` borders).
* **Dark Mode:** Clean **Black + Orange** (`#09090B` / `#111113` surfaces, `#F97316` / `#FB923C` primary orange accents, `#FAFAFA` primary text, `#A1A1AA` muted text, subtle `rgba(255,255,255,0.08)` borders).
* **Semantic Status Colors:** Emerald (`#10B981`) for synced/mastered/success, Amber (`#F59E0B`) for offline/warning, Red (`#EF4444`) for errors/destructive actions.
* **Eliminate all legacy purple/violet (`#7c3aed`) accents** across buttons, hero gradients, banners, badges, and `manifest.webmanifest`.

### Logo & Assets

* **Symbol-only logo** (no wordmark, no cluttered container): Open book + AI brain motif.
* Ensure crisp visibility and contrast on both Light and Dark headers, plus clean `16×16`, `32×32`, `48×48`, `192×192`, `512×512`, and `apple-touch-icon` PWA assets.

### UX Quality Standards

* Every screen must include clean **loading skeletons**, **helpful empty states**, **actionable error states with retry**, and **zero dead/placeholder buttons**.
* Full responsive layout across **Desktop (`1440×900`)**, **Tablet (`768×1024`)**, and **Mobile (`390×844`)**.
* Keyboard accessibility (`Escape` closes modals, clear focus rings, `aria-label` on icon buttons).

---

## 4. Technical Architecture

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16+ (App Router), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 4 + Lucide icons |
| Markdown / Math | `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `rehype-highlight` |
| PDF Engine | `pdfjs-dist` (externalized for Node/Vercel), `pdf-lib` (pure-JS validation & chunk splitting) |
| Database & Auth | Supabase PostgreSQL (RLS enabled), Supabase Auth (`@supabase/ssr`), Supabase Private Storage |
| AI Ecosystem | Sarvam AI REST APIs (server-only `SARVAM_API_KEY`) |
| Hosting | Vercel (serverless API routes + edge/proxy cookie refresh) |
| PWA | `manifest.webmanifest` + static-only `sw.js` (never caches `/api/` responses) |

### Core Architectural Rules (Non-Negotiable)

1. **Zero mock auth:** Use Supabase Auth exclusively for signed-in users. Guests use a signed `HttpOnly` cookie (`rr_guest_session`) for server-side PDF ownership and scoped `"guest"` client storage.
2. **Automatic cloud sync (no manual button):** Never display a `"Sync to Cloud"` button. Authenticated users read/write directly through authenticated API routes backed by Supabase, with instant parallel hydration on login and non-blocking background migration for any pre-existing guest items.
3. **Strict multi-account isolation:**
   * Every server API route verifies ownership (`auth.uid()` via RLS or explicit row-ownership check returning `HTTP 403` on foreign IDs).
   * Never expose `SUPABASE_SERVICE_ROLE_KEY` or `SARVAM_API_KEY` to client code.
   * All client-side caches (preferences, draft state, IndexedDB/localStorage) are namespaced by `userId` (`<key>.<userId>`) or `"guest"`, and reset immediately on sign-out/account switch.
4. **Fast PDF Q&A:** Cache extracted PDF text (`30 min` TTL, invalidated on OCR retry), extract pages in bounded parallel batches, keep `sarvam-105b` token budgets tight (`2800` initial / `4000` single retry only if empty), and gracefully unwrap fenced/slightly malformed JSON so valid answers never fail with `502`.

---

## 5. Sarvam AI Product Integrations (Verified Blueprint)

| Product | Status Requirement | Endpoint & Model | App Use Case |
| --- | --- | --- | --- |
| **Sarvam 105B** | Core (Required) | `POST https://api.sarvam.ai/v2/chat/completions` (`sarvam-105b`) | Streaming chat, book Q&A with `[Page N]` citations, Study Studio, flashcards/quizzes, Dictate note organization. |
| **Token Factory (Vision)** | Integrated | `POST /v2/chat/completions` (`gemma4`) | Image upload analysis and visual Q&A (no silent text-only fallback). |
| **Prism** | Integrated | `POST https://api.sarvam.ai/v2/systemone` (`sarvam-prism`) | Learning Intelligence API (`noul`, `choice`, `score`) powering Learning Analytics & readiness insights. |
| **Saaras** | Integrated | `POST https://api.sarvam.ai/speech-to-text` (`saaras:v4`) | Voice input & transcription across 11 language codes (`en-IN` + 10 Indian languages) + `codemix` mode. |
| **Bulbul** | Integrated | `POST https://api.sarvam.ai/text-to-speech` (`bulbul:v4-flash`) | Read-aloud audio & voice tutor responses (2,500-char chunked synthesis, markdown stripped before TTS). |
| **Mayura / Translate** | Integrated | `POST https://api.sarvam.ai/translate` (`mayura:v1`) | Translation across `en-IN` + 10 Indian languages including Telugu (`te-IN`). |
| **Document AI** | Integrated | `https://api.sarvam.ai/doc-ai/v1/job/*` | Async chunked OCR (10-page slices with `Idempotency-Key`, leases, retry/resume) for scanned PDFs. |
| **Dictate Workflow** | Integrated (Composed) | Saaras v4 STT → `sarvam-105b` HTML-sanitized organizer | Voice-to-structured-note workflow inside My Notes. |
| **Voice Tutor (Agent Flow)** | Integrated (Composed) | Saaras v4 → Sarvam 105B → Bulbul v4 | Hands-free multi-turn voice tutoring with autoplay controls. |

*Note: Do not claim standalone Sarvam Content Studio, Cowork, or dedicated Voice Agents APIs are integrated unless officially wired to live endpoints.*

---

## 6. Functional Requirements by Module

### 6.1 Landing Page (`/`)

* Crisp hero showcasing *"Read · Learn · Remember"*, Orange + White (light) / Black + Orange (dark) branding, and clean workspace preview.
* Clear CTAs: **Get Started (Guest Mode)** and **Sign in / Register**.
* Honest messaging highlighting grounded `[Page N]` citations, 10+ Indian languages, voice tutoring, and cross-device cloud sync.

### 6.2 Authentication & Onboarding (`/login`, `/register`, `/forgot-password`, `/onboarding`)

* Real Supabase Email/Password auth (optional Google OAuth only if enabled in Supabase—never leave dead `"OAuth pending"` buttons visible).
* Guest mode allows immediate exploration without forced login.
* **Guest prompt banner (`ProgressiveAuthBanner`)** appears **ONLY** for genuinely unauthenticated guest users after 3+ messages—**never** for signed-in users, including inside the PDF Book Reader, and never flashes while auth state is resolving.
* Onboarding saves user preferences (display name, preferred language, difficulty, explanation style, daily page/minute goals) directly to Supabase `user_learning_profiles`.

### 6.3 Dashboard & AI Chat (`/dashboard`, `/chat/[conversationId]`)

* Streaming AI chat (`sarvam-105b`) with Markdown, syntax-highlighted code blocks, and KaTeX math rendering.
* Unified `+` attachment composer supporting PDFs and images (drag-and-drop, paste, or pick from Library).
* Language & explanation-style switcher per chat or globally.
* Subtle automatic `<SyncStatusBadge />` showing `Saving…`, `Synced`, `Offline`, or `Retry` (no manual `"Sync to Cloud"` button).
* Fast parallel login hydration (`< 1 s` target for UI ready) with non-blocking background migration for local guest items.

### 6.4 Digital Library (`/library`, `/books/[bookId]`, `/images/[imageId]`)

* Upload PDFs up to **20 MB / 500 pages** to private Supabase Storage (`pdf-documents`).
* Display real upload progress, validation errors, OCR status/retry for scanned PDFs, folders/tags/search, and cross-device blob download on demand (`ensureBookBlob`).
* Per-book workspace uniting: Reader launch, Book Chat, Study Studio, Flashcards, Quizzes, Notes, and linked images.

### 6.5 70:30 Split-Screen Book Reader (`/books/[bookId]/read`)

* **Desktop:** 70% PDF canvas viewer (zoom, page jump, thumbnails/navigation, reading progress tracking) + 30% contextual AI chat pane.
* **Mobile/Tablet:** Clean tabbed toggle between **Read** and **AI Chat** so neither pane feels cramped.
* Answers are strictly grounded in the book with clickable `[Page N]` citations that jump the PDF viewer to page `N`.
* If information is not in the book, reply clearly: *"This information is not available in the uploaded document."* (with zero fabricated citations).
* Automatically resolves authenticated Supabase user scope on direct page load/refresh.

### 6.6 Study Studio

* Book-grounded generation via `/api/learning/generate` (`documentId` supports up to 20 MB / 500 pages; direct multipart upload capped at 10 MB):
  1. `revision_sheet`
  2. `key_concepts`
  3. `question_bank`
  4. `study_guide`
* Supports page-range selection, language selection, rename, edit, regenerate, delete, Save to My Notes, Export Markdown, and Print PDF.
* Must persist to Supabase per user account (not local-only).

### 6.7 Flashcards & Quizzes

* Generate document-grounded flashcards and quizzes linked to `book_id`.
* Mastery tracking (`new`, `learning`, `mastered`), review counts, quiz scoring, and attempt history persisted in Supabase.
* **Remove any demo/mock fallback data** on standalone sidebar Flashcards and Quizzes pages—show a crisp empty state with a "Generate from a Book" CTA when none exist yet.

### 6.8 My Notes

* Unified block editor supporting rich text, checklists, embedded drawings, global undo/redo, tags, and book links.
* Integrated **Dictate** workflow: record audio (Saaras v4 STT) → editable transcript → AI organize (`/api/notes/organize`, strictly HTML-sanitized) → insert into note.
* Persists to Supabase `learning_notes` per user.

### 6.9 Learning Analytics

* Real metrics computed from Supabase reading activity, progress, notes, flashcards, and quiz attempts.
* **Sarvam Prism** (`/api/learning/intelligence`) generates readiness scores, focus recommendations, and study insights.

### 6.10 Settings & Data Control

* Light / Dark / System theme toggle (Orange + White / Black + Orange).
* Default language, explanation style, voice preferences, and daily reading goals.
* Export user data and safely clear local cache (including user-scoped keys `recallread.*` and `rr_*`).

---

## 7. Database Schema & Security Model (Supabase)

Existing migrations `0001`–`0006` define **24 tables** with Row Level Security (RLS) enabled:

* **Profile & Auth (`0001`):** `user_learning_profiles` + `on_auth_user_created_rr_profile` trigger.
* **Conversations (`0002`):** `conversations`, `messages` (strict context isolation check: `general` | `book` | `image`).
* **Library (`0003`):** `folders`, `collections`, `tags`, `books`, `book_pages`, `images`, `book_images`, `resource_collections`, `resource_tags`, `reading_progress` (`PK (user_id, book_id)`).
* **Learning (`0004`):** `reading_activity`, `highlights`, `bookmarks`, `learning_notes`, `summaries`, `flashcards`, `quizzes` (`questions_json`), `quiz_attempts` (`answers_json`), `study_reminders`.
* **Storage (`0005`):** Private buckets `books`, `covers`, `images` scoped to `{auth.uid()}/...`.
* **PDF & OCR (`0006`):** Private bucket `pdf-documents` (20 MB, PDF only), `pdf_documents`, `pdf_ocr_chunks` (RLS enabled, `service_role` only, atomic `claim_pdf_ocr_chunk` RPC with leases and `Idempotency-Key`).

### Required Ownership Safeguards

* Any server route using `service_role` **must** verify row ownership before `upsert`/`update`/`delete` and return `HTTP 403` on foreign IDs.
* Bridge `pdf_documents` IDs cleanly to `public.books` so learning tables never throw FK `500` errors.
* On `reading_progress`, always conflict-resolve on `(user_id, book_id)`.

---

## 8. Non-Functional Requirements & Performance Targets

* **Login → usable dashboard (cloud hydrated):** `< 1.0 s` perceived UI ready (parallel hydration, non-blocking background migration).
* **PDF Reader Q&A (cached doc):** Target `< 5 s` typical response; zero false `502` on readable text answers.
* **Security:** Zero client-exposed secrets; rate limiting on all Sarvam-backed routes; strict HTML sanitization on AI-generated note markup; `sw.js` never caches `/api/` responses.
* **Build Quality:** `npx tsc --noEmit`, `npm run lint`, and `npm run build` must pass with **0 errors**.

---

## 9. End-to-End QA Acceptance Checklist

A release is **NOT** considered done until every item passes on the live deployed app:

 1. Landing page renders crisp logo, consistent Orange + White / Black + Orange theme, and zero console/hydration errors on desktop & mobile.
 2. Guest user can chat immediately and sees `ProgressiveAuthBanner` only after 3+ messages.
 3. Registered user logs in → **zero** manual `"Sync to Cloud"` button; data hydrates automatically in parallel.
 4. Upload a 39+ page PDF → appears in Library → opens cleanly in 70:30 Book Reader.
 5. Logged-in user chats inside PDF Reader → fast response, clickable `[Page N]` citations, follow-up keeps context, **zero** guest banner shown.
 6. Unrelated question returns *"This information is not available in the uploaded document."* with zero citations.
 7. Study Studio generates & saves all 4 modes to cloud; survives refresh.
 8. Notes editor works (text, checklist, drawing, undo/redo, Dictate) and persists to cloud.
 9. Flashcards & Quizzes generate real book-grounded items with zero mock/demo placeholders.
10. Translation (incl. Telugu) and Voice Tutor (Saaras → 105B → Bulbul) work end-to-end.
11. Sign out of Account A → sign in to Account B on the same browser → **zero** leaked data from A.
12. Cross-tenant API probe (B sends A's IDs to `/api/cloud/*` or `/api/sync/state`) returns `HTTP 403`.
13. Sign in to Account A on Incognito / second device → all cloud chats, books, notes, flashcards, quizzes, and progress load automatically.
14. Responsive check passes at `1440×900`, `768×1024`, and `390×844` with zero horizontal overflow or cut-off controls.
15. PWA `manifest.webmanifest` and `sw.js` load cleanly with matching theme colors and safe non-API caching.

---

## 10. Instructions for Google AI Studio

When using this PRD to audit, redesign, or rebuild RecallRead AI:

1. Start by delivering a **clean design system (Orange + White light / Black + Orange dark)** and full **production-grade UX polish** across every screen above.
2. Implement **real working flows only**—no mock auth, no fake `"Sync to Cloud"` buttons, no stubbed API endpoints, and no demo placeholder flashcards/quizzes.
3. Keep all **Sarvam AI integrations** cleanly separated behind server-side routes using `process.env.SARVAM_API_KEY`.
4. Enforce **strict Supabase multi-account isolation** across every table, storage bucket, API route, and client cache key.
5. Verify every module against **Section 9 (End-to-End QA Checklist)** before declaring completion.
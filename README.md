<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/brand/recallread-full-light.png" />
    <source media="(prefers-color-scheme: light)" srcset="./public/brand/recallread-full-dark.png" />
    <img src="./public/brand/recallread-full-dark.png" alt="RecallRead AI Logo" width="280" />
  </picture>
</p>

<h1 align="center">RecallRead AI</h1>

<p align="center">
  <strong>Read Smarter. Understand Deeper. Learn Better.</strong>
</p>

<p align="center">
  An AI-powered reading, document understanding, multilingual tutoring, and personal note-taking workspace built for the <strong>Sarvam AI Hackathon</strong>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Sarvam_AI-105B_%7C_Saaras_%7C_Bulbul_%7C_Mayura-6366F1?style=flat-square" alt="Sarvam AI" />
  <img src="https://img.shields.io/badge/Supabase-Auth_%26_Storage-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Vercel-Deployed-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
</p>

<p align="center">
  <a href="https://recalread-ai.vercel.app/">Live Demo</a> ·
  <a href="https://github.com/bhaskar-kuntumalla/Recalread-Ai">GitHub Repository</a> ·
  <a href="./docs/INSTALLATION.md">Installation Guide</a> ·
  <a href="./docs/USER_GUIDE.md">User Guide</a> ·
  <a href="./docs/TESTING.md">Testing Report</a>
</p>

---

## Project Preview

| Dashboard & Chat | Library |
| :---: | :---: |
| ![Dashboard](./docs/screenshots/01-dashboard/dashboard-overview.png) | ![Library](./docs/screenshots/05-library/library-resources.png) |

| Streaming Chat | My Notes (Unified Block Editor) |
| :---: | :---: |
| ![Chat Streaming](./docs/screenshots/02-chat/chat-streaming-response.png) | ![My Notes](./docs/screenshots/08-notes/notes-rich-text-editor.png) |

---

## About RecallRead AI

**RecallRead AI** combines an intelligent PDF reader, a multimodal AI study assistant powered by **Sarvam AI**, a personal resource library, and a unified block-based digital notebook into one cohesive workspace.

### Problem Statement
Students and researchers constantly juggle separate tools: a PDF viewer, a generic AI chat that loses document context, a separate translator, and a disconnected notes app. Uploading large PDFs to serverless AI routes often hits request-size limits, and monolingual tools fail learners who naturally think in **Tanglish, Hinglish, Telugu, Hindi**, or mixed Indian languages.

### Our Solution
RecallRead AI unifies the entire study loop:
- **Direct-to-Private-Storage PDFs** (up to 20 MB / 500 pages in storage, 10 MB / 200 pages in chat) with chunked **Sarvam Document AI** OCR for scanned PDFs.
- **Unified `+` Multimodal Chat**: Attach up to 3 PDFs, 6 images, and existing **My Library** books in a single message.
- **70:30 Split-Screen PDF Reader** with page-cited `[Page N]` AI answers, bookmarks, and highlights.
- **Smart Language Intelligence**: Auto-detects English, Telugu, Tanglish, Hindi, Hinglish, Telugu + English, Hindi + English, and more.
- **Unified Block-Based My Notes**: Write rich text, check off tasks with automatic strikethrough, and sketch diagrams in the same note with global Undo/Redo.

---

## Key Features & Status

| Feature | Description | Status |
| --- | --- | --- |
| **Streaming AI Chat** | Real-time SSE responses via `sarvam-105b` with bounded retry & conversation history | **Implemented** |
| **Unified `+` Attachments** | Multi-PDF (≤3), multi-image (≤6), and My Library multi-book picker | **Implemented** |
| **Intelligent PDF Reader** | 70:30 split-screen PDF canvas, zoom, fit-width, bookmarks, highlights, grounded chat | **Implemented** |
| **Sarvam Voice & Audio** | `saaras:v4` Speech-to-Text input + `bulbul:v4-flash` Text-to-Speech (`Listen`) | **Implemented** |
| **Sarvam Translation** | `mayura:v1` multilingual translation preserving `[Page N]` citations | **Implemented** |
| **My Notes** | Unified Text + Checklist + Drawing blocks, floating toolbar, global Undo/Redo, per-account isolation | **Implemented** |
| **Per-Book Learning** | Live Sarvam 105B Summaries, Flashcards, and Quizzes in `/books/[bookId]` | **Implemented** |
| **Standalone Flashcards & Quizzes** | Sidebar practice pages (`flashcards-page.tsx`, `quizzes-page.tsx`) | **Demo / Mock** |

---

## Sarvam AI Integrations

| Sarvam Product | Model / Endpoint | Application Feature |
| --- | --- | --- |
| **Sarvam 105B** | `sarvam-105b` (`POST /v2/chat/completions`) | Streaming Chat (`/api/chat/stream`), Document Q&A (`/api/document-chat`), Learning Generation (`/api/learning/generate`) |
| **Sarvam Vision** | `gemma4` (fallback `glm5.3-flash`) | Image analysis (`/api/image-chat`) & mixed PDF+image reasoning |
| **Bulbul TTS** | `bulbul:v4-flash` (`POST /text-to-speech`) | `Listen` audio playback on AI responses (`/api/speech`) |
| **Saaras STT** | `saaras:v4` (`POST /speech-to-text`) | Microphone voice questions in chat composer (`/api/speech-to-text`) |
| **Mayura** | `mayura:v1` (`POST /translate`) | Citation-preserving translation (`/api/translate`) |
| **Sarvam Document AI** | `POST /doc-ai/v1/job/parse` | Chunked 10-page OCR with leases & resume for scanned PDFs (`/api/documents/[id]/ocr`) |

---

## System Architecture

```mermaid
flowchart LR
  U[Browser / User] -->|Text / Voice / Attachments| NEXT[Next.js 16 App & API Routes]
  U -->|Direct PDF PUT via Signed URL| SUPA_ST[(Supabase Private Storage)]
  NEXT -->|Ownership & OCR Chunks| SUPA_DB[(Supabase PostgreSQL + RLS)]
  NEXT -->|Chat / Doc QA / Learning| S105B[Sarvam 105B]
  NEXT -->|Image Analysis| SVLM[Sarvam Vision Gemma 4]
  NEXT -->|OCR Jobs| SDOC[Sarvam Document AI]
  NEXT -->|STT / TTS / Translate| SSPEECH[Sarvam Saaras / Bulbul / Mayura]
```

---

## Technology Stack

- **Frontend**: Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS 4, `lucide-react`, `pdfjs-dist`, `react-markdown` + `rehype-katex`
- **Backend**: Next.js Route Handlers with rate limiting (`src/lib/rate-limit.ts`), bounded Sarvam retries (`src/lib/sarvam-fetch.ts`), and in-memory LRU document cache (`src/lib/document-cache.ts`)
- **AI**: Sarvam AI (`sarvam-105b`, `bulbul:v4-flash`, `saaras:v4`, `mayura:v1`, `gemma4`, Document AI)
- **Database & Storage**: Supabase PostgreSQL (RLS), Supabase Auth, Supabase Private Storage (`pdf-documents`)
- **Deployment**: Vercel

---

## Documentation

- **[Installation Guide](./docs/INSTALLATION.md)** — Prerequisites, `.env.local` setup, Supabase migrations (`0001`–`0006`), and local dev commands.
- **[Deployment Guide](./docs/DEPLOYMENT.md)** — Vercel deployment, production env vars, and Supabase redirect URLs.
- **[User Guide](./docs/USER_GUIDE.md)** — Step-by-step walkthrough for every feature.
- **[Testing Report](./docs/TESTING.md)** — Real browser QA results, `tsc`, `lint`, and screenshot evidence.

---

## Quick Start

```bash
git clone https://github.com/bhaskar-kuntumalla/Recalread-Ai.git
cd Recalread-Ai
npm install
# Configure .env.local using .env.example
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Supported File Types & Limits

- **PDFs (Chat)**: Up to **3 PDFs** per message, **10 MB** max per file, **200 pages** max per file.
- **Images (Chat)**: Up to **6 images** per message (`JPG`, `JPEG`, `PNG`, `WebP`), **7 MB** max per image.
- **Combined Attachments**: Up to **9 attachments** per message.

---

## Project Information

- **Repository**: [github.com/bhaskar-kuntumalla/Recalread-Ai](https://github.com/bhaskar-kuntumalla/Recalread-Ai)
- **Live Demo**: [recalread-ai.vercel.app](https://recalread-ai.vercel.app/)
- **Built for**: Sarvam AI Hackathon

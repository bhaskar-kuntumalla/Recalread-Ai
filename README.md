# 📚 RecallRead AI

<p align="center">
  <img src="docs/screenshots/landing-page.png" alt="RecallRead AI landing page" width="900">
</p>

### Read More. Understand Better. Remember Longer.

RecallRead AI is a learning companion for students and self-learners. Ask questions about your books and PDFs, get page-cited answers, generate study material from a document, and read answers in Indian languages, all powered by Sarvam AI models.

**[🚀 Live Demo – Try RecallRead AI](https://recalread-ai.vercel.app/)** · **[GitHub Repository](https://github.com/bhaskar-kuntumalla/Recalread-Ai)**

Built for the **Sarvam Year-End Hackathon 2026**, under **Resolution 01 – Read More Books**.

---

## Problem Statement

- **Hard concepts need personal explanations.** Dense book and PDF material often needs a simpler breakdown, at the learner's level.
- **Learning is forgotten quickly.** Without active recall and structured revision, key ideas fade.
- **Notes take time.** Manual note-taking and organising can crowd out actual learning.
- **Large material is hard to revise.** Reviewing a long book without structured resources is slow.
- **Language is a barrier.** Explanations in Indian languages and in Tanglish/Hinglish are not always available.

## Our Solution

RecallRead AI gives learners one place to:

- Ask questions and get explanations from `sarvam-105b`, with language and explanation-style options.
- Attach a PDF and ask questions about it, with page references in the answer.
- Generate study material (learning artifacts) from a PDF.
- Ask about an image using Sarvam vision models.
- Translate text with Sarvam Mayura and listen to replies with Sarvam Bulbul text-to-speech.

The app runs as a guest in the browser out of the box, and it can also use Supabase Auth when configured.

## Key Features

- 🤖 **AI chat** with streaming replies from Sarvam 105B
- 📄 **PDF question answering** with page citations, and an in-app PDF reader with a chat pane
- 🧠 **Study material** generated from a PDF
- 🖼️ **Image questions** answered by Sarvam vision models
- 🌐 **Translation** (Sarvam Mayura) and **text-to-speech** (Sarvam Bulbul), with language preferences
- 👤 **Guest mode** that saves conversations and library items in your browser
- 📱 **Installable PWA** shell

Features that are still prototypes or planned are listed in [Current Implementation Status](#current-implementation-status).

## Project Overview

Most study tools either answer generically or lock your material inside a PDF. RecallRead AI keeps the learner's material in view: questions are answered with Sarvam's `sarvam-105b` model, PDFs are read through text extraction, and results can be shown in the user's language.

## Sarvam AI Integration

RecallRead AI calls Sarvam AI from server-side route handlers only. The table below lists each capability and where it lives in the code.

| Capability | Endpoint used by the server | Model | Route in this repo | Used by the UI |
|---|---|---|---|---|
| Chat (streaming) | `https://api.sarvam.ai/v2/chat/completions` | `sarvam-105b` | `src/app/api/chat/stream/route.ts` | Yes (`src/lib/sse-client.ts`) |
| Chat (non-streaming) | `https://api.sarvam.ai/v2/chat/completions` | `sarvam-105b` | `src/app/api/chat/route.ts` | Not called by the current UI |
| PDF question answering | `https://api.sarvam.ai/v2/chat/completions` | `sarvam-105b` | `src/app/api/document-chat/route.ts` | Yes (`ChatWorkspace`) |
| Study material from PDF | `https://api.sarvam.ai/v2/chat/completions` | `sarvam-105b` | `src/app/api/learning/generate/route.ts` | Yes (`BookWorkspaceView`) |
| Image questions | `https://api.sarvam.ai/v2/chat/completions` | `gemma4`, fallback `glm5.3-flash` | `src/app/api/image-chat/route.ts` | Yes (`ImageViewerView`) |
| Translation | `https://api.sarvam.ai/translate` | `mayura:v1` | `src/app/api/translate/route.ts` | Yes (`translation-client.ts`) |
| Text-to-speech | `https://api.sarvam.ai/text-to-speech` | `bulbul:v4-flash` | `src/app/api/speech/route.ts` | Yes (`ListenControls`) |

- **Streaming chat settings** (`src/app/api/chat/stream/route.ts`): `temperature` 0.6, `max_tokens` 2200, 90-second upstream timeout.
- **Grounding:** The chat system prompt tells the model not to claim an answer comes from an uploaded document unless that document's content was provided.
- **Shared helper:** Calls go through `src/lib/sarvam-fetch.ts`.
- **Key handling:** The `SARVAM_API_KEY` variable is read only in server route files, and the browser never talks to Sarvam directly.

## Technology Stack

| Technology | Version (from `package.json`) | Purpose |
|---|---|---|
| Next.js | 16.5.3 | App Router, route handlers, Turbopack build |
| React | 19.3.1 | User interface |
| TypeScript | ^5 | Type safety |
| Tailwind CSS | 4.3.3 | Styling |
| Lucide React | ^1.96.0 | Icons |
| `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `rehype-highlight` | see `package.json` | Markdown, math and code rendering in chat |
| `pdfjs-dist` | ^4.10.38 | PDF text extraction (server) and canvas rendering (client) |
| Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | ^2.121.0 / ^0.12.7 | Optional Auth, session refresh in `src/proxy.ts` |
| Sarvam AI | — | Chat, vision, translation and text-to-speech models |
| Vercel | — | Hosting |

## System Architecture

```mermaid
flowchart LR
    U[User browser] --> FE[Next.js frontend<br/>React, App Router]
    FE -->|streaming chat| R1[/api/chat/stream/]
    FE -->|PDF questions| R2[/api/document-chat/]
    FE -->|study material| R3[/api/learning/generate/]
    FE -->|image questions| R4[/api/image-chat/]
    FE -->|translation| R5[/api/translate/]
    FE -->|text-to-speech| R6[/api/speech/]
    R1 & R2 & R3 & R4 & R5 & R6 -->|SARVAM_API_KEY, server side| S[Sarvam AI APIs]
    S --> R1 & R2 & R3 & R4 & R5 & R6
    R1 & R2 & R3 & R4 & R5 & R6 --> FE
    FE <--> L[(Browser storage<br/>localStorage, IndexedDB)]
    FE -.optional.-> SB[(Supabase Auth)]
```

Every model call goes through a Next.js route handler on the server, which reads `SARVAM_API_KEY` from the environment. The key is never included in client code. Conversations and library items are stored in the browser, and Supabase Auth is used only when its environment variables are set.

## Project Structure

```text
Recalread-Ai/
├── docs/screenshots/          # Screenshots used in this README
├── public/                    # Brand assets (logo, icons), PWA manifest, service worker, PDF worker
├── supabase/migrations/       # SQL migrations 0001–0005 (not yet used by the app's data layer)
├── src/
│   ├── app/
│   │   ├── api/               # Route handlers: chat, chat/stream, document-chat, image-chat,
│   │   │                      #   learning/generate, speech, translate
│   │   ├── auth/callback/     # Supabase auth callback
│   │   ├── login/, register/, forgot-password/, auth/reset-password/
│   │   ├── dashboard/, library/, books/, chat/, history/, images/, onboarding/, about/
│   │   ├── layout.tsx, page.tsx, globals.css
│   ├── components/
│   │   ├── brand/Logo.tsx     # Shared logo component
│   │   ├── chat/, reader/, library/, explanation/, language/, translation/, audio/, upload/
│   │   └── *-page.tsx         # Study planner, quizzes, flashcards, notes, analytics, etc.
│   ├── context/WorkspaceContext.tsx
│   ├── lib/
│   │   ├── repositories/      # Data layer: local (browser) adapters; index.ts is the swap point
│   │   ├── supabase/          # Supabase client, server, config and migration helpers
│   │   ├── sarvam-fetch.ts, sarvam-options.ts, sse-client.ts, translation-client.ts
│   │   ├── language-*.ts, guest-auth.ts, mock-data.ts, explanation-service.ts
│   └── proxy.ts               # Refreshes Supabase session cookies when configured
├── AGENTS.md, COMMIT_PLAN.md, next.config.ts, package.json
```

## Getting Started

### Prerequisites

- Node.js 20.9 or newer (required by Next.js 16)
- npm
- A Sarvam AI API key
- Optional: a Supabase project, if you want sign-up and login

### Installation

```bash
# Clone the repository
git clone https://github.com/bhaskar-kuntumalla/Recalread-Ai.git

# Go into the project folder
cd Recalread-Ai

# Install dependencies
npm install
```

### Run Locally

1. Create `.env.local` in the project root, using the variables described in [Environment Variables](#environment-variables).
2. Start the development server:

   ```bash
   npm run dev
   # Open http://localhost:3000
   ```

Other scripts from `package.json`:

```bash
npm run build   # Production build
npm run start   # Serve the production build
npm run lint    # ESLint
```

## Environment Variables

Create `.env.local` in the project root. There is no `.env.example` in the repository.

```bash
# Required for every AI feature (server-only, never exposed to the browser)
SARVAM_API_KEY=your_sarvam_api_key_here

# Optional: enables Supabase Auth on the login, register and password pages
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_or_publishable_key
```

Without the two Supabase variables, the app runs in guest mode and every feature stays local to the browser. Restart the dev server after changing `.env.local`.

## Current Implementation Status

Status key: ✅ Implemented · 🟡 Partially implemented / in progress · 📋 Planned

### 🤖 AI Learning Assistant

| Feature | Status | Notes |
|---|---|---|
| Streaming chat with Sarvam 105B | ✅ | UI calls `POST /api/chat/stream`, which streams from `sarvam-105b`. |
| Response language and explanation style | ✅ | Per-chat language and style selectors. |
| Error handling | ✅ | Upstream errors are mapped to user-facing messages. |
| Duplicate-submission guard | ✅ | The composer is disabled while a request is pending. |

### 📄 PDF Reading and Document Chat

| Feature | Status | Notes |
|---|---|---|
| PDF question answering with page citations | ✅ | `POST /api/document-chat` extracts text with `pdfjs-dist` and answers from `sarvam-105b`. Limits: 10 MB and 25 pages. |
| In-app PDF reader with chat pane | ✅ | Canvas-based viewer (`PdfCanvasViewer`) beside a reader chat pane. |
| OCR for scanned or image-only PDFs | 📋 | No OCR code exists in the repository. Only PDFs with a text layer can be extracted. |

### 🧠 Study Material

| Feature | Status | Notes |
|---|---|---|
| Learning artifacts from a PDF | ✅ | `POST /api/learning/generate` uses `sarvam-105b`. Limits: 10 MB, 25 pages, 30,000 characters of context. |
| Flashcards, notes, quizzes, study planner, smart revision, analytics | 🟡 | These pages are UI prototypes driven by mock data (`src/lib/mock-data.ts`, `src/lib/explanation-service.ts`). |

### 🖼️ Image Questions

| Feature | Status | Notes |
|---|---|---|
| Ask questions about an image | ✅ | `POST /api/image-chat` uses vision models: `gemma4` first, with `glm5.3-flash` as fallback. |

### 🌐 Multilingual Support

| Feature | Status | Notes |
|---|---|---|
| Translation with Sarvam Mayura | ✅ | `POST /api/translate` calls Sarvam's `/translate` endpoint with `mayura:v1`. |
| Text-to-speech with Sarvam Bulbul | ✅ | `POST /api/speech` calls Sarvam's `/text-to-speech` endpoint with `bulbul:v4-flash`. |
| Language preferences | ✅ | Stored locally in the browser, with per-chat overrides. |
| Language detection | 🟡 | `src/lib/language-detection.ts` is a heuristic mock. It is not a real detector. |

### 👤 Accounts, Guest Mode and Storage

| Feature | Status | Notes |
|---|---|---|
| Guest mode | ✅ | Conversations and library items are saved locally in this browser (`localStorage` and IndexedDB). |
| Sign up, log in, forgot and reset password | 🟡 | Pages call Supabase Auth when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set. Without them, the app stays in guest mode. |
| Cross-device sync | 📋 | Conversations and library data still use local repositories. The Supabase repository layer is not wired in yet (see `src/lib/repositories/index.ts`). |
| Installable PWA | ✅ | Web manifest and a service worker that caches only the static shell. |

## Future Roadmap

### 🟡 In Progress

- Supabase Auth pages (sign up, log in, password reset) wired to the project when configured
- Replacing mock-data pages (flashcards, notes, quizzes, study planner, smart revision, analytics) with real data
- Language detection to replace the current heuristic

### 📋 Planned

- Cross-device sync by wiring the Supabase repository layer (`src/lib/supabase/repositories.ts`) into `src/lib/repositories/index.ts`
- Moving user data from local storage to Supabase tables (`supabase/migrations/`)
- OCR for scanned or image-only PDFs
- Automated tests (none exist yet)

## Developer

**Bhaskar Kuntumalla**
- GitHub: [@bhaskar-kuntumalla](https://github.com/bhaskar-kuntumalla)
- Project: [Recalread-Ai](https://github.com/bhaskar-kuntumalla/Recalread-Ai)

## Acknowledgements

- **Sarvam AI** for the Sarvam 105B, Mayura and Bulbul models, and the Sarvam Year-End Hackathon 2026
- **Next.js**, **React** and **Tailwind CSS** for the application framework and styling
- **Supabase** for authentication
- **pdf.js** (`pdfjs-dist`) for PDF parsing and rendering
- **Vercel** for hosting

# 📚 RecallRead AI

### Read More. Understand Better. Remember Longer.

## Project Overview

RecallRead AI is a Next.js-based web application designed to help students, teachers, researchers, and lifelong learners understand and remember information from books and learning materials. It provides an AI-powered chat interface where users can ask questions about their study materials and receive explanations supported by the Sarvam 105B model.

The application features a chat-based interface with sidebar navigation, language preferences, and a composer for sending messages to the AI. It is built for the Sarvam Year-End Hackathon 2026 under Resolution 01 – Read More Books.

## Problem Statement

- **Difficult concepts are hard to understand:** Complex topics in books and PDFs often require personalized explanations that adapt to the learner's level.
- **Important information gets forgotten:** Without active revision and structured notes, key concepts are quickly forgotten.
- **Organizing study notes takes significant time:** Manual note-taking and organization distract from actual learning.
- **Revising large amounts of content is challenging:** Efficient review of previously studied material is difficult without structured resources.
- **Language barriers can make learning harder:** Access to explanations in Indian languages and Tanglish/Hinglish variants limits accessibility.

## Solution

RecallRead AI provides an interactive AI learning companion that:

- Answers user questions about learning materials using the Sarvam 105B model
- Supports multiple languages including English, Telugu, Hindi, and Tanglish
- Provides simplified explanations and conceptual breakdowns
- Includes language preference saving and override per-chat
- Features a persistent chat interface with message history
- Prevents duplicate submissions during request processing
- Handles API errors gracefully with user-friendly messages

## ✨ Currently Implemented Features

### 🤖 AI Learning Assistant

- **Real Sarvam AI integration:** POST requests to `/api/chat` with `{ message: userMessage }` JSON payload
- **Sarvam 105B model:** Powered by `sarvam-105b` model via server-side API integration
- **Loading indicator:** `isLoading` state prevents duplicate submissions while request is pending
- **Error handling:** Graceful error messages if Sarvam API fails (no mock fallback)
- **Language support:** English, Telugu, Tanglish, Hindi, and other model-supported languages
- **Meta display:** Response shows `Response: [language] · Explanation`
- **max_tokens: 1200:** Backend route configured for longer explanations

### 💬 Chat Interface

- **Message sending:** User messages sent as `{ message: userMessage }` to `/api/chat`
- **Assistant responses:** Returned `answer` field displayed in assistant message UI
- **Message history:** Chat messages persist and display with role-based styling
- **Language selector:** Per-chat response language override
- **Explanation style selector:** Simple/Detailed/Academic/Step-by-step/etc. styles
- **Sidebar navigation:** collapsible sidebar with page switching
- **New conversation:** Start fresh chat from the top bar

### 🌐 Multilingual Support

- **Response language override:** Set per-chat language (English, Telugu, Hindi, Tanglish)
- **Explanation styles:** Multiple styles available (Simple, Detailed, Academic, Step-by-step, etc.)
- **Language preferences:** Global settings with per-chat overrides

### 📁 Project Structure

- **Next.js 14** with App Router
- **React** with client components
- **TypeScript** for type safety
- **Tailwind CSS** for styling
- **Lucide React** for icons
- **Server-side API routes** for Sarvam AI integration

## 🌐 Live Demo

**Try RecallRead AI:** https://recalread-ai.vercel.app/


## Sarvam AI Integration

RecallRead AI integrates with the Sarvam AI platform for intelligent learning assistance.

| Feature | Details |
|---|---|
| **Model** | `sarvam-105b` |
| **API endpoint** | `/api/chat` (POST) |
| **Integration type** | Server-side only — `SARVAM_API_KEY` accessed on server |
| **Request format** | `{ "message": userMessage }` sent as JSON POST |
| **Response format** | `{ "answer": AI-generated text }` |
| **max_tokens** | 1200 (configured in `src/app/api/chat/route.ts`) |
| **Temperature** | 0.6 |
| **System prompt** | "You are RecallRead AI, a helpful learning assistant. Explain concepts clearly and support English, Telugu, Tanglish and other Indian language styles." |
| **Indian language support** | English, Telugu, Hindi, Tamil, and other Indian languages; Tanglish and Hinglish friendly |
| **Environment variable** | `SARVAM_API_KEY` — **never exposed to client** |

> **Important:** The `SARVAM_API_KEY` environment variable is accessed **only on the server side** in `src/app/api/chat/route.ts`. It is never included in client-side code.

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| **Next.js** | Application framework with App Router |
| **React** | User interface |
| **TypeScript** | Type safety |
| **Tailwind CSS** | Styling |
| **Lucide React** | Icons |
| **Sarvam AI 105B** | AI model for learning assistance |
| **Vercel** | Deployment platform |

## 🚀 Getting Started

### Prerequisites

- Node.js (>= 18.x)
- npm or yarn

### Installation

```bash
# Clone the repository
git clone https://github.com/bhaskar-kuntumalla/Recalread-Ai.git

# Navigate to project directory
cd Recalread-Ai

# Install dependencies
npm install
```

### Setup Environment

```bash
# Create .env.local file
cp .env.example .env.local  # if exists, otherwise create manually

# Add your Sarvam AI API key
SARVAM_API_KEY=your_sarvam_api_key_here
```

### Development

```bash
# Start the development server
npm run dev

# Open http://localhost:3000
```

## 📂 Project Structure

```text
Recalread-Ai/
├── public/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   └── chat/route.ts      # Sarvam AI POST endpoint
│   │   ├── dashboard/
│   │   │   └── page.tsx
│   │   ├── dashboard-app.tsx       # Main chat component
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── dashboard-app.tsx       # Chat UI with sendMessage, isLoading, error handling
│   │   ├── language/LanguageSelector.tsx
│   │   └── ...
│   ├── context/
│   │   └── WorkspaceContext.tsx
│   └── lib/
│       ├── languages.ts
│       └── language-preferences.ts
├── package.json
├── tsconfig.json
└── README.md
```

## 🗺️ Development Roadmap

### Completed

- [x] Initial application setup
- [x] Main application interface with chat
- [x] Sarvam AI API integration via `/api/chat`
- [x] `isLoading` state to prevent duplicate submissions
- [x] Error handling for API failures (no mock fallback)
- [x] Language preference system (global + per-chat override)
- [x] Chat message sending and receiving UI
- [x] Sidebar navigation with page switching
- [x] Language selector (English, Telugu, Hindi, Tanglish)
- [x] Explanation style selector
- [x] Backend route with `max_tokens: 1200`

### Planned / Under Development

- [ ] Real PDF upload and text extraction
- [ ] Document-grounded AI answers with page citations
- [ ] Supabase authentication and database integration
- [ ] Notes and flashcards full integration
- [ ] Quizzes and smart revision features
- [ ] Indian language learning improvements
- [ ] Speech-to-text and text-to-speech

## 👨‍💻 Developer

**Bhaskar Kuntumalla**

- GitHub: [@bhaskar-kuntumalla](https://github.com/bhaskar-kuntumalla)
- Project: RecallRead AI
- Hackathon: Sarvam Year-End Hackathon 2026
- Track: Resolution 01 – Read More Books

---

⭐ If you find this project interesting, consider starring the repository.
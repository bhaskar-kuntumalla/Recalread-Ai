<p align="center">
  <span style="display:inline-block; background-color:#FFFFFF; border-radius:24px; padding:18px 22px;">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./public/brand/recallread-full-light.png" />
      <source media="(prefers-color-scheme: light)" srcset="./public/brand/recallread-full-dark.png" />
      <img src="./public/brand/recallread-full-dark.png" alt="RecallRead AI logo" width="260" />
    </picture>
  </span>
</p>

<h1 align="center">RecallRead AI</h1>

<p align="center">
  <strong>Read Smarter. Understand Deeper. Remember More.</strong>
</p>

<p align="center">
  An AI-powered reading and learning workspace that helps people understand documents, ask questions, learn in their preferred language, and turn information into knowledge.
</p>

<p align="center">
  <a href="https://recalread-ai.vercel.app/"><strong>Live Demo</strong></a> ·
  <a href="https://github.com/bhaskar-kuntumalla/Recalread-Ai"><strong>GitHub Repository</strong></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Supabase-Database_%26_Storage-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Deployed_on-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel" />
</p>

---

## Overview

**RecallRead AI** is an AI-powered reading and learning assistant built to make working with documents more interactive and productive. It brings document reading, context-aware AI conversations, voice interaction, multilingual support, study-material generation, note-taking, and learning tools into one workspace.

The project was built for the **Sarvam Year-End Hackathon 2026 — Resolution 01: Read More Books**.

> **READ · LEARN · REMEMBER**

## Why RecallRead AI?

People often move between separate tools to read a document, understand unfamiliar concepts, translate content, ask questions, create notes, and revise what they have learned. That fragmented workflow can make it harder to maintain context and turn reading into lasting understanding.

RecallRead AI brings these activities together. Users can work with their reading materials, ask questions grounded in document content, explore voice and multilingual experiences, and create structured learning resources from the same workspace.

## Features

### Read and understand documents

- Upload and manage PDF resources in a personal library.
- Read documents in an integrated PDF reader.
- Ask questions about reading materials using document-aware AI chat.
- View page references in supported document answers to help trace information back to the source.
- Process scanned PDFs with Sarvam Document AI OCR.

### AI-powered learning

- Generate revision sheets, key concepts, question banks, and study guides.
- Create learning materials from selected document content and page ranges.
- Use document-based flashcards and quizzes to reinforce understanding.
- Explore AI-generated explanations and summaries while reading.

### Voice and multilingual experiences

- Ask questions using speech input.
- Listen to AI responses with text-to-speech.
- Translate supported content into other languages while retaining page references where available.
- Work with English and Indian-language use cases, including mixed-language communication.

### Notes and personal workspace

- Create and organize personal notes.
- Use rich-text, checklist, and drawing blocks in the notes editor.
- Use undo and redo while editing.
- Keep learning resources and notes organized within the workspace.

### Track learning

- Review learning activity through the analytics experience.
- Use generated study materials and practice activities to support revision.

## Sarvam AI Integrations

Sarvam AI technologies power key language, document, speech, and learning workflows in RecallRead AI.

| Technology | Role in RecallRead AI |
| --- | --- |
| **Sarvam 105B** | AI conversations, document question answering, and learning-content generation. |
| **Sarvam Vision / Token Factory model access** | Image understanding and multimodal reasoning workflows. |
| **Saaras** | Speech-to-text for voice-based questions. |
| **Bulbul** | Text-to-speech for listening to AI responses. |
| **Mayura / Sarvam Translate** | Multilingual translation experiences. |
| **Sarvam Document AI** | OCR and parsing for scanned documents. |
| **Prism** | Learning intelligence capabilities. |
| **Dictate** | Voice-assisted note workflows. |

*The table describes the Sarvam technologies used in the project. It does not imply that every product in the wider Sarvam ecosystem is integrated.*

## Screenshots

The following screenshots provide a look at the application interface. Paths are relative to the repository root.

| Dashboard and Chat | Personal Library |
| :---: | :---: |
| ![RecallRead AI dashboard](./docs/screenshots/01-dashboard/dashboard-overview.png) | ![RecallRead AI library](./docs/screenshots/05-library/library-resources.png) |

| Streaming AI Chat | My Notes |
| :---: | :---: |
| ![Streaming AI chat](./docs/screenshots/02-chat/chat-streaming-response.png) | ![My Notes editor](./docs/screenshots/08-notes/notes-rich-text-editor.png) |

## System Architecture

```mermaid
flowchart LR
    USER[User / Browser]
    APP[Next.js 16 Application<br/>UI and API Routes]
    AUTH[Supabase Auth]
    DB[(Supabase PostgreSQL<br/>Row Level Security)]
    STORAGE[(Supabase Private Storage)]
    LLM[Sarvam 105B]
    VISION[Sarvam Vision]
    DOC[ Sarvam Document AI ]
    SPEECH[Saaras / Bulbul]
    TRANS[Mayura / Translate]

    USER --> APP
    APP <--> AUTH
    APP <--> DB
    USER -->|Signed PDF upload| STORAGE
    APP -->|Document access and metadata| STORAGE
    APP --> LLM
    APP --> VISION
    APP --> DOC
    APP --> SPEECH
    APP --> TRANS
```

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js 16 App Router, React 19, TypeScript 5, Tailwind CSS 4 |
| **UI and document experience** | lucide-react, pdfjs-dist, react-markdown, rehype-katex |
| **Backend** | Next.js Route Handlers and server-side integration logic |
| **AI and language** | Sarvam 105B, Sarvam Vision, Saaras, Bulbul, Mayura, Document AI, Prism, Dictate |
| **Database** | Supabase PostgreSQL with Row Level Security (RLS) |
| **Authentication and storage** | Supabase Auth and Supabase Private Storage |
| **Deployment** | Vercel |

## Getting Started

### Prerequisites

- Node.js (use a version compatible with the project dependencies).
- npm.
- A Supabase project.
- API credentials for the Sarvam services used by the features you want to run.

### Installation

```bash
git clone https://github.com/bhaskar-kuntumalla/Recalread-Ai.git
cd Recalread-Ai
npm install
```

### Environment configuration

1. Create a `.env.local` file in the project root.
2. Use `.env.example` as the reference for required environment variable names.
3. Add your Supabase and Sarvam credentials to the local environment file.
4. Configure the required Supabase project settings and database migrations as described in the installation documentation.

**Do not commit `.env.local` or expose API keys in source control.**

### Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## File Support and Limits

The limits below reflect the application settings documented for the current implementation.

| Input | Limit |
| --- | --- |
| **PDF attachments in chat** | Up to 3 PDFs per message; 10 MB and 200 pages per file. |
| **Image attachments in chat** | Up to 6 images per message; 7 MB per image. Supported formats: JPG, JPEG, PNG, and WebP. |
| **Combined chat attachments** | Up to 9 attachments per message. |
| **PDFs in library storage** | Up to 20 MB and 500 pages per file. |

## Documentation

- [Installation Guide](./docs/INSTALLATION.md) — setup, environment configuration, database migrations, and local development.
- [Deployment Guide](./docs/DEPLOYMENT.md) — production deployment and environment configuration.
- [User Guide](./docs/USER_GUIDE.md) — application features and usage instructions.
- [Testing Report](./docs/TESTING.md) — testing information and available QA evidence.

## Project Links

- **Live application:** https://recalread-ai.vercel.app/
- **Source code:** https://github.com/bhaskar-kuntumalla/Recalread-Ai
- **Hackathon:** Sarvam Year-End Hackathon 2026 — Resolution 01: Read More Books

## Acknowledgements

Thank you to **Sarvam AI** and **Sarvam for Developers** for the opportunity to explore AI technologies and build with the Sarvam ecosystem.

---

<p align="center">
  <strong>READ · LEARN · REMEMBER</strong><br />
  Built with curiosity, experimentation, and a passion for making reading more meaningful.
</p>

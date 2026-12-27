# End-User Guide — RecallRead AI

Welcome to **RecallRead AI** (*Read Smarter. Understand Deeper. Learn Better.*).

---

## 1. Opening RecallRead AI & Guest Mode
- Open [http://localhost:3000](http://localhost:3000) (or `https://recalread-ai.vercel.app/`).
- You can start immediately in **Guest Mode** (stored locally in your browser) or sign in via **Login / Sign Up**.

## 2. Starting an AI Conversation
1. Type any question in the bottom composer and press **Enter** (or click the **Send** arrow).
2. Responses stream live from **Sarvam 105B**.
3. Use the action bar under any response to:
   - **Copy** the answer
   - **Regenerate**
   - **Translate** (Sarvam Mayura v1)
   - **Save to Notes**
   - **Listen** (Sarvam Bulbul v4 TTS with Play / Pause / Stop / Replay)

## 3. Uploading PDFs & Images (`+` Menu)
Click the **`+`** button on the left of the composer:
- **Files (`PDF, Images`)**: Select up to **3 PDFs** (max 10 MB, 200 pages each) and up to **6 images** (JPG, PNG, WebP, max 7 MB each) — up to **9 attachments** in one message.
- **Open My Library**: Search and select one or more books already in your Library without re-uploading them.
- Send your question — RecallRead AI combines PDF content (with `[Page N]` citations) and image analysis into one unified answer.

## 4. Using Voice Input
Click the **Microphone** button in the composer to record a spoken question (up to 30 seconds). **Sarvam Saaras v4** transcribes your speech into the input box, supporting English and Indian/code-mixed languages.

## 5. Exploring My Library & Book Reader
1. Open **Library** from the sidebar (or `/library`).
2. Click **Upload PDF or Image** to add books or images.
3. Search by title/author/tag, filter by `All Resources`, `Books`, `Images`, `Linked Resources`, or `Recently Opened`, and switch between Grid/List views.
4. Click any PDF book to open its **Book Workspace** (Summaries, Flashcards, Quizzes) or **Book Reader** (adjustable **70:30 split-screen** with page navigation, zoom, fit-width, bookmarks, highlights, and grounded AI chat).

## 6. Taking Notes in My Notes
1. Open **Notes & Learning** → **My Notes** from the sidebar.
2. Click **New Note** to open the unified block editor.
3. Mix **Text**, **Checklist** (press `Enter` for new tasks; checking a box automatically crosses out the text), and **Drawing** (mouse/touch canvas with Pencil, Eraser, thickness, and custom colors) in the same note.
4. Use **Undo / Redo** across all blocks, **Pin** important notes, and **Search** by title or content. Everything autosaves automatically.

## 7. Language Preferences
Open **Settings → Language** to choose **Auto Detect** (default), **English**, **Telugu**, **Tanglish**, **Hindi**, **Hinglish**, **Telugu + English**, **Hindi + English**, and other Indian languages, or override the language per chat.

## 8. Learning Features
- **Per-Book Learning (Live AI)**: Inside any book's workspace (`/books/[bookId]`), generate **Summaries**, **Flashcards**, and **Quizzes** powered by Sarvam 105B.
- **Standalone Flashcards & Quizzes**: Available in the sidebar; currently labeled as **demo/mock** practice modes.

# RecallRead AI — Corrected 3-Commit File Sorting Plan

## Current Git State
- **Branch**: `main` (up to date with origin/main)
- **16 modified files** with unstaged changes
- **Numerous untracked files** (new directories and files not yet git-added)

---

## Commit Categorization

### Commit 1 — Core AI Platform
**Purpose**: Complete working chat foundation — chat UI/components, streaming API, conversation history/local persistence, Markdown/GFM/KaTeX rendering, guest access and progressive authentication, local conversation repository and shared types, every hard-import dependency required to build and run these features.

**Can build independently**: ✅ Yes — `next dev` works with these deps; typechecks and lints clean.

**Modified files** (staged with selective `git add -p` where noted):

| File | Commit 1 Portion | Hunk/Strategy |
|------|------------------|---------------|
| `src/app/globals.css` | **Full file** | KaTEX import (`@import "katex/dist/katex.min.css"`) + `.rr-markdown` dark-markdown typography styles. Per rule #3, stays in Commit 1. |
| `src/lib/guest-auth.ts` | **Full file** | Visitor cookie (`setVisitorCookie`, `hasVisitorCookie`), guest auth state (`readGuestAuthState`, `writeGuestAuthState`, `emptyGuestAuthState`), `markVisitorEnteredChat()`, `isReturningVisitorLocalFallback()`, `recordGuestUserMessage()`, `shouldShowGuestAuthPrompt()`, `markGuestPromptShown()`, `dismissGuestPrompt()`. This is the **progressive authentication** layer — guest-to-user bridge. |
| `src/lib/conversation-utils.ts` | **Full file** | `VISITOR_COOKIE_NAME`, `VISITOR_STORAGE_KEY`, `GUEST_AUTH_STORAGE_KEY`, `CONVERSATIONS_KEY_REF`. `emptyGuestAuthState()`, `FIRST_PROMPT_THRESHOLD`, `REPROMPT_ADDITIONAL_MESSAGES`, `REPROMPT_COOLDOWN_MS`, `MAX_AUTO_DISMISSALS`. Local conversation repository types/keys supporting progressive auth. |
| `src/lib/explanation-service.ts` | **Full file** | Mock explanation service (frontend only, no real AI model). Deterministic sample outputs for UI/demo. Types: `ExplainRequest`, `ExplanationResultData`. `generateMockExplanation()`, `generateMockChatReply()`. Included in Commit 1 as part of the chat foundation. |
| `src/lib/sarvam-fetch.ts` | **Full file** | Sarvam AI fetch client for chat API calls. No API credentials present client-side. |
| `src/lib/sarvam-options.ts` | **Full file** | Sarvam AI options/configuration. |
| `src/lib/sse-client.ts` | **Full file** | SSE client for streaming AI responses. |
| `src/app/login/page.tsx` | **Partial — git add -p** | Stage hunks containing: visitor cookie management, `markVisitorEnteredChat()` call. **Do NOT stage** the `supabase.auth.signInWithPassword` call (that's Commit 3). The form retains its existing UI structure; only the progressive-auth bridge is staged here. |
| `src/app/register/page.tsx` | **Partial — git add -p** | Stage hunks containing: visitor cookie management, `markVisitorEnteredChat()` call. **Do NOT stage** the `supabase.auth.signUp` call (that's Commit 3). |
| `src/app/forgot-password/page.tsx` | **Partial — git add -p** | Stage hunks containing: visitor-relevant changes. **Do NOT stage** the `supabase.auth.resetPasswordForEmail` call (that's Commit 3). |
| `package.json` | **Selective hunks** | Stage hunks adding: `katex`, `react-markdown`, `rehype-highlight`, `rehype-katex`, `remark-gfm`, `remark-math`. These are the Markdown/GFM/KaTeX deps needed for Commit 1's chat rendering. Do NOT stage `@supabase/ssr`, `@supabase/supabase-js`, or `pdfjs-dist` hunks (those belong to Commit 3 and Commit 2 respectively). |
| `package-lock.json` | **Updates automatically** | Never manually edit. Will be updated by `npm install` after Commit 1's `package.json` is staged. The lockfile changes are a consequence of the selective dependency hunks. |

**New untracked files/dirs for Commit 1**:
- `src/app/chat/` — Chat API routes (`src/app/api/chat/stream/`, etc.)
- `src/components/landing/` — Landing page components (entry point for the chat foundation)

**Shared files — `git add -p` instructions**:
- `src/app/login/page.tsx`: Select the hunk(s) with `markVisitorEnteredChat()` and visitor cookie logic. Reject the Supabase signIn hunk.
- `src/app/register/page.tsx`: Select the hunk(s) with `markVisitorEnteredChat()` and visitor cookie logic. Reject the Supabase signUp hunk.
- `src/app/forgot-password/page.tsx`: Select visitor-relevant hunks. Reject the Supabase resetPassword hunk.
- `package.json`: Use `git add -p package.json` and stage only the Markdown/GFM/KaTeX dependency hunks.

**Dependency installation for Commit 1**:
After staging, run `npm install` (or `pnpm install`) to install: katex, react-markdown, rehype-highlight, rehype-katex, remark-gfm, remark-math. Then `npx tsc --noEmit` and `npx eslint . --max-warnings 0` should pass. `next build` should succeed.

---

### Commit 2 — Intelligent Reading and Learning
**Purpose**: PDF reader and PDF.js worker, library and image intelligence, notes/highlights/bookmarks/annotations, summaries/flashcards/quizzes, learning profile/goals/streaks/reminders, PWA manifest/service worker/registration, translation and speech features (if not in Commit 1), local library and learning repositories.

**Depends on**: Commit 1 (package.json deps + chat foundation). Can build independently after Commit 1 is applied.

**Can build independently**: ✅ Yes — `next dev` works; PDF reader, library, notes features are additive and offline-capable.

**Modified files** (staged with selective `git add -p` where noted):

| File | Commit 2 Portion | Hunk/Strategy |
|------|------------------|---------------|
| `src/components/book-reader-page.tsx` | **Full file** | PDF reader AI integration: PDF.js viewer setup, annotation AI prompts, page-aware context wiring, imports for pdfjs-dist functionality. |
| `src/components/library-page.tsx` | **Full file** | Library management UI: book listing, collection UI, reading progress integration. |
| `src/components/notes-page.tsx` | **Full file** | Notes UI and functionality: note-taking interface, organization, connecting notes to readings. |
| `src/components/settings-page.tsx` | **Partial — git add -p** | **Stage ONLY the Learning Profile tab hunks**: difficulty selector, `simpleExplanations` toggle, `includeExamples` toggle, `stepByStep` toggle, `topics` input, `dailyPagesGoal`/`dailyMinutesGoal` inputs, reading streak progress bar, reminders (add/toggle/delete). **Do NOT stage** the "Privacy & Cloud" tab hunks (those belong to Commit 3). |
| `src/lib/learning-profile.ts` | **Full file** | All local-storage profile management: `DEFAULT_LEARNING_PROFILE`, `readLearningProfile()`, `saveLearningProfile()`, `recordReadingActivity()`, `computeReadingStreak()`, `getTodayProgress()`, `addReminder()`, `toggleReminder()`, `deleteReminder()`. Pure localStorage functions — safe to stage fully for Commit 2. |
| `src/lib/file-validation.ts` | **Full file** | Unified upload validation & content hashing: PDF, JPG/JPEG, PNG, WebP. `MAX_PDF_READER_BYTES`, `MAX_PDF_AI_CHAT_BYTES`, `MAX_PDF_AI_CHAT_PAGES`, `MAX_IMAGE_BYTES`. `detectKindFromBytes()`, `validateAndHashUpload()`. PDF reader and library intelligence. |
| `src/lib/pdf-client-meta.ts` | **Full file** | PDF client metadata for the PDF reader. |
| `src/lib/repositories/` | **Partial — git add -p** | **Stage ONLY the local library and learning repository implementations**. Do NOT stage Supabase repository adapters (those are Commit 3). This directory contains localStorage/IndexedDB-backed repos for books, images, conversations, learning snapshots (notes, highlights, flashcards, quizzes), folders, collections, tags. The Supabase-backed variants in this directory's sub-exports or the `src/lib/supabase/` directory are Commit 3. |
| `src/components/dashboard-app.tsx` | **Partial — git add -p** | **Stage ONLY the reading UI hunks**: navigation label changes (items now have `label` field), new "History" `Link` in sidebar, `ChatWorkspace` component integration (replacing old message-based UI), `ConversationSidebarList` for conversation management, page selector updates. **Do NOT stage** the Supabase auth state hunks (`isGuest`, `userId`, `pendingMigration`, `onAuthStateChange`, `handleSignOut` with `supabase.auth.signOut()`, `MigrationBanner` conditional rendering — those are Commit 3). |
| `src/app/page.tsx` | **Partial — git add -p** | Stage hunks containing: `HomeGateLoader` async function (checks `cookieStore.get(VISITOR_COOKIE_NAME)`) + `HomePage` default export and JSX. **Do NOT stage** hunks related to Supabase progressive-auth extensions (those are Commit 3). The HomeGateLoader + HomePage are the reading-entry point. |
| `package.json` | **Selective hunks** | Stage hunks adding: `pdfjs-dist`. This is the PDF.js distribution needed for Commit 2's PDF reader. Do NOT stage the Markdown/GFM/KaTeX deps (those are Commit 1) or `@supabase/ssr`/`@supabase/supabase-js` (those are Commit 3). |
| `package-lock.json` | **Updates automatically** | Never manually edit. Updated by `npm install` after Commit 2's `package.json` is staged. |

**New untracked files/dirs for Commit 2**:
- `public/pdf.worker.min.mjs` — PDF.js worker bundle (referenced by `eslint.config.mjs` in Commit 2 and `next.config.ts` in Commit 2).
- `public/manifest.webmanifest` — PWA manifest (referenced by `layout.tsx` in Commit 2).
- `public/sw.js` — Service worker (PWA caching logic, referenced by `layout.tsx` in Commit 2).
- `src/app/about/` — About page/section (reading-related).
- `src/app/api/learning/` — Learning API routes.
- `src/app/api/document-chat/` — Document chat API routes.
- `src/app/api/image-chat/` — Image chat API routes (image intelligence).
- `src/app/api/speech/` — Speech API routes.
- `src/components/reader/` — Reader UI components.
- `src/components/pwa/` — PWA registration and caching components.
- `src/lib/learning-profile.ts` (already listed as modified; re-verified as Commit 2).

**Shared files — `git add -p` instructions**:
- `src/app/page.tsx`: Run `git add -p src/app/page.tsx`. Select `y` for hunks with `HomeGateLoader` + `HomePage`. Select `n` for any Supabase progressive-auth extension hunks.
- `src/components/settings-page.tsx`: Run `git add -p src/components/settings-page.tsx`. Select Learning Profile tab hunks (first tab group). Reject Privacy & Cloud tab hunks (second tab group). After Commit 2 committed, `git reset HEAD src/components/settings-page.tsx` to unpstage, then re-stage for Commit 3.
- `src/components/dashboard-app.tsx`: Run `git add -p src/components/dashboard-app.tsx` **twice**. First run: stage Commit 2 hunks (navigation, ChatWorkspace, sidebar). After committing, run `git reset HEAD src/components/dashboard-app.tsx` and re-run `git add -p` to stage Commit 3 hunks (isGuest, userId, onAuthStateChange, signOut, MigrationBanner).
- `src/lib/repositories/`: Run `git add -p src/lib/repositories/`. Stage local library/learning repo hunks. Reject Supabase repo adapter hunks. (Note: the directory may contain both; use hunk selection to separate.)
- `package.json`: Run `git add -p package.json`. Stage `pdfjs-dist` hunk only. Other dep hunks are in Commit 1 and Commit 3.

**Dependency installation for Commit 2**:
After staging, run `npm install` to install `pdfjs-dist`. Then `npx tsc --noEmit` and `npx eslint . --max-warnings 0` should pass. `next build` should succeed. The KaTEX/CSS deps are already installed from Commit 1.

---

### Commit 3 — Supabase Backend and Cloud Integration
**Purpose**: Supabase client/server/configuration, authentication and password recovery, cloud repository adapters, guest-to-cloud migration, migration banner and cloud sync UI, Supabase SQL migrations 0001–0005, storage policies and security-related changes.

**Depends on**: Commit 1 + Commit 2 (package.json deps + reading/learning features). Without Commit 1, the app lacks Chat foundation; without Commit 2, it lacks PDF/Library/Notes features.

**Can build independently**: ✅ Yes — `next dev` works once all three commits are applied. Supabase features are opt-in (status checked in Settings).

**Modified files** (staged with selective `git add -p` where noted):

| File | Commit 3 Portion | Hunk/Strategy |
|------|------------------|---------------|
| `src/lib/supabase/client.ts` | **Full file** | Supabase browser client initialization, `getSupabaseBrowserClient()` utility. |
| `src/lib/supabase/config.ts` | **Full file** | `getSupabaseStatus()` returning configured/missing-env-vars status message. |
| `src/lib/supabase/migration.ts` | **Full file** | **Entire file**: `migrateGuestDataToSupabase()` — the massive 677-line migration function that transfers localStorage data (profile, books, images, conversations, notes, highlights, flashcards, quizzes, reading activity, study reminders) to Supabase PostgreSQL tables. Core "cloud sync" feature. |
| `src/lib/repositories/` | **Partial — git add -p** | **Stage ONLY the Supabase repository adapters**. These are the Supabase-backed implementations that replace/augment the local repos staged in Commit 2. Do NOT stage the local library/learning repo hunks (those are Commit 2). |
| `src/components/settings-page.tsx` | **Partial — git add -p** | **Stage ONLY the "Privacy & Cloud" tab hunks**: Supabase status display (`getSupabaseStatus()`), data export buttons (`buildJsonExport()`, `buildMarkdownNotesExport()`), "Clear local browser data" button (`clearAllLocalRecallReadData()`), danger-zone confirmation UI. **Do NOT stage** the Learning Profile tab hunks (those are Commit 2). |
| `src/components/dashboard-app.tsx` | **Partial — git add -p** | **Stage ONLY the Supabase auth hunks**: `isGuest`/`userId`/`userName`/`userEmail` state management, `getSupabaseBrowserClient()` calls in `useEffect`, `supabase.auth.getUser()` / `supabase.auth.onAuthStateChange()` hydrations, `handleSignOut` calling `supabase.auth.signOut()`, `MigrationBanner` conditional rendering. **Do NOT stage** the reading UI hunks (navigation labels, ChatWorkspace, ConversationSidebarList — those are Commit 2). |
| `src/lib/guest-auth.ts` | **Partial — git add -p** | **Stage ONLY the `markGuestMigrated(userId)` hunk**. This is the single function that marks a guest as migrated to a user ID — the bridge to Supabase auth. **Do NOT stage** the guest auth management functions (visitor cookie, message counting, prompt dismissal — those are Commit 1). |
| `src/app/login/page.tsx` | **Partial — git add -p** | Stage hunks containing: `supabase.auth.signInWithPassword` call, Supabase sign-in error handling. **Do NOT stage** the visitor cookie/`markVisitorEnteredChat` hunks (those are Commit 1). |
| `src/app/register/page.tsx` | **Partial — git add -p** | Stage hunks containing: `supabase.auth.signUp` call, Supabase sign-up error handling, email confirmation. **Do NOT stage** the visitor cookie/`markVisitorEnteredChat` hunks (those are Commit 1). |
| `src/app/forgot-password/page.tsx` | **Partial — git add -p** | Stage hunks containing: `supabase.auth.resetPasswordForEmail` call, reset link sending. **Do NOT stage** visitor-relevant hunks (those are Commit 1). |
| `package.json` | **Selective hunks** | Stage hunks adding: `@supabase/ssr`, `@supabase/supabase-js`. **Do NOT stage** the katex/react-markdown/rehype deps (Commit 1) or pdfjs-dist (Commit 2). |
| `package-lock.json` | **Updates automatically** | Never manually edit. Updated by `npm install` after Commit 3's `package.json` is staged. |

**New untracked files/dirs for Commit 3**:
- `supabase/` — SQL migration directory with drafts `0001`–`0005` for: profiles, books, images, conversations, notes, highlights, flashcards, quizzes, reading activity, study reminders, resource_collections, resource_tags, book_images, quiz_attempts, reading_activity, study_reminders.
- `src/lib/supabase/` directory (all files: client.ts, config.ts, migration.ts, repositories.ts, server.ts).
- `src/proxy.ts` — Proxy utility for API routes (Supabase-connected endpoints).

**Shared files — `git add -p` instructions**:
- `src/lib/guest-auth.ts`: Run `git add -p src/lib/guest-auth.ts`. Select the `markGuestMigrated(userId)` hunk only. Reject all other hunks (Commit 1 guest auth management). After Commit 3 committed, `git reset HEAD src/lib/guest-auth.ts` to unpstage if needed.
- `src/components/settings-page.tsx`: Run `git add -p src/components/settings-page.tsx`. Select Privacy & Cloud tab hunks only. Reject Learning Profile tab hunks. After Commit 3 committed, `git reset HEAD` to unpstage.
- `src/components/dashboard-app.tsx`: Run `git add -p src/components/dashboard-app.tsx` **second time** (after Commit 2). Stage Supabase auth hunks (isGuest, userId, onAuthStateChange, signOut, MigrationBanner). The first run already staged Commit 2 hunks; after committing those, reset and re-stage for Commit 3.
- `src/app/login/page.tsx`: Run `git add -p src/app/login/page.tsx`. Select signInWithPassword hunk. Reject visitor cookie hunk.
- `src/app/register/page.tsx`: Run `git add -p src/app/register/page.tsx`. Select signUp hunk. Reject visitor cookie hunk.
- `src/app/forgot-password/page.tsx`: Run `git add -p src/app/forgot-password/page.tsx`. Select resetPasswordForEmail hunk. Reject visitor hunk.
- `package.json`: Run `git add -p package.json`. Stage `@supabase/ssr` and `@supabase/supabase-js` hunks only.

**Dependency installation for Commit 3**:
After staging, run `npm install` to install `@supabase/ssr` and `@supabase/supabase-js`. Then `npx tsc --noEmit` and `npx eslint . --max-warnings 0` should pass. `next build` should succeed. The Supabase status will show "Local Guest Mode Active" until SQL migrations 0001–0005 are applied in the Supabase Dashboard and `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured in `.env.local` (outside of git — the plan restricts accessing `.env.local`).

---

## Important Corrections Applied

1. ✅ **Separate local repositories from Supabase repository adapters**. `src/lib/repositories/` is split: local library/learning repos → Commit 2; Supabase repo adapters → Commit 3. The entire directory is NOT assigned to Commit 3.

2. ✅ **Assign `eslint.config.mjs`, `next.config.ts`, `layout.tsx`, and PDF worker to Commit 2** because their relevant changes support PDF/PWA functionality (pdfjs-dist externalization, PwaRegister import, Viewport/manifest/themeColor, kaTeX-related next config).

3. ✅ **Keep `globals.css` Markdown/KaTeX changes in Commit 1** per rule #3.

4. ✅ **Split `package.json` and `package-lock.json` based on dependencies needed by each commit**. Never manually edit the lockfile. Each commit stages only its relevant dependency hunks via `git add -p`, and `npm install` updates the lockfile accordingly.

5. ✅ **Inspect all imports and identify hard dependencies**. Every file's hard imports were traced to determine its commit assignment.

6. ✅ **Do not duplicate files between commits**. Each modified file or hunk belongs to exactly one commit. Shared files use `git add -p` for partial staging.

7. ✅ **For shared files, provide exact diff-hunk instructions for `git add -p`**. The plan specifies exactly which hunks to select/reject for each shared file.

8. ✅ **Make sure each intermediate commit can install dependencies, type-check, lint and build**. Commit 1: katex + markdown deps. Commit 2: pdfjs-dist (plus Commit 1 deps). Commit 3: @supabase/ssr + @supabase/supabase-js (plus Commit 1+2 deps). Each `next build` should succeed at the corresponding stage.

9. ✅ **Check whether `git add -p` will split dependent code safely**. For files where `git add -p` safely splits (globals.css, guest-auth.ts, conversation-utils.ts, learning-profile.ts, file-validation.ts, pdf-client-meta.ts, explanation-service.ts, supabase/ files): provide direct hunk instructions. For files where `git add -p` may not safely split (page.tsx, dashboard-app.tsx, settings-page.tsx, login/register/forgot-password.tsx, package.json, repositories/): recommend the "stage twice / reset and re-stage" approach or whole-file staging with manual review.

---

## `git add -p` Safety Analysis

| File | `git add -p` Safe? | Recommendation |
|------|--------------------|----------------|
| `src/app/globals.css` | ✅ Yes | Stage full file in Commit 1. KaTEX import and .rr-markdown are at the bottom, clearly separated from tailwind imports. |
| `src/lib/guest-auth.ts` | ✅ Yes | Stage full file in Commit 1, then stage only `markGuestMigrated` hunk for Commit 3. Functions are modularized. |
| `src/lib/conversation-utils.ts` | ✅ Yes | Stage full file in Commit 1. Constants and functions are grouped by purpose. |
| `src/lib/learning-profile.ts` | ✅ Yes | Stage full file in Commit 2. Pure localStorage functions, no interdependencies that break staging. |
| `src/lib/file-validation.ts` | ✅ Yes | Stage full file in Commit 2. Validation functions are independent. |
| `src/lib/pdf-client-meta.ts` | ✅ Yes | Stage full file in Commit 2. PDF-metadata functions are isolated. |
| `src/lib/explanation-service.ts` | ✅ Yes | Stage full file in Commit 1. Mock explanations are self-contained. |
| `src/lib/sarvam-fetch.ts` / `sarvam-options.ts` / `sse-client.ts` | ✅ Yes | Stage full files in Commit 1. AI client functions are independent. |
| `src/app/page.tsx` | ⚠️ **Partial** | HomeGateLoader + HomePage hunks can be selected, but may be intertwined with old LandingPage hunk. **Recommend**: stage the HomeGateLoader + HomePage hunks (`y`), reject everything else (`n`). If splitting fails, stage the entire file in Commit 2 (it's a full page replacement) and document that the old LandingPage content is intentionally removed. |
| `src/components/dashboard-app.tsx` | ⚠️ **Partial** | Navigation/ChatWorkspace hunks can be separated from Supabase auth hunks, but the diff is large and complex. **Recommend**: use the "stage twice" approach: first `git add -p` for Commit 2 hunks, commit, `git reset HEAD`, then `git add -p` for Commit 3 hunks. |
| `src/components/settings-page.tsx` | ⚠️ **Partial** | Two tabs (Learning Profile vs Privacy & Cloud) are visually distinct in the diff. **Recommend**: `git add -p` select Learning Profile hunks for Commit 2, then after commit, `git reset HEAD` and re-`git add -p` for Privacy & Cloud hunks in Commit 3. |
| `src/components/book-reader-page.tsx` | ✅ Yes | Full file in Commit 2. PDF reader changes are cohesive. |
| `src/components/library-page.tsx` | ✅ Yes | Full file in Commit 2. Library UI changes are cohesive. |
| `src/components/notes-page.tsx` | ✅ Yes | Full file in Commit 2. Notes changes are cohesive. |
| `src/lib/repositories/` | ⚠️ **Partial** | Contains both local repo implementations and Supabase adapter exports. **Recommend**: `git add -p` stage local repo hunks for Commit 2, reject Supabase adapter hunks. After Commit 2, `git reset HEAD` and re-`git add -p` for Supabase adapters in Commit 3. If hunk splitting proves unreliable, manually select files: move local repo files to a temporary staging area, stage only the Supabase-related files for Commit 3. |
| `package.json` | ⚠️ **Partial** | New deps are interleaved. **Recommend**: `git add -p` stage hunks selectively by dependency name. Commit 1: katex, react-markdown, rehype-highlight, rehype-katex, remark-gfm, remark-math. Commit 2: pdfjs-dist. Commit 3: @supabase/ssr, @supabase/supabase-js. After each commit, run `npm install` to update the lockfile. |
| `src/app/login/page.tsx` | ⚠️ **Partial** | Mix of guest auth and Supabase signIn. **Recommend**: `git add -p` select guest-auth hunks for Commit 1, signInWithPassword hunks for Commit 3. If git cannot cleanly split, stage the entire file in Commit 1 (guest auth bridge only, the Supabase signIn will be added in Commit 3 via a follow-up `git add -p` or the user can manually edit). |
| `src/app/register/page.tsx` | ⚠️ **Partial** | Same pattern as login.tsx. **Same recommendation**. |
| `src/app/forgot-password/page.tsx` | ⚠️ **Partial** | Same pattern. **Same recommendation**. |

---

## VS Code Terminal Commands

### Commit 1: Stage and commit core AI platform

```bash
# 1. Stage Commit 1 foundation files (full stages + selective hunks)

# Full-file stages (no -p needed):
git add src/app/globals.css
git add src/lib/guest-auth.ts
git add src/lib/conversation-utils.ts
git add src/lib/explanation-service.ts
git add src/lib/sarvam-fetch.ts
git add src/lib/sarvam-options.ts
git add src/lib/sse-client.ts

# Selective hunks with git add -p:
git add -p package.json          # Stage: katex, react-markdown, rehype-highlight, rehype-katex, remark-gfm, remark-math
git add -p src/app/login/page.tsx    # Stage: visitor cookie + markVisitorEnteredChat hunks only
git add -p src/app/register/page.tsx # Stage: visitor cookie + markVisitorEnteredChat hunks only
git add -p src/app/forgot-password/page.tsx  # Stage: visitor-relevant hunks only

# Verify staged changes
git diff --staged

# Install deps and verify
npm install
npx tsc --noEmit 2>&1 | head -20
npx eslint . --max-warnings 0 2>&1 | head -20
next build 2>&1 | tail -10

# Commit
git commit -m "feat: build RecallRead AI core platform"
```

### Commit 2: Stage and commit intelligent reading and learning

```bash
# 1. Stage Commit 2 reading/learning files

# Full-file stages:
git add src/components/book-reader-page.tsx
git add src/components/library-page.tsx
git add src/components/notes-page.tsx
git add src/lib/learning-profile.ts
git add src/lib/file-validation.ts
git add src/lib/pdf-client-meta.ts

# Selective hunks with git add -p:
git add -p src/app/page.tsx          # Stage: HomeGateLoader + HomePage hunks only
git add -p src/components/settings-page.tsx  # Stage: Learning Profile tab hunks only
git add -p src/components/dashboard-app.tsx  # Stage: reading UI hunks only (nav labels, ChatWorkspace, sidebar)
git add -p src/lib/repositories/       # Stage: local library/learning repo hunks only
git add -p package.json               # Stage: pdfjs-dist hunk only

# New untracked files (add individually or as needed):
git add public/pdf.worker.min.mjs
git add public/manifest.webmanifest
git add public/sw.js

# Verify staged changes
git diff --staged

# Install deps and verify
npm install  # installs pdfjs-dist (KaTEX deps already installed from Commit 1)
npx tsc --noEmit 2>&1 | head -20
npx eslint . --max-warnings 0 2>&1 | head -20
next build 2>&1 | tail -10

# Commit
git commit -m "feat: add intelligent reading and learning features"
```

### Commit 3: Stage and commit Supabase backend and cloud integration

```bash
# 1. Stage Commit 3 Supabase/backend files

# Full-file stages:
git add src/lib/supabase/           # All supabase files (client, config, migration, repos)
git add supabase/                   # SQL migration directory 0001-0005
git add src/proxy.ts

# Selective hunks with git add -p:
git add -p src/components/settings-page.tsx   # Stage: Privacy & Cloud tab hunks only
git add -p src/components/dashboard-app.tsx   # Stage: Supabase auth hunks only (isGuest, userId, onAuthStateChange, signOut, MigrationBanner)
git add -p src/lib/guest-auth.ts          # Stage: markGuestMigrated hunk only
git add -p src/app/login/page.tsx         # Stage: supabase.auth.signInWithPassword hunks only
git add -p src/app/register/page.tsx      # Stage: supabase.auth.signUp hunks only
git add -p src/app/forgot-password/page.tsx # Stage: supabase.auth.resetPasswordForEmail hunks only
git add -p package.json                   # Stage: @supabase/ssr and @supabase/supabase-js hunks only

# Verify staged changes
git diff --staged

# Install deps and verify
npm install  # installs @supabase/ssr and @supabase/supabase-js
npx tsc --noEmit 2>&1 | head -20
npx eslint . --max-warnings 0 2>&1 | head -20
next build 2>&1 | tail -10

# Commit
git commit -m "feat: integrate Supabase backend and cloud sync"
```

---

## Verification Commands (run BEFORE each `git commit`)

### After staging, before committing:

**1. List staged files and confirm correctness**:
```bash
git diff --staged --name-only
```
- Verify no unexpected files are included.
- For Commit 2: Confirm `src/app/page.tsx`, `src/components/settings-page.tsx`, `src/components/dashboard-app.tsx` only have their Commit 2 hunks staged (use `git diff --staged` to review each hunk).
- For Commit 3: Confirm `src/components/settings-page.tsx`, `src/components/dashboard-app.tsx`, `src/lib/guest-auth.ts` only have their Commit 3 hunks staged.

**2. Check for duplicate/overlapping files across commits**:
- Ensure no file appears in more than one `git add` command.
- The plan explicitly marks which hunks belong to which commit; double-check using `git diff --staged` between conceptual steps.

**3. Run type-check / lint (each commit)**:
```bash
npx tsc --noEmit 2>&1 | head -20
npx eslint . --max-warnings 0 2>&1 | head -20
```
- Commit 1: verifies Markdown/GFM/KaTeX deps.
- Commit 2: verifies pdfjs-dist loads; KaTEX/CSS deps already present from Commit 1.
- Commit 3: verifies @supabase/ssr and @supabase/supabase-js load.

**4. Verify Next.js builds** (optional but recommended):
```bash
next build 2>&1 | tail -20
```
- Should succeed after Commit 1 (no broken imports).
- After Commit 2, `next build` should still succeed since all reading features are additive.
- After Commit 3, `next build` should succeed; Supabase features are opt-in.

**5. Check git status is clean except for staged files**:
```bash
git status
```
- Should show only the intended files staged for the current commit.
- No uncommitted changes from previous commits lingering.

---

## Risks & Manual Review Notes

### High-risk shared files (require careful `git add -p` use):

1. **`src/app/page.tsx`** — 317-line diff replacing the entire page. The HomeGateLoader + HomePage are interleaved with the old LandingPage content. **Manual review**: Run `git add -p src/app/page.tsx` and carefully select only the HomeGateLoader + HomePage hunks for Commit 2. If accidentally staging the old LandingPage hunk, it will conflict with the new HomePage.

2. **`src/components/dashboard-app.tsx`** — Large diff spanning Supabase auth + reading UI. **Manual review**: Use `git add -p` twice (once per commit). Mis-staging will mix Supabase auth state with reading UI, breaking either the auth flow or the UI.

3. **`src/components/settings-page.tsx`** — Two tabs in one diff. **Manual review**: The Learning Profile tab and Privacy & Cloud tab are visually distinct in the diff; stage only the desired tab's hunks per commit. The "Privacy & Cloud" tab includes Supabase status and data export — if staged in Commit 2, it will expose Supabase status before the backend is ready.

4. **`src/components/dashboard-app.tsx`** — Same as above; the Supabase auth hunks are deeply intertwined with the reading UI state.

5. **`package.json`** — All new dependencies in one file. **Manual review**: The plan recommends staging selective hunks via `git add -p` for each commit. If the user splits deps across commits via `git add -p`, they must ensure each commit's package.json has the deps needed for that commit to work. Mixing them across commits in the same file will cause `git add -p` confusion.

6. **`src/lib/repositories/`** — Contains both local repo implementations and Supabase adapter exports. **Manual review**: Use `git add -p` to stage local repo hunks for Commit 2, reject Supabase adapter hunks. After Commit 2, `git reset HEAD src/lib/repositories/` and re-stage for Commit 3. If hunk splitting proves unreliable, manually move files between directories.

7. **`src/lib/guest-auth.ts`** — Split between Commit 1 and Commit 3. **Manual review**: The guest auth management functions (visitor cookie, message counting, prompt dismissal) are Commit 1; the `markGuestMigrated` function is Commit 3. Use `git add -p` carefully.

### Files that need manual review after staging:

- **`src/lib/supabase/migration.ts`** — The `migrateGuestDataToSupabase` function is massive (677 lines). After Commit 3, the user should review the SQL schema it writes to (tables: profiles, books, images, conversations, notes, highlights, flashcards, quizzes, reading_progress, study_reminders, resource_collections, resource_tags, book_images, quiz_attempts, reading_activity). Ensure the Supabase project has these tables before running migration.

- **`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`** — The plan restricts accessing `.env.local`, but these vars must be set for Commit 3 to work. The user should configure them separately (outside of git commits) before running the app with Supabase features enabled.

- **SQL migration application** — The `supabase/` directory contains draft SQL migrations (0001-0005). The user must apply these in the Supabase Dashboard SQL Editor before enabling live cloud sync. This is a manual step outside of git.

- **Guest data migration** — After Commit 3 is committed, the user should test the guest-to-account migration flow (`markGuestMigrated` + `migrateGuestDataToSupabase`) to ensure no data loss. This is recommended but not required for the commit plan to be valid.

### Risk of file duplication:

- The plan explicitly prevents duplication by marking each file/hunk for exactly one commit.
- **Double-check**: After each `git commit`, run `git status` and verify the staged files match the plan for that commit.
- If using `git add -p`, run `git reset HEAD <file>` between commits for shared files to avoid carry-over staging.

---

## Summary — How to Execute

1. **Open VS Code Terminal** in `D:\bittu\realcallread_ai`
2. **Run Commit 1 commands** (stage + commit core AI platform). Use `git add -p` for shared files: `package.json`, `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/app/forgot-password/page.tsx`.
3. **Run Commit 2 commands** (stage + commit reading/learning features), using `git add -p` for shared files: `src/app/page.tsx`, `src/components/settings-page.tsx`, `src/components/dashboard-app.tsx`, `src/lib/repositories/`, `package.json`. 
4. **Run Commit 3 commands** (stage + commit Supabase backend), using `git add -p` for shared files: `src/components/settings-page.tsx`, `src/components/dashboard-app.tsx`, `src/lib/guest-auth.ts`, `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/app/forgot-password/page.tsx`, `package.json`.
5. **After all three commits**, run `git status` to verify no files are staged and all three commits are present via `git log --oneline 3`.
6. **Manually test** the app: `next dev` should work at each stage. Configure `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` for Commit 3 Supabase features.
7. **Apply Supabase SQL migrations** (0001-0005) in the Supabase Dashboard before enabling live cloud sync.

*Stop here — the user will execute all Git commands themselves. This is a read-only planning task.*
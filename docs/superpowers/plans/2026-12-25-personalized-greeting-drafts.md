# Personalized Greeting Drafts Implementation Plan

**Goal:** Let JobLens generate a JD-specific greeting draft for each saved job, store it, allow editing and copying, and never send anything to BOSS automatically.

**Architecture:** Keep greeting profile data in a dedicated `GreetingProfile` model (1:1 with `User`), greeting drafts in `GreetingDraft` (unique per user + job). Pure generation logic lives in `src/lib/greeting/` so it can be unit-tested. API routes are thin authenticated wrappers. The preference page edits the profile; the job detail page generates, edits, saves and copies drafts. LLM uses the existing OpenAI-compatible `LLM_API_KEY` / `LLM_BASE_URL` config with a local deterministic template fallback.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript, Prisma + SQLite, Zod, Vitest.

**Boundaries:**
- Draft only: no BOSS chat API calls, no CDP input filling, no send button.
- Only send the profile and job JD to the user-configured LLM endpoint when generating; no external call when LLM is not configured.
- Never invent experience, projects, numbers or skills in template fallback or prompt instructions.
- Existing matching/import behavior stays unchanged.

---

## Task 1: Data model, shared types, validation and config

**Files:**
- Modify `prisma/schema.prisma`
- Create `src/types/greeting.ts`
- Modify `src/lib/config.ts`
- Modify `src/lib/validation.ts`
- Modify `.env.example`, `docker-compose.yml`
- Modify `src/lib/matching/llm.ts` to use `config.llmModel` and normalized base URL

**Data model:**
```prisma
model GreetingProfile {
  id         String   @id @default(cuid())
  userId     String   @unique
  targetRole String   @default("")
  years      String   @default("")
  highlights String   @default("")
  projects   String   @default("")
  updatedAt  DateTime @updatedAt
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model GreetingDraft {
  id        String   @id @default(cuid())
  userId    String
  jobId     String
  content   String
  source    String   @default("template")
  model     String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  job       Job      @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@unique([userId, jobId])
  @@index([userId, updatedAt])
}
```
Add `greetingProfile GreetingProfile?` and `greetingDrafts GreetingDraft[]` to `User`; add `greetingDraft GreetingDraft?` to `Job`.

**Types (`src/types/greeting.ts`):**
- `GreetingProfile` with `targetRole`, `years`, `highlights`, `projects`.
- `GreetingSource = 'llm' | 'template' | 'manual'`.
- `GreetingDraftView` with `id`, `content`, `source`, `model: string | null`, `updatedAt: string`.
- `emptyGreetingProfile` constant and `GREETING_CONTENT_MAX_LENGTH = 600`.

**Validation:** add `greetingProfileSchema` (`trim`, max 80/30/2000/2000) and `greetingDraftSchema` (`content` trimmed 1..600) to `src/lib/validation.ts`.

**Config:** add `llmModel: process.env.LLM_MODEL ?? 'gpt-4o-mini'`; add `LLM_MODEL` to `.env.example` and docker-compose web environment.

## Task 2: Pure greeting generation module (TDD)

**Files:**
- Create `src/lib/greeting/generate.ts`
- Create `tests/unit/greeting-generate.test.ts`

**Exports:**
- `hasGreetingProfile(profile, skills): boolean` — true when any of targetRole/years/highlights/projects or any non-empty skill exists.
- `buildGreetingPrompt(job, profile, skills): { system: string; user: string }` — includes job JD (bounded) and only supplied profile data; explicitly forbids fabrication.
- `normalizeGreetingText(raw): string` — trims, removes code fences, wrapping quotes and leading labels like `打招呼文案：`.
- `buildTemplateGreeting(job, profile, skills): string` — deterministic JD-aware fallback using matched JD/user skills and only provided profile fields; never invents years or projects.
- `generateGreeting(job, profile, skills, options?): Promise<{ content, source: 'llm' | 'template', model: string | null, fallbackReason?: string }>`
  - When config is missing: immediate template fallback.
  - When configured: POST `${baseUrl}/chat/completions` with auth, `model`, system/user messages, timeout; validate output 20..600 chars after normalization.
  - On non-ok, network error, timeout or invalid output: log safe failure and fall back to template.
  - Options accept injected `config` and `fetchImpl` for tests.

**Tests:**
1. Prompt includes job title, company, JD, profile fields and anti-fabrication instruction; different JDs produce different prompt bodies.
2. LLM success returns cleaned content with `source: 'llm'`, model and auth header.
3. LLM failure / missing config falls back to `source: 'template'`; no throw.
4. Template gives different matched skill emphasis for React JD vs Go JD; includes profile years/highlights/projects only when provided; omits years sentence when absent.
5. Normalization removes markdown fences/quotes/labels and collapses whitespace.
6. `hasGreetingProfile` returns false for empty profile + empty skills.

## Task 3: Greeting profile API and serializer

**Files:**
- Create `src/lib/greeting/profile.ts` with `serializeGreetingProfile(record | null)` returning `GreetingProfile`.
- Create `src/app/api/greeting-profile/route.ts`
  - `GET`: auth required, return `{ profile }` (empty defaults when no record).
  - `PUT`: auth required, validate body `{ profile }` with `greetingProfileSchema`, upsert by userId, return `{ profile }`.
- Add unit test for empty/default and partial-record normalization if helper needs it.

## Task 4: Greeting draft API and serializer

**Files:**
- Create `src/lib/greeting/draft.ts` with `serializeGreetingDraft(record)` and `parseGreetingSource(value)`.
- Create `src/app/api/jobs/[id]/greeting/route.ts`
  - All handlers require auth and job ownership (404 when not found).
  - `GET`: return `{ draft: GreetingDraftView | null }`.
  - `POST`: load greeting profile + preference skills; if `!hasGreetingProfile`, return 400 with a clear Chinese message; call `generateGreeting`; upsert draft for `(userId, jobId)` with content/source/model; return `{ draft }`.
  - `PUT`: validate `greetingDraftSchema`; upsert content with `source: 'manual'`, `model: null`; return `{ draft }`.
  - Errors: log server-side only; return 500 `{ error: '生成打招呼草稿失败，请稍后重试' }` without leaking profile/JD content.
- Unit test serializer mapping/defaults.

## Task 5: Preference page greeting profile form

**Files:**
- Create `src/components/greeting/greeting-profile-form.tsx`
- Modify `src/app/(app)/preferences/page.tsx`

**UI:**
- New panel below preference form: `打招呼资料`.
- Helper copy: used for per-JD drafts on job detail; real experience only; profile + JD goes to configured LLM when enabled, otherwise local template; never auto-sends.
- Fields: target role, years, highlights textarea, projects textarea; load from `GET /api/greeting-profile`; save with `PUT`; toast success/error; loading state.
- Hint that skill tags reuse saved skills from the preference form.

## Task 6: Job detail greeting draft panel

**Files:**
- Create `src/components/greeting/greeting-draft-panel.tsx`
- Modify `src/app/(app)/jobs/[id]/page.tsx`

**Server page:**
- Include `greetingDraft` when loading the job.
- Load current user's `GreetingProfile` and preference skills, compute `profileReady` via `hasGreetingProfile`.
- Render `GreetingDraftPanel` after the job description section.

**Client panel:**
- Header `打招呼草稿` with boundary note: generated from current JD + profile, draft only, not sent to BOSS.
- If `!profileReady`, show link to `/preferences` prompting to fill profile/skills; manual writing remains possible.
- Editable textarea with `maxLength={600}` and character count.
- Actions:
  - `生成草稿` / `重新生成` (POST; confirm before overwriting non-empty content).
  - `保存草稿` (PUT; disabled when empty or unchanged).
  - `复制文案` via clipboard with success/error toast.
- Show source badge: `llm` = 模型生成, `template` = 模板兜底, `manual` = 已手动修改; show template fallback note and last updated time.
- Mark unsaved changes clearly.

## Task 7: Documentation and compliance wording

**Files:**
- Modify `README.md`
- Modify `docs/compliance.md`
- Modify `docs/greeting-drafts.md` (new, concise feature/privacy boundary)
- Optionally update `src/app/docs/page.tsx` boundary text if needed (keep no auto-greeting boundary).

**Content:**
- Feature supports per-JD personalized greeting drafts with edit/save/copy.
- Draft only, never auto sends or connects to BOSS chat.
- When LLM is configured, job JD + greeting profile are sent to the user's configured OpenAI-compatible endpoint; without it, local template fallback.
- Existing "不自动打招呼" boundary remains: no auto sending.

## Task 8: Verification and local schema update

1. `npx prisma generate`
2. `npx tsc --noEmit`
3. `npm test`
4. `npm run build`
5. Apply additive schema to a temp copy of `data/joblens.db`, verify tables exist; then apply to live `data/joblens.db` with `npx prisma db push`.
6. Rebuild/restart Docker web if needed and verify `/api/health` and the new pages/APIs.

# Rex — RecruitKr's candidate chat assistant (website widget)

Date: 2026-12-09 · Status: draft for approval · Repo: Recruitkr-Web (frontend + `backend/`)

## 1. Intent

RecruitKr wants more candidates' resumes and job expectations, captured
without a recruiter on the phone. A chat assistant on recruitkr.com, a
mascot called **Rex** ("RecruBot Rex"), talks to visitors, persuades
job-seekers to share their resume, and learns what job they want, where they
live and what they expect. The resume goes into the Google Drive folder the
Business OS auto-import already reads, so the candidate reaches Excel-DATA
through the existing pipeline. The chat details are stored in MongoDB next to
the website's other data, for the OS to read later.

**Success:** visitors who would never fill a form leave a mobile number, their
expectations and, ideally, a resume. Each one shows up as a lead with its
details in MongoDB, and the resume appears in the Drive folder.

## 2. Goals, non-goals, anti-goals

Goals
- A chat widget on every public page of recruitkr.com, with Rex's face on the launcher.
- Rex collects, conversationally: name, mobile, city / current location,
  job type wanted (role / field), experience (fresher or years), qualification,
  current salary, expected salary, notice period, preferred work location,
  plus anything else the candidate volunteers (as notes).
- Rex persuades the candidate to upload a resume in the chat. The resume goes
  to Drive, and the lead links to it.
- Employers who land in the chat are routed into the existing contact
  pipeline (→ OS Client Queries) instead of the candidate flow.
- Every detail is saved as soon as Rex learns it. Leaving halfway still keeps a lead.

Non-goals (this version)
- No website account or login for the candidate. The candidate is a **lead only**.
- No job search or job suggestions inside the chat.
- No WhatsApp channel.
- No OS screen for chat leads, and no merging of chat details into
  Excel-DATA rows. That comes in the next project (OS UI/UX).

Anti-goals: what makes this a failure even if it works
- Rex lies, makes promises ("you'll get this job"), or keeps pushing after a "no".
- Asking for a mobile number without saying who will see it.
- One person (or a bot) can run up a big Claude bill or flood the leads collection.
- The widget covers the legal pages, the signup flow, or the mobile bottom nav.

## 3. Constraints (from the existing code)

- The website backend is Node ≥20, Express, Mongoose, zod-validated env
  (`backend/src/config/env.js`). Routes are mounted in `backend/src/routes/index.js` under `/api/v1`.
- Drive upload already exists: `uploadResumeToDrive({buffer, mimeType, fileName})`
  and `resumeDriveFileName({name, mobile, originalName})` in
  `backend/src/services/googleDrive.service.js`. They use folder
  `GOOGLE_DRIVE_RESUME_FOLDER_ID`. **This must be the same folder the OS
  auto-import reads** (OS → Excel-DATA → Auto import). It cannot be verified
  from the repo, so it is a launch check.
- Existing uploads (`/uploads/file`) and `candidateprofiles` need a logged-in
  user, so chat visitors (anonymous) can't use them.
- Contact enquiries: `POST /api/v1/contact` with `ContactMessage.source` enum
  `['contact','partners']`. The OS reads `contactmessages` from every website DB into Client Queries.
- Anti-abuse pieces exist: `buildLimiter` in `middlewares/rateLimiter.js`,
  and `verifyTurnstile` in `contact.controller.js` (skipped when Turnstile isn't configured).
- Brand: navy `#264a7f`, green `#69a44f` (`JoinPrompt.tsx`).
  `JoinPrompt` pops after ~20 s or 55 % scroll. `MobileBottomNav` sits at the bottom on phones.
- Mascot source: `~/Downloads/Gemini_Generated_Image_5xsi6u5xsi6u5xsi.png`
  (2048², 7 MB, grey background).

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | Chat API in the **website's Node backend**; data in the website MongoDB; resume through the existing Drive upload | Data lives where the other website data lives; reuses upload, Drive, rate limits and Turnstile. Its Claude spend sits outside the OS budget, so it gets its own cap. |
| B | Chat API in the **OS (FastAPI)** | Reuses the OS Claude budget and Excel-DATA directly. But public traffic would hit the office server, its failover goes to Render, and the resume upload would have to be rebuilt. |
| C | HorizonTechX Python bot as a separate service | A third server to run, just to reuse a TF-IDF FAQ matcher. That matcher can't hold a conversation. |

The user picked **A** and **lead only** (no account).

## 5. Design

### 5.1 Conversation
- Persona: Rex, RecruitKr's friendly recruitment assistant. Rex replies in the
  visitor's language (Hindi, Hinglish or English), 1–3 short sentences, and asks one question at a time.
- Opening: a greeting plus two quick-reply buttons: **"Haan, job chahiye"** / **"Main employer hoon"**.
- Candidate path: understand the job they want → city → experience → qualification → salary now / expected
  → notice period → preferred location. Before asking for the mobile number, Rex
  shows one line: details are shared with RecruitKr recruiters, plus a link to `/privacy-policy`.
- Resume nudge: after name + mobile, Rex explains the benefit honestly
  (recruiters match faster, nothing to fill twice) and offers the 📎 upload.
  A "later" is accepted. Rex may remind once, near the end, and never again.
- Employer path: Rex asks for name, company, email/mobile and the requirement,
  then files it as a contact enquiry (`source: 'chatbot'`) and says the team will reach out.
- Rex doesn't answer off-topic requests (coding help etc.) beyond one polite redirect.

### 5.2 Backend (`backend/src`)
- **Model `ChatLead`** (collection `chatleads`): `sessionId` (unique),
  `kind` (`candidate` | `employer` | `unknown`), the candidate fields from §2,
  `notes`, `resume` {`driveFileId`, `fileName`, `mimeType`, `uploadedAt`},
  `consentShownAt`, `messages` [{`role`, `text`, `at`}] (capped at the turn limit),
  `usage` {`inputTokens`, `outputTokens`, `costUsd`}, `ip` (hashed), `userAgent`,
  `pageUrl`, `utm`, `status` (`active` | `completed`), timestamps.
  Indexes: `sessionId`, `mobile`, `createdAt`.
- **Routes `/api/v1/chat`** (public):
  - `POST /session`: checks the Turnstile token, creates the lead, and returns `sessionId` and the greeting.
  - `POST /message` `{sessionId, text}`: runs one Claude turn and returns `{reply, quickReplies?, canUploadResume}`.
  - `POST /resume` (multipart, `sessionId` + `file`): only once name and mobile are known.
    Accepts PDF, DOC, DOCX, JPG or PNG up to 5 MB (OS reader handles images; HEIC is refused with a hint).
    Uploads with `resumeDriveFileName`, stores `driveFileId`, and adds a system note so Rex thanks them.
- **Claude** (`services/rex.service.js`, `@anthropic-ai/sdk`): model
  `claude-opus-5-5`, `output_config.effort: "low"`, server-side refusal
  fallback (`fallbacks: "default"`). The system prompt is static so it can be cached.
  Each turn sends the stored history plus the current saved fields.
  - Tool `save_candidate_details` (strict schema, all fields optional) →
    merged into the lead. Fields are filled or overwritten, never cleared.
  - Tool `save_employer_enquiry` → writes a `ContactMessage` (`source: 'chatbot'`) once, and sets `kind: 'employer'`.
  - Tool `mark_complete` → `status: 'completed'`.
  - Tool-use loop runs server-side, max 3 tool rounds per user message.
- **Limits:** per-IP limiter on `/session` (e.g. 10/hour) and `/message`
  (e.g. 60/hour); 30 user messages per session; 1 000 characters per message;
  `REX_MONTHLY_BUDGET_USD` (default 50), counted from token usage in a
  `rex_usage` doc per IST month. Over budget or any Claude error → Rex replies
  with a fallback line pointing to `/candidates` signup and `/contact`.
- **Env (zod):** `ANTHROPIC_API_KEY` (optional; without it the widget doesn't render
  because `/chat/session` returns 503), `REX_MODEL` (default `claude-opus-5-5`),
  `REX_MONTHLY_BUDGET_USD`.
- `ContactMessage.source` enum gains `'chatbot'`.

### 5.3 Frontend (`src/components/rex/`)
- `RexWidget` is client-only and mounted once in `src/app/layout.tsx`.
  - Launcher: a 56 px round button with Rex's helmet crop, bottom-right. On
    phones it sits above `MobileBottomNav`. It is hidden on the same prefixes
    `JoinPrompt` suppresses, and on `/dashboard`.
  - Teaser bubble "Job chahiye? Baat karo 👋" after 8 s, once per visitor (localStorage).
  - Panel: header (avatar, "Rex · RecruitKr", close), messages, quick-reply
    chips, input + 📎 (disabled until the server says `canUploadResume`), and an upload progress bar.
    Full-screen on mobile, 380×560 card on desktop. Brand colours from §3.
  - `sessionId` kept in localStorage, so a reload keeps the chat. Turnstile runs invisibly when the chat opens.
  - `JoinPrompt` does not show while Rex is open, or after the visitor has used Rex.
- Mascot assets: `public/rex/rex-avatar.webp` (helmet crop, 128² and 256²)
  and `public/rex/rex-full.webp` (waving pose, for the panel's empty state).
  Made from the source PNG with the background removed.

### 5.4 Tests
- Backend (repo's existing test runner in `backend/tests`): routes with
  Claude mocked. This covers session creation, field merging from tool calls,
  the resume gate before name+mobile, the file type/size checks, the Drive upload
  called with the right file name, the employer enquiry written once,
  the turn cap, the budget cutoff, and the Turnstile failure.
- Frontend: a component test for the open/close, the upload gate and the
  suppressed paths, plus one manual run in the browser on desktop and mobile widths.

### 5.5 Calls made after the builder check (builder's calls, open to change)
- **Employer needs an email.** `ContactMessage` requires `email` and
  `message`, and the OS Client Queries assume one. Rex asks for a work email.
  If the employer won't give one, the details stay in `chatleads`
  (`kind: 'employer'`) and no `ContactMessage` is written. The shared schema is not changed.
- **OS shows the source.** A one-line `SOURCES` entry `chatbot → "Rex chat"`
  in Recruitkr-Business `app/routers/client_queries.py`, so these enquiries
  aren't labelled "Contact page". This is the only OS-repo change in this project.
- **Signed-in users don't see Rex**, same rule as `JoinPrompt`
  (`getSession()`). They already have a profile, and an anonymous lead would duplicate it.
- **Turnstile:** reuse the contact form's site key in whatever mode it has.
  If Cloudflare decides to show a challenge, it appears inside the panel
  before the first message. No new key.
- **Launcher only when Rex is on:** a cheap `GET /api/v1/chat/status`
  (`{enabled}`: key set and under budget) decides whether the launcher renders.
- `buildLimiter` gets exported from `middlewares/rateLimiter.js`, and
  `@anthropic-ai/sdk` is added to `backend/package.json`.

### 5.6 Data retention and privacy policy (decided by the user)
- **Retention, as the user decided:**
  - A chat where Rex got no mobile and no resume is deleted automatically **7 days** after it started.
  - A chat with a mobile or a resume is kept for **2 years** from the time those details were given,
    unless the person asks for it to be deleted first.
- **How (builder's call):** `ChatLead.purgeAfter` (Date) with a Mongo TTL index (`expireAfterSeconds: 0`).
  - On session creation it is set to `createdAt + 7 days`.
  - When a mobile is first saved or a resume is uploaded, it moves to `now + 2 years`.
  - A deletion request is handled by hand, like the rights already listed in the
    policy (the email in its §11 "Your rights"): the team deletes the `chatleads` record.
- **Not covered by the TTL:**
  - The resume copy in Drive and the candidate record the OS builds from it follow the
    OS's existing rules. The `ContactMessage` an employer chat writes follows the contact form's rules.
  - The policy text says so.
- **Privacy policy update (`src/screens/PrivacyPolicy.tsx`), in scope:**
  - §5 "AI-assisted features" gets a bullet: **Rex, the website chat assistant** (visitors,
    no account needed). It sends the chat messages and the details the visitor types to
    Anthropic (Claude) to write Rex's replies. It covers what Rex stores (chat messages, the details given,
    a hashed IP, the page and campaign source), that a resume uploaded in the chat goes to
    RecruitKr's recruitment system, and the same "don't share sensitive information" line.
  - The list of information collected (around line 125) names the Rex chat.
  - §8 "How long we keep your information" gets the two retention rules above.
  - `UPDATED` changes to the release date.
  - The draft is reviewed by the user or their legal team **before it is merged**. The PR says so.
- **Out of scope:** the existing statement that AI features use Anthropic, while
  `resume.service.js` calls OpenAI. It is flagged to the user, not changed here.

## 6. Launch checks (outside the code)
1. Website `GOOGLE_DRIVE_RESUME_FOLDER_ID` = the OS auto-import folder.
2. `ANTHROPIC_API_KEY` set on the website backend host (Render).
3. Turnstile site key / secret already set for the contact form (reused).
4. The privacy-policy wording (§5.6) is approved by the user or their legal team.

## 7. Left to the builder
Exact prompt wording, the limiter numbers within the ranges above, component
file split, and how the history is trimmed when it nears the turn cap.

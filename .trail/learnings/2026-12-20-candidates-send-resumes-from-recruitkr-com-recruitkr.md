---
title: "Candidates send resumes from recruitkr.com straight to the OS, which saves them in the auto-import Drive folder"
author: Recruitkr-server
date: 2026-12-20
branch: feat/send-resume-page
cost: { minutes: 38, tokens: 328156 }
id: l-4bcab65d
scope: repo
status: active
src: agent
touches:
  - src/lib/__tests__/sendResume.test.ts
  - src/lib/sendResume.ts
  - src/screens/SendResume.tsx
  - next.config.mjs
  - vercel.json
  - src/app/send-resume/opengraph-image.tsx
---

## Decided
On 2026-12-20 the user asked for one WhatsApp-shareable link where candidates drop a resume with no login, landing in the Drive folder the daily Excel-DATA auto import reads. The page lives on recruitkr.com (trust: a brand domain and a proper WhatsApp preview card); the browser posts straight to the OS public endpoint, which uploads to Drive with the already-connected Google account. The form answers (name, mobile, role, city, where they saw the job, consent) are kept in their own collection and win over what the AI reads when the import runs. A dropped resume the AI can't read still becomes a row from the form answers, because the user wants every candidate's details kept.
recruitkr.com/send-resume posts the candidate's resume from the browser directly to the Business OS API (default https://os-api.recruitkr.com), not through this site's backend or a Vercel proxy. The site's Content-Security-Policy is built in next.config.mjs, so the OS API origin was added to connect-src; without it the browser blocks the send.

## Tried and ruled out
- A Google Form with file upload: Google forces the candidate to sign in, which makes cautious candidates drop off.
- Proxying through Vercel (rewrite or API route): Cloudflare challenges Vercel's server-side fetches of the OS.
- Serving the page from the OS itself: a non-brand domain looks untrustworthy in WhatsApp.
- Reading the resume at submit time: the user wanted Drive + the daily run, and spam would spend AI credit live.
A Vercel rewrite / API route to the OS: Cloudflare challenges Vercel's server-side fetches of the OS.

## Watch out
- Production CORS on the OS (office server CORS_ORIGINS) is locked to the OS front-end; a preflight from https://www.recruitkr.com returned 400 on 2026-12-20. Add the recruitkr.com origins there or the page can't send.
- The website's CSP is built in next.config.mjs (not only vercel.json); connect-src must list the OS API origin.
- requirements.txt pins httpx 0.28.1 with FastAPI 0.110, which breaks TestClient; tests ran with httpx<0.28.

In the code: app/routers/public.py (resume_drop, HEARD_FROM, phone10_in), app/routers/excel_data_auto.py (_one, _drop_fields), collection resume_drops; Recruitkr-Web src/app/send-resume/, src/screens/SendResume.tsx, src/lib/sendResume.ts, next.config.mjs OS_API_ORIGIN (NEXT_PUBLIC_OS_API_URL, default https://os-api.recruitkr.com).
- The OS must list https://www.recruitkr.com and https://recruitkr.com in CORS_ORIGINS. The multipart POST needs no preflight, so with CORS missing the resume is still saved but the candidate sees an error.
- The WhatsApp preview card fetches Sora from Google Fonts at build time and falls back to the default font if it can't.

In the code: next.config.mjs (OS_API_ORIGIN from NEXT_PUBLIC_OS_API_URL), src/lib/sendResume.ts (OS_API_BASE, must match the OS HEARD_FROM list), src/screens/SendResume.tsx, src/app/send-resume/opengraph-image.tsx.

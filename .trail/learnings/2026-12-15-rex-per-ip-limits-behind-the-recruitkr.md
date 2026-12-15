---
title: "Rex: per-IP limits behind the Vercel rewrite; Opus 5.5 hides pre-tool text"
author: Recruitkr-server
date: 2026-12-15
branch: fix/rex-launch-review
cost: { minutes: 1, tokens: 1291 }
id: l-b3855b07
scope: repo
status: active
src: agent
touches:
  - src/lib/rex.ts
  - backend/src/app.js
  - backend/src/services/rex.service.js
  - backend/src/services/rex.prompt.js
---

Browser calls through the same-origin /api/v1 rewrite reach the backend with req.ip = a Vercel egress IP, not the visitor (measured 2026-12-15: 404s on GET /chat/session/<random uuid> via www.recruitkr.com counted under a different express-rate-limit key than the same calls straight to api.recruitkr.com, which keyed on the caller's IP with trust proxy 1). So every per-IP limiter on rewritten traffic is shared by many visitors. Rex now calls NEXT_PUBLIC_API_URL directly (CORS_ORIGIN already allows https://www.recruitkr.com; the site's CSP connect-src allows https:); Vercel previews are not in CORS, so Rex stays hidden there. Ruled out trust proxy 2: the direct path would then trust a client-forged X-Forwarded-For entry. The contact form and other limiters still go through the rewrite and share the key (not fixed). Note globalLimiter skips successful requests, so probe with failing requests. Separately: on claude-opus-5-5, text longer than a sentence or two written before a tool call comes back as an empty thinking block (display omitted), so the prompt asks for tools first and consentShown requires the visible reply to contain /privacy-policy.

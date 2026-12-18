---
title: "Rex: per-IP limits behind the Vercel rewrite; Opus 5.5 hides pre-tool text"
author: Recruitkr-server
date: 2026-12-15
branch: fix/rex-launch-review
cost: { minutes: 2, tokens: 3080 }
id: l-b3855b07
scope: repo
status: active
src: agent
touches:
  - src/lib/rex.ts
  - backend/src/app.js
  - backend/src/services/rex.service.js
  - backend/src/services/rex.prompt.js
  - backend/src/config/env.js
  - backend/src/services/rexLead.js
---

Browser calls through the same-origin /api/v1 rewrite reach the backend with req.ip = a Vercel egress IP, not the visitor (measured 2026-12-15: 404s on GET /chat/session/<random uuid> via www.recruitkr.com counted under a different express-rate-limit key than the same calls straight to api.recruitkr.com, which keyed on the caller's IP with trust proxy 1). So every per-IP limiter on rewritten traffic is shared by many visitors. Rex now calls NEXT_PUBLIC_API_URL directly (CORS_ORIGIN already allows https://www.recruitkr.com; the site's CSP connect-src allows https:); Vercel previews are not in CORS, so Rex stays hidden there. Ruled out trust proxy 2: the direct path would then trust a client-forged X-Forwarded-For entry. The contact form and other limiters still go through the rewrite and share the key (not fixed). Note globalLimiter skips successful requests, so probe with failing requests. Separately: on claude-opus-5-5, text longer than a sentence or two written before a tool call comes back as an empty thinking block (display omitted), so the prompt asks for tools first and consentShown requires the visible reply to contain /privacy-policy.

## Decided
Rex runs on Claude Haiku 5.5 (REX_MODEL default), not Opus 5.5 and not OpenRouter's free models. Haiku is about 40x cheaper than Opus 5.5 and passed a live Hinglish check (identity answer, candidate fields, employer enquiry, privacy line) at about $0.0004 per turn.

## Tried and ruled out
OpenRouter free models: 50 requests a day (1,000 after $10 of credits) and 20 a minute, shared by every visitor, and one Rex turn can take up to 3 calls. Free providers mostly log prompts and train on them, which is a problem for candidate details under the privacy policy and India's DPDP Act. Strict tool calls (how leads get saved) are unreliable on them, and switching would mean rewriting Rex off the Anthropic SDK.

## Watch out
Haiku 5.5 has no server-side refusal fallback: sending fallbacks: 'default' does nothing and a list of fallback models is a 400. If REX_MODEL is set back to an Opus model, re-add the fallbacks beta. costUsd prices models it doesn't know at Opus 5 rates, so the cap overcounts rather than undercounts.

In the code: backend/src/config/env.js REX_MODEL, backend/src/services/rexLead.js RATES, backend/src/services/rex.service.js runRexTurn.

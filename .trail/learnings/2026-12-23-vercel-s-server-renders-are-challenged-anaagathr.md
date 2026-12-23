---
title: "Vercel's server renders are challenged by Cloudflare by IP, not just user agent, so the sitemap and job pages need the API_SSR_KEY skip rule"
author: AnaagatHR
date: 2026-12-23
branch: trail/ssr-cloudflare-learning
cost: { minutes: 10, tokens: 313528 }
id: l-f90da413
scope: repo
status: active
replaces: l-74452293
src: agent
touches:
  - src/lib/api.ts
  - src/lib/siteContent.ts
  - src/app/sitemap.ts
---

## Decided
- The named user agent (`SSR_USER_AGENT`) stays: it gets past Cloudflare's challenge on www.recruitkr.com for HTTP-library agents. But on Vercel, production calls https://api.recruitkr.com/api/v1 (baked into the client bundle), and those calls are still challenged. After the fix deployed, /sitemap.xml still had 0 blog URLs, /jobs-sitemap.xml had 0 URLs, and blog pages fell back to a title made from the slug. From a home IP, even "node" gets 200 from api.recruitkr.com. So Cloudflare challenges Vercel's datacenter IPs.
- The real fix is the one `.env.example` describes: `API_SSR_KEY` set on Vercel (production) plus a Cloudflare WAF custom rule on api.recruitkr.com. The rule skips the challenge when header `X-RecruitKr-SSR` equals that key. If Cloudflare's free "Bot Fight Mode" is on, a WAF skip rule cannot bypass it, and it has to be turned off.

## Tried and ruled out
- The user agent alone: it works from a home IP and fails from Vercel.
- Pointing server renders at the Render backup (recruitkr-web.onrender.com, not behind the zone's rules): the first call after idle took 34 s (free plan cold start), too slow for the sitemap (60 s cap) and page renders.

## Watch out
- Check from outside: `curl -s https://www.recruitkr.com/sitemap.xml | grep -c /blog/` and `curl -s https://www.recruitkr.com/jobs-sitemap.xml | grep -c '<loc>'` should both be above 0. A blog page title in lower case (the slug) means its server render failed.

In the code: src/lib/api.ts (SSR_USER_AGENT, X-RecruitKr-SSR from API_SSR_KEY), src/lib/siteContent.ts, src/app/sitemap.ts, .env.example (API_SSR_KEY).

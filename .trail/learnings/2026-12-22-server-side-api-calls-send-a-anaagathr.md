---
title: "Server-side API calls send a named user agent, because Cloudflare challenges Node's own and the sitemap shipped with no blog posts"
author: AnaagatHR
date: 2026-12-22
branch: fix/ssr-user-agent
cost: { minutes: 11, tokens: 32994 }
id: l-74452293
scope: repo
status: active
src: agent
touches:
  - src/lib/api.ts
  - src/lib/siteContent.ts
  - src/app/sitemap.ts
---

## Decided
- `apiRequest` (on the server) and `getPublishedContent` send `User-Agent: RecruitKr-Web/1.0 (+https://www.recruitkr.com)` (`SSR_USER_AGENT` in src/lib/api.ts). Cloudflare in front of www.recruitkr.com answers the HTTP-library agents Node's fetch uses ("node", "undici", "axios", "node-fetch") with a 403 "Just a moment" challenge (`cf-mitigated: challenge`) on /api/blogposts, /api/v1/blogs and /api/v1/site-content. A named agent gets 200.
- Found on 2026-12-22: the live /sitemap.xml (origin, behind SEO Studio's Worker) had 0 blog URLs because `fetchBlogPosts` threw and the sitemap's catch dropped them. Blog pages also rendered on the server without their post. A local build against the live API with the fix listed 200 blog URLs.

## Tried and ruled out
- Relying on `API_SSR_KEY` alone: the sitemap was still empty with it in place, so either the key or its WAF skip rule doesn't cover these paths. The agent fix needs no Cloudflare change.

## Watch out
- If Cloudflare's bot rules get stricter, check `curl -A node https://www.recruitkr.com/api/blogposts` first: a 403 with `cf-mitigated: challenge` means server renders are being blocked again.
- /api/v1/jobs was not challenged for "node", so jobs looked fine while blogs and site content were not.

In the code: src/lib/api.ts (SSR_USER_AGENT, apiRequest), src/lib/siteContent.ts (getPublishedContent), src/app/sitemap.ts (blog routes catch).

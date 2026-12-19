---
title: "api.recruitkr.com switches to Render through a Cloudflare Worker, and only for requests that never reached the office server"
author: Recruitkr-server
date: 2026-12-19
branch: feat/api-failover-worker
cost: { minutes: 5, tokens: 43668 }
id: l-e9505801
scope: repo
status: active
src: agent
touches:
  - edge/api-failover/package.json
  - edge/api-failover/worker.js
  - edge/api-failover/worker.test.js
  - edge/api-failover/wrangler.toml
---

## Decided
On 2026-12-20 the user chose a Cloudflare Worker (free) over a Cloudflare Load Balancer (~$5/month) and over failover code in the website and app (needs a Play release, old app versions stay unprotected). Every request goes to the office tunnel first and is re-sent to Render only on 502 (tunnel up, container down), 521-523, 530 (tunnel down) or a network error. 504/524 and all other statuses pass through, because the request may have reached the office and a write must not run twice.

## Tried and ruled out
Retrying on any 5xx: the backend itself returns 503 when its task queue is busy, and a timeout may already have written.

## Watch out
- Render picks the service by Host, so the Worker drops the Host header before calling Render.
- Sessions survive a switch only if Render has the same JWT keys. A safe check with no secret: take an app=1 state from api.recruitkr.com and send it to Render's /api/v1/auth/google/callback with a fake code; a redirect to recruitkr://oauth means Render accepted the office signature.
- Deploying is separate from merging: wrangler deploy from edge/api-failover/ after wrangler login. Roll back by deleting the route in Cloudflare.

In the code: edge/api-failover/worker.js (CANT_REACH, STANDBY_ORIGIN), worker.test.js (node --test edge/api-failover/), wrangler.toml (route api.recruitkr.com/*).

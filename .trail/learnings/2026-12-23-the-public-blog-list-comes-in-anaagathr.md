---
title: "The public blog list comes in pages of 200 and the site reads every page as summaries, so old posts never drop out of /blog or the sitemap"
author: AnaagatHR
date: 2026-12-23
branch: fix/blog-list-all-posts
cost: { minutes: 4, tokens: 25560 }
id: l-d432fdd2
scope: repo
status: active
src: agent
touches:
  - backend/src/controllers/blog.controller.js
  - src/lib/blog.ts
---

## Decided
- `/api/blogposts` (and `/api/v1/blogs`) used to answer with `limit(200)`. With exactly 200 posts live, every new auto blog pushed the oldest out of /blog, related posts and the sitemap. It now takes `?page=&limit=` (limit at most 200), sorts on publishedAt, createdAt and then _id so no post lands on two pages, and returns `meta.total`/`meta.pages`.
- `?fields=summary` blanks `contentHtml` and `content`. 200 full posts were about 2.8 MB, and lists, related posts and the sitemap never show a body. The post page reads its own body through `/api/blogposts/:slug`.
- `fetchBlogPosts` reads page 1, then the remaining pages in parallel (at most 50), all as summaries, and keeps each _id once.

## Watch out
- A caller that sends neither page nor fields still gets the first 200 full posts, as before (the mobile app may rely on that). The site built against the old API still listed 200 posts, so the two can deploy in either order.

In the code: backend/src/controllers/blog.controller.js (listPublishedBlogPosts), src/lib/blog.ts (fetchBlogPosts, blogListPath). Tests: backend/tests/blogList.test.js.

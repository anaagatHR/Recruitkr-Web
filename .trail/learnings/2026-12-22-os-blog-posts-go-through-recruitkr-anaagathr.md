---
title: "OS blog posts go through recruitkr.com's own internal API; the site and the OS share recruitkr_os, and the old posts sat in anaagatDB"
author: AnaagatHR
date: 2026-12-22
branch: main
cost: { minutes: 33, tokens: 147112 }
id: l-478119ff
scope: repo
status: active
replaces: l-f8c74ffb
src: agent
touches:
  - backend/src/controllers/internalBlog.controller.js
  - backend/tests/internalBlog.test.js
  - backend/src/routes/internal.routes.js
  - src/app/api/revalidate/route.ts
---

## Decided
- On 2026-12-22 recruitkr.com/blog showed no posts while the Web Panel listed many as Published. Checked on the office server: os-api and web-backend both use `recruitkr_os` on the same Atlas cluster (web-backend logs `Database: recruitkr_os`; api.recruitkr.com tunnels to it). The real cause: `recruitkr_os.blogposts` was empty. The 247 old posts were in `anaagatDB.blogposts`, which the Web Panel reads (CRM_WEBSITE_DBS) but the site does not.
- Fixed on 2026-12-22 by copying `anaagatDB.blogposts` into `recruitkr_os.blogposts` (245 posts, same `_id`s, `status: published`, `publishedAt` from `publishDate`; 2 exact duplicates skipped, 10 colliding slugs got `-2` on the older copy). Script and inserted ids: ~/rk-migrations on the office server.
- Blog writes now go through the website: `app/services/website_blogs.py` calls `/api/v1/internal/blogs` on WEB_API_URL with `x-internal-secret` = RK_INTERNAL_SECRET (the candidate-chat secret). The site saves the post in its own database and asks Next to refresh /blog. Both Website Blogs (/api/blog) and Web Panel › Blog (crm_cms, entity "blog") use it; jobs, openings and team still use `_write_db`.
- Old OS-only posts stay where they are and are listed with `legacy: True` ("not on website") until a Head runs "Copy to website" (`POST /api/blog/copy-to-site`). The copy keeps live posts live with their old date and skips a slug already on the site (`ifSlugAbsent`), so it is safe to run twice. Editing or deleting an old post still works on its old copy.

## Tried and ruled out
- "The site reads another database": wrong. Never diagnose this again without checking `docker logs web-backend | grep Database:` on the office server.

## Watch out
- Needs the Recruitkr-Web change (internal blog routes) deployed first, and RK_INTERNAL_SECRET equal on both servers. If it's unset or different, saving a blog fails with a message naming RK_INTERNAL_SECRET; nothing is written anywhere.
- An immediate refresh needs SITE_REVALIDATE_URL and REVALIDATE_SECRET on the website backend. Without them, posts show within 10 minutes.
- Web Panel jobs, openings and team members go to `recruitkr_os`, which is what the site reads, so they are fine.
- The site's list API returns at most 200 posts (`.limit(200)` in blog.controller.js).

In the code: app/services/website_blogs.py, app/routers/blog_studio.py (posts, copy-to-site), app/routers/crm_cms.py (blog branches), frontend/blogs.js (not-on-website banner and copy button), frontend/app.js (cmsRender "not on website"); Recruitkr-Web backend/src/controllers/internalBlog.controller.js, backend/src/routes/internal.routes.js, src/app/api/revalidate/route.ts. Tests: tests/test_blog_studio.py; Recruitkr-Web backend/tests/internalBlog.test.js.

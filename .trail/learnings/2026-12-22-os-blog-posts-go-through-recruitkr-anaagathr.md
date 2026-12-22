---
title: "OS blog posts go through recruitkr.com's own internal API, because the live site never read the database the OS wrote them to"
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
- On 2026-12-22, after Website Blogs shipped, the user's screenshot showed the Web Panel listing many Published posts while api.recruitkr.com/api/blogposts returned 0 posts even unfiltered, and recruitkr.com/blog showed none of them. The OS wrote blogs to `recruitkr_os.blogposts` (crm_cms `_write_db`, CRM_WRITE_DB default), but the live site reads another database. Jobs and candidate chat work because they use the OS main database (`get_db()`), so the office server's MONGODB_DB is not `recruitkr_os`.
- Blog writes now go through the website: `app/services/website_blogs.py` calls `/api/v1/internal/blogs` on WEB_API_URL with `x-internal-secret` = RK_INTERNAL_SECRET (the candidate-chat secret). The site saves the post in its own database and asks Next to refresh /blog. Both Website Blogs (/api/blog) and Web Panel › Blog (crm_cms, entity "blog") use it; jobs, openings and team still use `_write_db`.
- Old OS-only posts stay where they are and are listed with `legacy: True` ("not on website") until a Head runs "Copy to website" (`POST /api/blog/copy-to-site`). The copy keeps live posts live with their old date and skips a slug already on the site (`ifSlugAbsent`), so it is safe to run twice. Editing or deleting an old post still works on its old copy.

## Tried and ruled out
- Asking for the database names from the office server: no SSH from this machine, and the user kept re-sending the request. The site's own API makes the name irrelevant.
- Writing blogs to the OS main database instead: it rests on guessing that the site reads MONGODB_DB, and it doesn't refresh the site's cached pages.

## Watch out
- Needs the Recruitkr-Web change (internal blog routes) deployed first, and RK_INTERNAL_SECRET equal on both servers. If it's unset or different, saving a blog fails with a message naming RK_INTERNAL_SECRET; nothing is written anywhere.
- An immediate refresh needs SITE_REVALIDATE_URL and REVALIDATE_SECRET on the website backend. Without them, posts show within 10 minutes.
- Web Panel jobs, openings and team members still go to `recruitkr_os` and probably have the same problem on the live site. Not checked.

In the code: app/services/website_blogs.py, app/routers/blog_studio.py (posts, copy-to-site), app/routers/crm_cms.py (blog branches), frontend/blogs.js (not-on-website banner and copy button), frontend/app.js (cmsRender "not on website"); Recruitkr-Web backend/src/controllers/internalBlog.controller.js, backend/src/routes/internal.routes.js, src/app/api/revalidate/route.ts. Tests: tests/test_blog_studio.py; Recruitkr-Web backend/tests/internalBlog.test.js.

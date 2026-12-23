/**
 * The public blog list (/api/blogposts): pages past the first 200 posts, summaries without the
 * post body, and the old one-call answer for callers that send neither.
 * The model is stubbed in memory; no database is needed. Run with: npm test
 */
import assert from 'node:assert/strict';
import { after, afterEach, describe, it } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);

const express = (await import('express')).default;
const mongoose = (await import('mongoose')).default;
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const { default: blogRoutes } = await import('../src/routes/blog.routes.js');
const { BlogPost } = await import('../src/models/BlogPost.js');

const POSTS = Array.from({ length: 450 }, (_, i) => ({
  _id: new mongoose.Types.ObjectId(),
  title: `Post ${i}`, slug: `post-${i}`, excerpt: 'e', status: 'published',
  contentHtml: `<p>Body ${i}</p>`, content: [`Body ${i}`], readingTime: '1 min read',
  publishedAt: new Date(Date.UTC(2026, 0, 1) + (450 - i) * 3600e3),
}));
const calls = [];
const original = { find: BlogPost.find, countDocuments: BlogPost.countDocuments };
BlogPost.find = () => {
  const c = { skipN: 0, limitN: Infinity };
  const q = {
    sort: () => q, skip: (n) => { c.skipN = n; return q; }, limit: (n) => { c.limitN = n; return q; },
    lean: () => q,
    then: (resolve, reject) => { calls.push(c); return Promise.resolve(POSTS.slice(c.skipN, c.skipN + c.limitN)).then(resolve, reject); },
  };
  return q;
};
BlogPost.countDocuments = async () => POSTS.length;

const app = express();
app.use('/api/blogposts', blogRoutes);
app.use(errorHandler);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/blogposts`;
after(() => { Object.assign(BlogPost, original); server.close(); server.closeAllConnections?.(); return mongoose.disconnect(); });
afterEach(() => { calls.length = 0; });
const get = (q) => fetch(`${base}${q}`).then((r) => r.json());

describe('public blog list', () => {
  it('without page or fields: the first 200, with their body, as before', async () => {
    const r = await get('?published=true');
    assert.equal(r.blogPosts.length, 200);
    assert.equal(r.blogPosts[0].contentHtml, '<p>Body 0</p>');
    assert.deepEqual([r.meta.total, r.meta.pages, r.meta.page], [450, 3, 1]);
  });

  it('pages reach every post, once', async () => {
    const pages = await Promise.all([1, 2, 3].map((p) => get(`?published=true&page=${p}&limit=200`)));
    const slugs = pages.flatMap((p) => p.blogPosts.map((b) => b.slug));
    assert.equal(slugs.length, 450);
    assert.equal(new Set(slugs).size, 450);
    assert.equal(pages[2].blogPosts.at(-1).slug, 'post-449');
  });

  it('summary leaves out the body', async () => {
    const r = await get('?published=true&fields=summary');
    assert.equal(r.blogPosts[0].contentHtml, '');
    assert.deepEqual(r.blogPosts[0].content, []);
    assert.equal(r.blogPosts[0].title, 'Post 0');
  });

  it('limit is capped at 200 and bad numbers fall back', async () => {
    await get('?limit=5000&page=abc');
    assert.deepEqual([calls[0].skipN, calls[0].limitN], [0, 200]);
    await get('?limit=0&page=-3');
    assert.deepEqual([calls[1].skipN, calls[1].limitN], [0, 1]);
  });
});

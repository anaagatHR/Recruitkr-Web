/**
 * Blog posts from the RecruitKr OS (/api/v1/internal/blogs): the shared-secret guard,
 * how a post from the OS is shaped for this site (status, publish date, slug, cover),
 * and that a live post keeps its address and first date on edit.
 * Models are stubbed in memory; no database is needed. Run with: npm test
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
process.env.RK_INTERNAL_SECRET = 'test-internal-secret-0123456789';

const express = (await import('express')).default;
const mongoose = (await import('mongoose')).default;
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const { default: internalRoutes } = await import('../src/routes/internal.routes.js');
const { fromOs, coverAsset } = await import('../src/controllers/internalBlog.controller.js');
const { BlogPost } = await import('../src/models/BlogPost.js');
const { User } = await import('../src/models/User.js');

const SECRET = process.env.RK_INTERNAL_SECRET;

const chain = (value) => {
  const c = { select: () => c, sort: () => c, limit: () => c, lean: () => c, exec: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) };
  return c;
};
const stubs = [];
const stub = (model, name, impl) => { stubs.push([model, name, model[name]]); model[name] = impl; };
afterEach(() => { while (stubs.length) { const [m, n, f] = stubs.pop(); m[n] = f; } });

const app = express();
app.use(express.json());
app.use('/api/v1/internal', internalRoutes);
app.use(errorHandler);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/v1/internal`;
after(() => { server.close(); server.closeAllConnections?.(); return mongoose.disconnect(); });
const call = (method, path, body, secret = SECRET) =>
  fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(secret ? { 'x-internal-secret': secret } : {}) },
    body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, json: await r.json() }));

/** An in-memory blogposts collection behind the model's statics. */
const memoryPosts = () => {
  const docs = [];
  stub(User, 'findOne', () => chain(null));
  stub(BlogPost, 'findOne', (q) => chain(docs.find((d) => d.slug === q.slug && (!q._id || String(d._id) !== String(q._id.$ne))) || null));
  stub(BlogPost, 'find', () => chain(docs.map((d) => ({ ...d }))));
  stub(BlogPost, 'create', async (data) => {
    const doc = new BlogPost(data);
    await doc.validate();
    docs.push(doc.toObject());
    return doc;
  });
  stub(BlogPost, 'findById', async (id) => {
    const d = docs.find((x) => String(x._id) === String(id));
    if (!d) return null;
    const doc = new BlogPost(d);
    doc.save = async () => { await doc.validate(); Object.assign(d, doc.toObject()); return doc; };
    return doc;
  });
  stub(BlogPost, 'deleteOne', async ({ _id }) => { docs.splice(docs.findIndex((x) => String(x._id) === String(_id)), 1); });
  return docs;
};

describe('internal blog routes: shared secret', () => {
  it('refuses a call without the secret', async () => {
    assert.equal((await call('GET', '/blogs', null, '')).status, 401);
    assert.equal((await call('GET', '/blogs', null, 'wrong-secret-wrong-secret')).status, 401);
  });
});

describe('a post from the OS', () => {
  it('is saved where the site reads it, live and dated', async () => {
    const docs = memoryPosts();
    const r = await call('POST', '/blogs', { title: 'Resume tips for freshers', status: 'Published',
      contentHtml: '<h2>Start</h2><p>Keep it to one page.</p>', excerpt: 'Short resume tips.', tags: ['resume'] });
    assert.equal(r.status, 201);
    assert.equal(docs.length, 1);
    assert.equal(docs[0].status, 'published');
    assert.ok(docs[0].publishedAt instanceof Date);
    assert.equal(docs[0].slug, 'resume-tips-for-freshers');
    assert.deepEqual(docs[0].content, ['Start', 'Keep it to one page.']);
    assert.equal(docs[0].readingTime, '1 min read');
    assert.equal(r.json.data.slug, 'resume-tips-for-freshers');
  });

  it('a draft has no publish date', async () => {
    const docs = memoryPosts();
    await call('POST', '/blogs', { title: 'A draft', status: 'Draft', contentHtml: '<p>x</p>' });
    assert.equal(docs[0].status, 'draft');
    assert.equal(docs[0].publishedAt, null);
    assert.equal(docs[0].excerpt, 'x');   // made from the text when none is sent
  });

  it('copying old posts twice adds nothing the second time', async () => {
    const docs = memoryPosts();
    const body = { title: 'Old post', slug: 'old-post', status: 'Published', contentHtml: '<p>x</p>', ifSlugAbsent: true };
    await call('POST', '/blogs', body);
    const again = await call('POST', '/blogs', body);
    assert.equal(again.json.existed, true);
    assert.equal(docs.length, 1);
  });

  it('a live post keeps its slug and first date when the title changes', async () => {
    const docs = memoryPosts();
    const made = await call('POST', '/blogs', { title: 'First title', status: 'Published', contentHtml: '<p>x</p>' });
    const first = docs[0].publishedAt.getTime();
    const id = made.json.data._id;
    const r = await call('PATCH', `/blogs/${id}`, { title: 'Second title', slug: 'second-title', status: 'Published', contentHtml: '<p>y</p>' });
    assert.equal(r.status, 200);
    assert.equal(docs[0].slug, 'first-title');
    assert.equal(docs[0].title, 'Second title');
    assert.equal(docs[0].publishedAt.getTime(), first);
  });

  it('deletes, and 404s an unknown id', async () => {
    const docs = memoryPosts();
    const made = await call('POST', '/blogs', { title: 'To go', contentHtml: '<p>x</p>' });
    assert.equal((await call('DELETE', `/blogs/${made.json.data._id}`)).status, 200);
    assert.equal(docs.length, 0);
    assert.equal((await call('DELETE', `/blogs/${new mongoose.Types.ObjectId()}`)).status, 404);
  });

  it('refuses a post with no title or no text, or a pasted image', async () => {
    memoryPosts();
    assert.equal((await call('POST', '/blogs', { title: '', contentHtml: '<p>x</p>' })).status, 400);
    assert.equal((await call('POST', '/blogs', { title: 'Title', contentHtml: ' ' })).status, 400);
    assert.equal((await call('POST', '/blogs', { title: 'Title', contentHtml: '<img src="data:image/png;base64,AA">' })).status, 400);
  });
});

describe('shaping', () => {
  it('a bare cover URL becomes the full asset the site keeps', () => {
    assert.deepEqual(coverAsset('https://ik.imagekit.io/x/recruitkr/blog/cover.png'),
      { url: 'https://ik.imagekit.io/x/recruitkr/blog/cover.png', fileId: 'https://ik.imagekit.io/x/recruitkr/blog/cover.png',
        name: 'cover.png', size: 1, type: 'image/png' });
    assert.equal(coverAsset('http://insecure.example/a.jpg'), null);
    assert.equal(coverAsset(''), null);
  });

  it('an edit that sends only the status keeps the rest', () => {
    const out = fromOs({ status: 'Draft' }, { title: 'T', contentHtml: '<p>x</p>', status: 'published', slug: 't' });
    assert.deepEqual(Object.keys(out).sort(), ['publishedAt', 'status']);
    assert.equal(out.publishedAt, null);
  });
});

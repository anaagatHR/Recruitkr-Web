import { StatusCodes } from 'http-status-codes';
import mongoose from 'mongoose';

import { BlogPost } from '../models/BlogPost.js';
import { findTeamUserId } from '../services/teamChat.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

import { ensureUniqueSlug, htmlToParagraphs, serializeBlogPost, toSlug } from './blog.controller.js';
import { revalidateSite } from './siteContent.controller.js';

/*
 * Blog posts written in the RecruitKr OS (Website Blogs, Web Panel › Blog), sent here
 * server to server with the shared secret, so they land in this site's own database:
 * the one /api/blogposts reads. Before this, the OS wrote straight into a database
 * the site never read, and its posts never showed on recruitkr.com/blog.
 *
 * Unlike the site's own admin routes, images need not come through the site's blog
 * uploader: the OS uploads covers and body images to its own ImageKit folder.
 */

// Stand-in author when the site has no team account yet; authorId is required.
const OS_AUTHOR_ID = '000000000000000000000000';
const MAX_HTML = 200000;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const plain = (html) =>
  htmlToParagraphs(html)
    .join(' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const readingTime = (html) => `${Math.max(1, Math.ceil(plain(html).split(' ').filter(Boolean).length / 200))} min read`;

/** A cover the site's normalizeImageAsset keeps: {url, fileId, name, size > 0, type}. */
export const coverAsset = (value) => {
  const raw = value && typeof value === 'object' ? value : { url: value };
  const url = text(raw.url, 2000);
  if (!/^https:\/\//i.test(url)) return null;
  const name = text(raw.name, 255) || decodeURIComponent(url.split('/').pop().split('?')[0] || 'cover.jpg') || 'cover.jpg';
  const size = Number(raw.size);
  return {
    url,
    fileId: text(raw.fileId, 255) || url,
    name,
    size: Number.isFinite(size) && size > 0 ? Math.round(size) : 1,
    type: text(raw.type, 120) || (/\.png($|\?)/i.test(url) ? 'image/png' : /\.webp($|\?)/i.test(url) ? 'image/webp' : 'image/jpeg'),
  };
};

/**
 * The fields of a post from what the OS sent. `existing` (on edit) keeps what isn't
 * sent; a live post keeps its slug and first publish date, since links and Google
 * already point at it.
 */
export const fromOs = (body = {}, existing = null) => {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (has('title') || !existing) {
    out.title = text(body.title, 180);
    if (out.title.length < 2) throw new ApiError(StatusCodes.BAD_REQUEST, 'A title is required');
  }
  if (has('contentHtml') || !existing) {
    const html = typeof body.contentHtml === 'string' ? body.contentHtml.trim() : '';
    if (!html) throw new ApiError(StatusCodes.BAD_REQUEST, 'The blog has no text');
    if (html.length > MAX_HTML) throw new ApiError(StatusCodes.BAD_REQUEST, 'The blog is too long');
    if (/<img[^>]+src=["']data:/i.test(html)) {
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Upload images instead of pasting them into the text');
    }
    out.contentHtml = html;
    out.content = htmlToParagraphs(html);
    out.readingTime = readingTime(html);
  }
  const html = out.contentHtml ?? existing?.contentHtml ?? '';
  if (has('excerpt') || !existing) {
    out.excerpt = text(body.excerpt, 320) || plain(html).slice(0, 220) || out.title || existing?.title;
  }
  if (has('authorName')) out.authorName = text(body.authorName, 120) || 'RecruitKr Editorial';
  if (has('tags')) out.tags = (Array.isArray(body.tags) ? body.tags : []).map((t) => text(t, 40)).filter(Boolean).slice(0, 10);
  if (has('category') && text(body.category, 40) && !has('tags')) out.tags = [text(body.category, 40)];
  if (has('coverImage')) out.coverImage = body.coverImage ? coverAsset(body.coverImage) : null;

  const wasLive = existing?.status === 'published' || existing?.isPublished === true || existing?.status === 'Published';
  if (has('status') || !existing) {
    const live = String(body.status || '').toLowerCase() === 'published';
    out.status = live ? 'published' : 'draft';
    out.publishedAt = live
      ? (wasLive && existing?.publishedAt) || (body.publishedAt ? new Date(body.publishedAt) : new Date())
      : null;
    if (Number.isNaN(out.publishedAt?.getTime?.())) out.publishedAt = new Date();
  }
  const slugWanted = text(body.slug, 160) || out.title;
  if (!existing) out.slugBase = toSlug(slugWanted || 'post') || 'post';
  else if (!(wasLive && existing.slug) && has('slug')) out.slugBase = toSlug(slugWanted || existing.title || 'post') || 'post';
  return out;
};

const loadPost = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(StatusCodes.NOT_FOUND, 'Blog post not found');
  const post = await BlogPost.findById(id);
  if (!post) throw new ApiError(StatusCodes.NOT_FOUND, 'Blog post not found');
  return post;
};

/** Every post, drafts too, for the OS lists. */
export const listOsBlogPosts = asyncHandler(async (_req, res) => {
  const posts = await BlogPost.find().sort({ createdAt: -1 }).limit(1000).lean();
  res.json({ success: true, blogPosts: posts.map(serializeBlogPost), meta: { count: posts.length } });
});

/**
 * Create a post. With `ifSlugAbsent: true` (copying the OS's old posts over), a post
 * whose slug is already here is left as it is and returned with `existed: true`, so
 * running the copy twice adds nothing.
 */
export const createOsBlogPost = asyncHandler(async (req, res) => {
  const fields = fromOs(req.body);
  const { slugBase, ...data } = fields;
  if (req.body?.ifSlugAbsent) {
    const already = await BlogPost.findOne({ slug: slugBase }).lean();
    if (already) return res.json({ success: true, existed: true, data: serializeBlogPost(already) });
  }
  data.slug = await ensureUniqueSlug(slugBase);
  data.authorId = (await findTeamUserId()) || OS_AUTHOR_ID;
  const post = await BlogPost.create(data);
  console.info('[internal:blog:create]', { id: post.id, slug: post.slug, status: post.status });
  if (post.status === 'published') await revalidateSite();
  return res.status(StatusCodes.CREATED).json({ success: true, data: serializeBlogPost(post) });
});

export const updateOsBlogPost = asyncHandler(async (req, res) => {
  const post = await loadPost(req.params.blogId);
  const { slugBase, ...data } = fromOs(req.body, post.toObject());
  if (slugBase) data.slug = await ensureUniqueSlug(slugBase, post._id);
  const wasLive = post.status === 'published';
  Object.assign(post, data);
  await post.save();
  console.info('[internal:blog:update]', { id: post.id, slug: post.slug, status: post.status });
  if (wasLive || post.status === 'published') await revalidateSite();
  res.json({ success: true, data: serializeBlogPost(post) });
});

export const deleteOsBlogPost = asyncHandler(async (req, res) => {
  const post = await loadPost(req.params.blogId);
  await BlogPost.deleteOne({ _id: post._id });
  console.info('[internal:blog:delete]', { id: post.id, slug: post.slug });
  if (post.status === 'published') await revalidateSite();
  res.json({ success: true, message: 'Blog post deleted' });
});

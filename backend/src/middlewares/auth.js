import { StatusCodes } from 'http-status-codes';

import { allowedOrigins } from '../config/origins.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../utils/jwt.js';

const ACCESS_TOKEN_COOKIE_KEYS = ['accessToken', 'token', 'authToken'];

// Per-request auth tracing is useful in development but in production it floods
// logs with user IDs and request paths (activity/PII disclosure). Gate it.
const isDev = process.env.NODE_ENV !== 'production';
const authDebug = (...args) => {
  if (isDev) console.info(...args);
};

const getBearerToken = (req) => {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }

  return null;
};

const getQueryToken = (req) => {
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }

  if (typeof req.query?.accessToken === 'string' && req.query.accessToken.trim()) {
    return req.query.accessToken.trim();
  }

  return null;
};

const getCookieToken = (req) => {
  for (const key of ACCESS_TOKEN_COOKIE_KEYS) {
    const value = req.cookies?.[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return null;
};

const resolveAccessToken = (req, { allowQueryToken = false } = {}) => {
  const bearerToken = getBearerToken(req);
  if (bearerToken) {
    return { token: bearerToken, source: 'authorization-header' };
  }

  if (allowQueryToken) {
    const queryToken = getQueryToken(req);
    if (queryToken) {
      return { token: queryToken, source: 'query-token' };
    }
  }

  const cookieToken = getCookieToken(req);
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }

  return { token: null, source: 'missing' };
};

const authenticateRequest = async (req, { allowQueryToken = false, context = 'api' } = {}) => {
  const { token, source } = resolveAccessToken(req, { allowQueryToken });

  authDebug(`[auth] ${context} token source=${source} path=${req.originalUrl}`);
  if (!token) {
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Missing authentication token');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (error) {
    console.warn(`[auth] ${context} token verification failed source=${source} path=${req.originalUrl}`, {
      error: error instanceof Error ? error.message : error,
    });
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid or expired token');
  }

  const user = await User.findById(payload.sub).select('_id role passwordChangedAt deletedAt isTeamAccount');

  // A deleted account's token must die with it, even one issued in the same second.
  if (!user || user.deletedAt || user.isTeamAccount) {
    console.warn(`[auth] ${context} token subject not found source=${source} subject=${payload.sub}`);
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid token subject');
  }

  if (
    user.passwordChangedAt &&
    payload.iat &&
    payload.iat * 1000 < new Date(user.passwordChangedAt).getTime() - 1000
  ) {
    console.warn(`[auth] ${context} token invalidated by password change userId=${user.id}`);
    throw new ApiError(StatusCodes.UNAUTHORIZED, 'Token expired due to password change');
  }

  req.user = { id: user.id, role: user.role };
  req.auth = { tokenSource: source };
  authDebug(`[auth] ${context} authenticated userId=${user.id} role=${user.role} source=${source}`);
};

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const originOf = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

/**
 * CSRF guard (audit P1-6). Auth cookies are SameSite=None in production, so a
 * third-party page can make the browser send them — and a multipart form POST
 * needs no CORS preflight. A cookie-authenticated write must therefore come
 * from one of our own origins (Origin header, or Referer when Origin is
 * absent). Bearer-token clients (mobile, current web) are not affected: a
 * cross-site page cannot attach an Authorization header.
 */
export const isTrustedCookieWrite = (req, origins = allowedOrigins) => {
  if (SAFE_METHODS.has(req.method)) return true;
  const source = originOf(req.get('origin')) || originOf(req.get('referer'));
  return Boolean(source) && origins.has(source);
};

export const requireAuth = async (req, _res, next) => {
  try {
    await authenticateRequest(req, { allowQueryToken: false, context: 'api' });
    if (req.auth.tokenSource === 'cookie' && !isTrustedCookieWrite(req)) {
      console.warn(`[auth] cross-site cookie write blocked path=${req.originalUrl} origin=${req.get('origin') || 'none'}`);
      throw new ApiError(StatusCodes.FORBIDDEN, 'This request was blocked for your security. Please retry from RecruitKr.', null, {
        code: 'CSRF_ORIGIN_REJECTED',
      });
    }
    next();
  } catch (error) {
    next(
      error instanceof ApiError
        ? error
        : new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid or expired token'),
    );
  }
};

export const requireStreamAuth = async (req, _res, next) => {
  try {
    await authenticateRequest(req, { allowQueryToken: true, context: 'sse' });
    next();
  } catch (error) {
    next(
      error instanceof ApiError
        ? error
        : new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid or expired token'),
    );
  }
};

export const requireRole = (...allowedRoles) => (req, _res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    console.warn(
      `[auth] role rejected userId=${req.user?.id || 'anonymous'} role=${req.user?.role || 'none'} allowed=${allowedRoles.join(',')}`,
    );
    return next(new ApiError(StatusCodes.FORBIDDEN, 'Forbidden'));
  }
  return next();
};


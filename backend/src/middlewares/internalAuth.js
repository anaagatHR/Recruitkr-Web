import crypto from 'node:crypto';

import { StatusCodes } from 'http-status-codes';

import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

/** Timing-safe compare (hashing first so different lengths leak nothing). */
export const secretsMatch = (provided, expected) =>
  typeof provided === 'string' &&
  provided.length > 0 &&
  typeof expected === 'string' &&
  expected.length > 0 &&
  crypto.timingSafeEqual(digest(provided), digest(expected));

/**
 * Guard for server-to-server routes called by the RecruitKr OS. The shared
 * secret comes in `x-internal-secret`. Unset secret = the feature is off (503).
 */
export const requireInternalSecret = (req, _res, next) => {
  const expected = env.RK_INTERNAL_SECRET;
  if (!expected) {
    return next(new ApiError(StatusCodes.SERVICE_UNAVAILABLE, 'Internal API is not configured'));
  }
  if (!secretsMatch(req.get('x-internal-secret'), expected)) {
    console.warn(`[internal] rejected request path=${req.originalUrl}`);
    return next(new ApiError(StatusCodes.UNAUTHORIZED, 'Unauthorized'));
  }
  return next();
};

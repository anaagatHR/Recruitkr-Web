import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const emptyToUndefined = (value) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

const envValue = (...keys) => {
  for (const key of keys) {
    const value = emptyToUndefined(process.env[key]);
    if (value !== undefined) {
      return value;
    }
  }

  return undefined;
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1),
  CORS_ORIGIN: z
    .string()
    .min(1)
    .default(
      'http://localhost:3000,http://localhost:3001,http://localhost:5173,http://localhost:8080',
    ),
  JWT_ACCESS_SECRET: z.preprocess(
    () => envValue('JWT_ACCESS_SECRET', 'ACCESS_TOKEN_SECRET', 'JWT_SECRET'),
    z.string().min(32),
  ),
  JWT_REFRESH_SECRET: z.preprocess(
    () => envValue('JWT_REFRESH_SECRET', 'REFRESH_TOKEN_SECRET', 'JWT_SECRET'),
    z.string().min(32),
  ),
  JWT_ACCESS_EXPIRES: z.string().default('15m'),
  JWT_REFRESH_EXPIRES: z.string().default('30d'),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(2000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  CONTACT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  // Per candidate: applications per hour, profile writes per 15 minutes.
  APPLY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  PROFILE_WRITE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  BCRYPT_OR_ARGON2_PEPPER: z.string().min(16),
  OPENAI_API_KEY: z.preprocess(emptyToUndefined, z.string().min(20).optional()),
  OPENAI_MODEL: z.string().min(3).default('gpt-4o-mini'),
  // Rex, the website chat assistant. No key = Rex falls back to the contact links.
  ANTHROPIC_API_KEY: z.preprocess(emptyToUndefined, z.string().min(20).optional()),
  REX_MODEL: z.string().min(3).default('claude-haiku-5-5'),
  REX_MONTHLY_BUDGET_USD: z.coerce.number().positive().default(50),
  // Stops one bad day (a bot, a loop) from spending the whole month's budget.
  REX_DAILY_BUDGET_USD: z.coerce.number().positive().default(5),
  IMAGEKIT_PUBLIC_KEY: z.string().min(10),
  IMAGEKIT_PRIVATE_KEY: z.string().min(10),
  IMAGEKIT_URL_ENDPOINT: z.string().url(),
  GOOGLE_OAUTH_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(10).optional()),
  GOOGLE_OAUTH_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().min(10).optional()),
  GOOGLE_OAUTH_REDIRECT_URI: z.preprocess(emptyToUndefined, z.string().url().optional()),
  // Candidate resumes are copied to a Google Drive folder (personal Gmail, OAuth).
  // Client id/secret fall back to the sign-in client above; the refresh token and
  // folder id come from `node scripts/googleDriveSetup.js`. All unset = copy off.
  GOOGLE_DRIVE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(10).optional()),
  GOOGLE_DRIVE_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().min(10).optional()),
  GOOGLE_DRIVE_REFRESH_TOKEN: z.preprocess(emptyToUndefined, z.string().min(10).optional()),
  GOOGLE_DRIVE_RESUME_FOLDER_ID: z.preprocess(emptyToUndefined, z.string().min(5).optional()),

  // Apache Solr is optional. When SOLR_URL is unset the job search falls back to
  // a cached MongoDB query, so the app keeps working without a Solr server.
  SOLR_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  SOLR_JOBS_CORE: z.string().trim().min(1).default('jobs'),
  SOLR_CANDIDATES_CORE: z.string().trim().min(1).default('candidates'),
  SOLR_TIMEOUT_MS: z.coerce.number().int().positive().default(4000),

  FRONTEND_URL: z.preprocess(
    () => envValue('FRONTEND_URL', 'CLIENT_URL'),
    z.string().url().default('http://localhost:3000'),
  ),
  BACKEND_PUBLIC_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  PASSWORD_RESET_EXPIRES_MIN: z.coerce.number().int().positive().default(30),
  BREVO_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
  BREVO_SMTP_KEY: z.preprocess(emptyToUndefined, z.string().min(10).optional()),

  // Cloudflare Turnstile (free CAPTCHA) for the public contact form. Optional:
  // without a secret the form still works, protected by the honeypot field
  // and the per-IP rate limit only.
  TURNSTILE_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().min(10).optional()),

  // Site Studio (no-code editor). All optional: without them the editor can
  // still save and publish, but has no live draft preview (preview secret) and
  // published changes reach the site on its 5-minute refresh instead of at once
  // (revalidate URL + secret, shared with the Next.js site).
  STUDIO_PREVIEW_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
  SITE_REVALIDATE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  REVALIDATE_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  // Site Studio opens with this PIN (6-12 digits). Keep it only here, never in code.
  STUDIO_PIN: z.preprocess(emptyToUndefined, z.string().regex(/^\d{6,12}$/).optional()),
  // Profile-completion gate on POST /jobs/apply (audit P0-3). Off unless set to
  // "true"/"1" so it can be enabled per environment: staging first, then prod.
  // Candidate <-> RecruitKr team chat (mobile app), answered from the OS Chat
  // page. The team account is created on first use with this email.
  // RK_INTERNAL_SECRET is shared with the OS: unset = the /internal routes
  // answer 503 and the OS webhooks are skipped.
  TEAM_CHAT_EMAIL: z.preprocess(
    emptyToUndefined,
    z.string().email().default('team-chat@recruitkr.com'),
  ),
  OS_API_URL: z.preprocess(emptyToUndefined, z.string().url().default('https://os-api.recruitkr.com')),
  RK_INTERNAL_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  FEATURE_APPLY_GATE: z.preprocess(
    (value) => ['true', '1', 'yes'].includes(String(emptyToUndefined(value) ?? '').toLowerCase()),
    z.boolean(),
  ),
  // The public board lists only the OS `jobs` collection, so its count matches
  // the OS Job Openings page. "true" also lists the legacy `openings` docs and
  // client-posted `jobrequirements`, as before.
  PUBLIC_BOARD_LEGACY_SOURCES: z.preprocess(
    (value) => ['true', '1', 'yes'].includes(String(emptyToUndefined(value) ?? '').toLowerCase()),
    z.boolean(),
  ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

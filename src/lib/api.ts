import { clearSession, getSession, updateSessionTokens } from "@/lib/auth";
import {
  API_MISCONFIGURED_MESSAGE,
  buildApiError,
  DEFAULT_API_ERROR_MESSAGE,
  getFriendlyApiMessage,
  isAbortError,
  SERVER_API_ERROR_MESSAGE,
} from "@/lib/apiError";

const trimTrailingSlash = (value: string) => value.replace(/\/$/, "");

const API_TIMEOUT_MS = 15000;
const RETRY_BASE_MS = 500;
const RETRY_CAP_MS = 4000;
const DEFAULT_RETRIES = 2;
// Only safe methods are ever retried automatically. A POST/PATCH/PUT/DELETE that
// timed out may already have been applied server-side; resending it blindly is
// how one click became three applications (audit P0-5). Writes that need to be
// retry-safe send an Idempotency-Key and let the user (not the client) retry.
const RETRYABLE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Full jitter (AWS Architecture Blog, "Exponential Backoff And Jitter"):
// random(0, min(cap, base * 2^attempt)) so a fleet of clients never retries in lockstep.
const retryDelay = (attempt: number) => Math.random() * Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** attempt);

const resolveApiBase = (): string => {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();

  // Browser: use same-origin /api/v1 so Next.js rewrites proxy to the backend.
  // Direct cross-origin calls (e.g. localhost:3000 -> localhost:5000) fail when
  // CORS_ORIGIN on the backend does not include the frontend origin.
  if (typeof window !== "undefined") {
    const sameOriginBase = `${window.location.origin}/api/v1`;

    if (!configured) {
      return sameOriginBase;
    }

    try {
      const configuredOrigin = new URL(configured).origin;
      if (configuredOrigin !== window.location.origin) {
        return sameOriginBase;
      }
    } catch {
      return sameOriginBase;
    }

    return trimTrailingSlash(configured);
  }

  // Server (SSR): talk to the backend directly. Default to 127.0.0.1 (IPv4) so
  // SSR does not hit the Windows "localhost -> ::1" ECONNREFUSED failure mode.
  return trimTrailingSlash(configured || "http://127.0.0.1:5000/api/v1");
};

export const SSR_USER_AGENT = "RecruitKr-Web/1.0 (+https://www.recruitkr.com)";
const API_BASE = resolveApiBase();
// Rex and the public forms call the backend directly, not through the same-origin rewrite: the backend's
// per-IP rate limits then see the visitor's IP instead of Vercel's shared one, and a slow reply is not cut
// off at the rewrite's 30 s. Needs the site's origin in the backend's CORS_ORIGIN (a preview's is not).
export const DIRECT_API_BASE = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, "") || API_BASE;
const API_ROOT = API_BASE.replace(/\/api\/v\d+$/, "").replace(/\/$/, "");
const IS_SAME_ORIGIN_PROD_API =
  process.env.NODE_ENV !== "development" &&
  typeof window !== "undefined" &&
  API_BASE === `${window.location.origin}/api/v1`;

type ApiErrorPayload = {
  message?: string;
  error?: {
    message?: string;
  };
  details?: Array<{
    path?: Array<string | number>;
    message?: string;
  }>;
};

type RetryReason = "network" | "timeout" | "server";

type ApiRetryContext = {
  attempt: number;
  maxAttempts: number;
  reason: RetryReason;
};

type ApiOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean;
  retryOn401?: boolean;
  timeoutMs?: number;
  /** Ignored (forced to 0) for non-idempotent methods. */
  retries?: number;
  onRetry?: (context: ApiRetryContext) => void;
  /** Cancels the request (e.g. a superseded query); an aborted request is never retried. */
  signal?: AbortSignal;
  /** fetch cache mode. On the server "no-store" also keeps the response out of Next's Data Cache. */
  cache?: RequestCache;
};

type ApiHelperOptions = boolean | Omit<ApiOptions, "method" | "body">;

type ParsedResponse<T> = {
  contentType: string;
  json: (T & ApiErrorPayload) | null;
  text: string | null;
};

const normalizeHelperOptions = (options?: ApiHelperOptions): Omit<ApiOptions, "method" | "body"> => {
  if (typeof options === "boolean") {
    return { auth: options };
  }

  return options || {};
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fetchWithTimeout = async (
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = API_TIMEOUT_MS,
  signal?: AbortSignal,
) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortFromCaller);
  }
};

const parseResponse = async <T>(res: Response): Promise<ParsedResponse<T>> => {
  const contentType = res.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try {
      const json = (await res.json()) as T & ApiErrorPayload;
      return { contentType, json, text: null };
    } catch {
      return { contentType, json: null, text: null };
    }
  }

  try {
    const text = await res.text();
    const trimmed = text.trim();

    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const json = JSON.parse(trimmed) as T & ApiErrorPayload;
        return { contentType, json, text };
      } catch {
        return { contentType, json: null, text };
      }
    }

    return { contentType, json: null, text };
  } catch {
    return { contentType, json: null, text: null };
  }
};

const isHtmlResponse = (contentType: string, text: string | null) =>
  contentType.includes("text/html") || Boolean(text && /<!doctype html>/i.test(text));

const logProbableDeploymentHint = (url: string) => {
  if (!IS_SAME_ORIGIN_PROD_API) return;

  console.warn("[api] probable deployment issue", {
    url,
    hint: "Frontend is using the same-origin /api/v1 proxy. Set NEXT_PUBLIC_API_URL to the backend /api/v1 URL for Next.js rewrites, or allow the frontend origin in backend CORS_ORIGIN for direct calls.",
  });
};

const buildRetryableServerMessage = (json: ApiErrorPayload | null) =>
  json?.message || json?.error?.message || null;

const performTokenRefresh = async (): Promise<string | null> => {
  const session = getSession();

  try {
    const res = await fetchWithTimeout(
      `${API_BASE}/auth/refresh`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        // Send the stored refresh token when we have one, but still attempt the
        // refresh using only the httpOnly cookie when localStorage has none.
        body: JSON.stringify(session?.refreshToken ? { refreshToken: session.refreshToken } : {}),
      },
      API_TIMEOUT_MS,
    );

    const parsed = await parseResponse<{ success?: boolean; data?: { accessToken?: string; refreshToken?: string } }>(res);
    if (!res.ok || !parsed.json?.success || !parsed.json.data?.accessToken) {
      // A definitive rejection (400/401/403, or an explicit success:false) means
      // the refresh token itself is invalid/expired — the session is dead. Clear
      // it so the app returns to a logged-out state and the user can sign in
      // again, instead of being stuck behind an unusable token. We deliberately
      // do NOT clear on network/timeout errors (handled in catch) since those
      // are transient.
      if (res.status === 400 || res.status === 401 || res.status === 403 || parsed.json?.success === false) {
        clearSession();
      }
      return null;
    }

    updateSessionTokens(parsed.json.data.accessToken, parsed.json.data.refreshToken);
    return parsed.json.data.accessToken;
  } catch (error) {
    // Network/timeout — keep the session; the next request can retry.
    console.error("API ERROR:", error instanceof Error ? error.message : error, `${API_BASE}/auth/refresh`);
    return null;
  }
};

// Single-flight refresh: many dashboard requests fire at once, so a shared
// promise prevents concurrent refreshes from rotating each other's tokens.
let inFlightRefresh: Promise<string | null> | null = null;

const refreshAccessToken = (): Promise<string | null> => {
  if (!inFlightRefresh) {
    inFlightRefresh = performTokenRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }

  return inFlightRefresh;
};

// A single shape (rather than a discriminated union) because the project runs
// with `strictNullChecks: false`, under which union discriminants widen to
// `boolean` and `if (!result.ok)` fails to narrow. Optional fields are only set
// on the matching outcome; `ok` tells the caller which fields are populated.
type RetryableResult<T> = {
  ok: boolean;
  response?: T;
  error?: unknown;
  reason?: RetryReason;
  url?: string;
  attempt: number;
  maxAttempts: number;
};

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  timeoutMs: number,
  retries = DEFAULT_RETRIES,
  onRetry?: (context: ApiRetryContext) => void,
  signal?: AbortSignal,
): Promise<RetryableResult<Response>> {
  const maxAttempts = retries + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, options, timeoutMs, signal);

      if (response.status >= 500) {
        if (attempt <= retries) {
          onRetry?.({ attempt, maxAttempts, reason: "server" });
          await sleep(retryDelay(attempt));
          continue;
        }

        return { ok: true, response, attempt, maxAttempts };
      }

      return { ok: true, response, attempt, maxAttempts };
    } catch (error) {
      // The caller cancelled: surface the AbortError untouched, never retry it.
      if (signal?.aborted) throw error;
      const reason: RetryReason = isAbortError(error) ? "timeout" : "network";

      if (attempt <= retries) {
        onRetry?.({ attempt, maxAttempts, reason });
        console.error("API ERROR:", error instanceof Error ? error.message : error, url);
        await sleep(retryDelay(attempt));
        continue;
      }

      console.error("API ERROR:", error instanceof Error ? error.message : error, url);
      return { ok: false, error, reason, url, attempt, maxAttempts };
    }
  }

  return {
    ok: false,
    error: new Error("Request retry state exhausted"),
    reason: "network",
    url,
    attempt: retries + 1,
    maxAttempts: retries + 1,
  };
}

export const apiRequest = async <T>(path: string, options: ApiOptions = {}): Promise<T> => {
  const {
    method = "GET",
    body,
    headers = {},
    auth = false,
    retryOn401 = true,
    timeoutMs = API_TIMEOUT_MS,
    retries: requestedRetries = DEFAULT_RETRIES,
    onRetry,
    signal,
    cache,
  } = options;
  const retries = RETRYABLE_METHODS.has(method) ? requestedRetries : 0;

  const session = getSession();
  const authHeader = auth && session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {};
  // Server renders on Vercel are challenged by Cloudflare's bot protection in
  // front of the API. A Cloudflare WAF rule that skips the challenge when this
  // header carries the shared secret lets them through. Server-only env var.
  const ssrKey = typeof window === "undefined" ? process.env.API_SSR_KEY?.trim() : undefined;
  // Cloudflare challenges the HTTP-library user agents Node's fetch sends ("node", "undici"),
  // so server renders and the sitemap got a "Just a moment" page instead of the blog list:
  // the sitemap shipped without a single post. A named agent passes.
  const ssrAgent = typeof window === "undefined" ? { "User-Agent": SSR_USER_AGENT } : {};
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const isAbsoluteApiPath = path.startsWith("/api/");
  const url = /^https?:\/\//.test(path) ? path : isAbsoluteApiPath ? `${API_ROOT}${path}` : `${API_BASE}${path}`;

  const retryResult = await fetchWithRetry(
    url,
    {
      method,
      credentials: "include",
      headers: {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...authHeader,
        ...ssrAgent,
        ...(ssrKey ? { "X-RecruitKr-SSR": ssrKey } : {}),
        ...headers,
      },
      body: body ? (isFormData ? (body as FormData) : JSON.stringify(body)) : undefined,
      ...(cache ? { cache } : {}),
    },
    timeoutMs,
    retries,
    onRetry,
    signal,
  );

  if (!retryResult.ok) {
    logProbableDeploymentHint(url);
    throw buildApiError({
      context: retryResult.reason === "timeout" ? "request timed out after retries" : "request failed after retries",
      method,
      url,
      error: retryResult.error,
      timeout: retryResult.reason === "timeout",
      fallbackMessage: SERVER_API_ERROR_MESSAGE,
    });
  }

  const res = retryResult.response;

  if (res.status === 401 && auth && retryOn401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiRequest<T>(path, {
        ...options,
        headers: {
          ...headers,
          Authorization: `Bearer ${newToken}`,
        },
        retryOn401: false,
        retries,
      });
    }
  }

  const parsed = await parseResponse<T>(res);

  if (isHtmlResponse(parsed.contentType, parsed.text)) {
    logProbableDeploymentHint(url);
    console.error("API ERROR: received HTML instead of API JSON — check NEXT_PUBLIC_API_URL or backend routing", url);
    throw buildApiError({
      context: "request received HTML instead of API JSON",
      method,
      url,
      status: res.status,
      payload: { contentType: parsed.contentType },
      fallbackMessage: API_MISCONFIGURED_MESSAGE,
    });
  }

  if (!res.ok) {
    const detailsMessage = parsed.json?.details
      ?.map((detail) => {
        const detailPath = detail.path?.length ? `${detail.path.join(".")}: ` : "";
        return `${detailPath}${detail.message || "Invalid value"}`;
      })
      .filter(Boolean)
      .join("; ");
    const serverMessage = detailsMessage || buildRetryableServerMessage(parsed.json) || null;

    console.error("API ERROR:", serverMessage || `HTTP ${res.status}`, url);
    throw buildApiError({
      context: "request returned an error response",
      method,
      url,
      status: res.status,
      serverMessage,
      payload: parsed.json ?? parsed.text ?? null,
      fallbackMessage:
        res.status >= 500
          ? SERVER_API_ERROR_MESSAGE
          : getFriendlyApiMessage(res.status, null, DEFAULT_API_ERROR_MESSAGE),
    });
  }

  return parsed.json as T;
};

export const apiGet = <T>(path: string, options?: ApiHelperOptions) =>
  apiRequest<T>(path, { method: "GET", ...normalizeHelperOptions(options) });

export const apiPost = <T>(path: string, body?: unknown, options?: ApiHelperOptions) =>
  apiRequest<T>(path, { method: "POST", body, ...normalizeHelperOptions(options) });

export const apiPatch = <T>(path: string, body?: unknown, options?: ApiHelperOptions) =>
  apiRequest<T>(path, { method: "PATCH", body, ...normalizeHelperOptions(options) });

export const apiPut = <T>(path: string, body?: unknown, options?: ApiHelperOptions) =>
  apiRequest<T>(path, { method: "PUT", body, ...normalizeHelperOptions(options) });

export const apiDelete = <T>(path: string, options?: ApiHelperOptions) =>
  apiRequest<T>(path, { method: "DELETE", ...normalizeHelperOptions(options) });

export const createSseUrl = (path: string, accessToken?: string | null) => {
  const session = getSession();
  const token = accessToken || session?.accessToken;
  if (!token) {
    throw new Error("Not authenticated");
  }

  const separator = path.includes("?") ? "&" : "?";
  const url = path.startsWith("/api/") ? `${API_ROOT}${path}` : `${API_BASE}${path}`;
  return `${url}${separator}token=${encodeURIComponent(token)}`;
};

export const checkApiHealth = async () => {
  try {
    return await apiGet<{ success?: boolean; message?: string }>("/health", { retries: 1 });
  } catch (error) {
    if (error instanceof Error && error.name === "ApiClientError") {
      throw error;
    }

    throw buildApiError({
      context: "health check request failed",
      method: "GET",
      url: `${API_BASE}/health`,
      error,
      timeout: isAbortError(error),
      fallbackMessage: SERVER_API_ERROR_MESSAGE,
    });
  }
};

export const pingApi = async () => {
  try {
    return await apiGet<{ success?: boolean; message?: string }>("/ping", { retries: 1 });
  } catch (error) {
    console.error("API ERROR:", error instanceof Error ? error.message : error, `${API_BASE}/ping`);
    return null;
  }
};

export { API_BASE, API_ROOT };

import { API_BASE, apiGet, apiPost } from "@/lib/api";
import { isPromptSuppressed } from "@/lib/promptPaths";

// Straight to the backend, not through the same-origin rewrite: the backend's per-IP chat limits then
// see the visitor's IP instead of Vercel's shared one, and a turn is not cut off at the rewrite's 30 s.
// Needs the site's origin in the backend's CORS_ORIGIN (a preview origin is not, so Rex stays hidden there).
const REX_API = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, "") || API_BASE;

export const REX_SESSION_KEY = "recruitkr.rex.session";
export const REX_USED_KEY = "recruitkr.rex.used";
export const REX_TEASER_KEY = "recruitkr.rex.teaser";

export type RexMessage = { role: "user" | "assistant"; text: string };
export type RexSession = {
  messages: RexMessage[];
  canUploadResume: boolean;
  status: "active" | "completed";
};
export type RexReply = { reply: string; canUploadResume: boolean };
export type RexStart = { sessionId: string; greeting: string; quickReplies: string[] };

export const shouldShowRex = ({
  pathname,
  signedIn,
  studio,
}: {
  pathname: string;
  signedIn: boolean;
  studio: boolean;
}): boolean => !isPromptSuppressed(pathname) && !signedIn && !studio;

// Caps match the server's chat schema, so a long ad link never stops a chat from starting.
export const readUtm = (search: string): Record<string, string> => {
  const out: Record<string, string> = {};
  new URLSearchParams(search).forEach((value, key) => {
    if (key.startsWith("utm_")) out[key] = value.slice(0, 200);
  });
  return out;
};

export type RexTextPart = { text: string; href?: string };

// recruitkr.com links, or a site path like /privacy-policy at the start of a word.
const LINK_RE = /((?:https?:\/\/)?(?:www\.)?recruitkr\.com(\/[a-z-]*)?)|(^|[\s(])(\/[a-z][a-z-]*)/g;

/** Splits Rex's text into plain parts and on-site links (always a site-relative href). */
export const linkParts = (text: string): RexTextPart[] => {
  const parts: RexTextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const token = m[1] ?? m[4];
    const at = m.index + (m[1] ? 0 : m[3].length);
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ text: token, href: m[1] ? m[2] || "/" : token });
    last = at + token.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
};

export const fetchRexStatus = async (): Promise<boolean> => {
  const res = await apiGet<{ data: { enabled: boolean } }>(`${REX_API}/chat/status`);
  return Boolean(res.data?.enabled);
};

export const startRexSession = async (body: {
  turnstileToken?: string;
  pageUrl?: string;
  utm?: Record<string, string>;
}): Promise<RexStart> =>
  (await apiPost<{ data: RexStart }>(`${REX_API}/chat/session`, { ...body, pageUrl: body.pageUrl?.slice(0, 500) })).data;

export const loadRexSession = async (id: string): Promise<RexSession | null> => {
  try {
    return (await apiGet<{ data: RexSession }>(`${REX_API}/chat/session/${encodeURIComponent(id)}`)).data;
  } catch (error) {
    if ((error as { status?: number })?.status === 404) return null;
    throw error;
  }
};

// The server ends a turn within 25 s (its Claude deadline), so wait longer than that.
export const sendRexMessage = async (sessionId: string, text: string): Promise<RexReply> =>
  (await apiPost<{ data: RexReply }>(`${REX_API}/chat/message`, { sessionId, text }, { timeoutMs: 60_000 })).data;

export const uploadRexResume = (
  sessionId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<RexReply> =>
  new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("sessionId", sessionId);
    form.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${REX_API}/chat/resume`);
    xhr.withCredentials = true;
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new Error("Network error. Please try again."));
    xhr.ontimeout = xhr.onerror;
    xhr.onload = () => {
      let json: { data?: RexReply; message?: string } | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON body */
      }
      if (xhr.status >= 200 && xhr.status < 300 && json?.data) resolve(json.data);
      else reject(new Error(json?.message || "Upload failed. Please try again."));
    };
    xhr.send(form);
  });

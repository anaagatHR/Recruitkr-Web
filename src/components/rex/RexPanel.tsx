"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import TurnstileWidget, { TURNSTILE_SITE_KEY } from "@/components/TurnstileWidget";
import {
  linkParts,
  loadRexSession,
  readUtm,
  REX_SESSION_KEY,
  sendRexMessage,
  startRexSession,
  uploadRexResume,
  type RexMessage,
} from "@/lib/rex";

const NAVY = "#264a7f";
const GREEN = "#69a44f";
const CONNECT_ERROR = "Sorry, I couldn't connect just now. Please try again in a moment.";

const errorText = (error: unknown) =>
  (error instanceof Error && error.message) || CONNECT_ERROR;

const savedSessionId = () => {
  try {
    return localStorage.getItem(REX_SESSION_KEY);
  } catch {
    return null;
  }
};

export default function RexPanel({ onClose }: { onClose: () => void }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [needsToken, setNeedsToken] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const [messages, setMessages] = useState<RexMessage[]>([]);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [canUpload, setCanUpload] = useState(false);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [text, setText] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const starting = useRef(false);

  const say = (message: RexMessage) => setMessages((prev) => [...prev, message]);

  const start = useCallback(async (turnstileToken?: string) => {
    if (starting.current) return;
    starting.current = true;
    setNeedsToken(false);
    try {
      const res = await startRexSession({
        turnstileToken,
        pageUrl: window.location.href,
        utm: readUtm(window.location.search),
      });
      try {
        localStorage.setItem(REX_SESSION_KEY, res.sessionId);
      } catch {
        /* ignore: the chat still works for this page view */
      }
      setSessionId(res.sessionId);
      setMessages([{ role: "assistant", text: res.greeting }]);
      setQuickReplies(res.quickReplies);
    } catch (error) {
      // Allow another try; the guard only stops StrictMode's double start while one is in flight.
      starting.current = false;
      setStartFailed(true);
      setMessages([{ role: "assistant", text: errorText(error) }]);
    }
  }, []);

  const startOrGate = useCallback(() => {
    if (TURNSTILE_SITE_KEY) setNeedsToken(true);
    else void start();
  }, [start]);

  useEffect(() => {
    panelRef.current?.focus();
    const id = savedSessionId();
    if (!id) return startOrGate();
    let cancelled = false;
    loadRexSession(id)
      .then((session) => {
        if (cancelled) return;
        if (!session) {
          // Purged or from another database: forget it and start fresh.
          try {
            localStorage.removeItem(REX_SESSION_KEY);
          } catch {
            /* ignore */
          }
          return startOrGate();
        }
        setSessionId(id);
        setMessages(session.messages);
        setCanUpload(session.canUploadResume);
      })
      .catch((error) => !cancelled && setMessages([{ role: "assistant", text: errorText(error) }]));
    return () => {
      cancelled = true;
    };
  }, [startOrGate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, progress]);

  const onToken = useCallback((token: string) => token && void start(token), [start]);

  const retryStart = () => {
    setStartFailed(false);
    setMessages([]);
    startOrGate();
  };

  const send = async (raw: string) => {
    const value = raw.trim();
    if (!sessionId || pending || !value) return;
    setText("");
    setQuickReplies([]);
    say({ role: "user", text: value });
    setPending(true);
    try {
      const res = await sendRexMessage(sessionId, value);
      say({ role: "assistant", text: res.reply });
      setCanUpload(res.canUploadResume);
    } catch (error) {
      say({ role: "assistant", text: errorText(error) });
    } finally {
      setPending(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  const onFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!sessionId || !file || pending) return;
    say({ role: "user", text: `📎 ${file.name}` });
    setPending(true);
    setProgress(0);
    try {
      const res = await uploadRexResume(sessionId, file, setProgress);
      say({ role: "assistant", text: res.reply });
      setCanUpload(res.canUploadResume);
    } catch (error) {
      say({ role: "assistant", text: errorText(error) });
    } finally {
      setPending(false);
      setProgress(null);
    }
  };

  const ready = !!sessionId;

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Chat with Rex"
      className="fixed inset-0 z-[70] flex flex-col bg-card text-foreground outline-none md:inset-auto md:bottom-[calc(5rem+env(safe-area-inset-bottom))] md:right-6 md:h-[560px] md:w-[380px] md:overflow-hidden md:rounded-2xl md:border md:border-border md:shadow-2xl lg:bottom-6"
    >
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: NAVY }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/rex/rex-avatar-128.webp"
          srcSet="/rex/rex-avatar-128.webp 1x, /rex/rex-avatar-256.webp 2x"
          alt=""
          width={36}
          height={36}
          className="h-9 w-9 rounded-full border border-white/60 object-cover"
        />
        <p className="flex-1 font-heading text-base font-semibold">Rex · RecruitKr</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat"
          className="rounded-full px-2 py-1 text-lg leading-none hover:bg-white/15"
        >
          ✕
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/rex/rex-full.webp" alt="Rex waving" className="max-h-48 w-auto" />
            {needsToken ? <TurnstileWidget onToken={onToken} /> : null}
            <p className="text-sm text-muted-foreground">Connecting to Rex…</p>
          </div>
        ) : null}

        <ul aria-live="polite" className="flex flex-col gap-2">
          {messages.map((m, i) => (
            <li
              key={i}
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                m.role === "user"
                  ? "self-end rounded-br-sm text-white"
                  : "self-start rounded-bl-sm bg-muted text-foreground"
              }`}
              style={m.role === "user" ? { background: NAVY } : undefined}
            >
              {m.role === "assistant"
                ? linkParts(m.text).map((part, j) =>
                    part.href ? (
                      // New tab, so the chat stays open while they read.
                      <a key={j} href={part.href} target="_blank" rel="noopener" className="font-semibold underline">
                        {part.text}
                      </a>
                    ) : (
                      part.text
                    ),
                  )
                : m.text}
            </li>
          ))}
          {pending && progress === null ? (
            <li className="self-start rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm text-muted-foreground">
              Rex is typing…
            </li>
          ) : null}
        </ul>

        {startFailed ? (
          <button
            type="button"
            onClick={retryStart}
            className="mt-3 rounded-full border-2 px-3 py-1.5 text-sm font-semibold transition hover:bg-muted"
            style={{ borderColor: GREEN, color: GREEN }}
          >
            Dobara koshish karein
          </button>
        ) : null}

        {quickReplies.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {quickReplies.map((q) => (
              <button
                key={q}
                type="button"
                disabled={pending}
                onClick={() => void send(q)}
                className="rounded-full border-2 px-3 py-1.5 text-sm font-semibold transition hover:bg-muted disabled:opacity-50"
                style={{ borderColor: GREEN, color: GREEN }}
              >
                {q}
              </button>
            ))}
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      {progress !== null ? (
        <div
          className="h-1 w-full bg-muted"
          role="progressbar"
          aria-label="Resume upload"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full transition-all" style={{ width: `${progress}%`, background: GREEN }} />
        </div>
      ) : null}

      <form
        onSubmit={onSubmit}
        className="flex items-center gap-2 border-t border-border px-3 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3"
      >
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <button
          type="button"
          aria-label="Upload resume"
          title={canUpload ? "Upload resume" : "Share your name and mobile first"}
          disabled={!ready || !canUpload || pending}
          onClick={() => fileRef.current?.click()}
          className="rounded-full p-2 text-lg leading-none transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          📎
        </button>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          disabled={!ready || pending}
          placeholder="Type a message…"
          aria-label="Message Rex"
          className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm outline-none focus:border-[#264a7f] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!ready || pending || !text.trim()}
          className="rounded-full px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-50"
          style={{ background: GREEN }}
        >
          Send
        </button>
      </form>
    </div>
  );
}

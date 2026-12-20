"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CheckCircle2, FileText, Lock, ShieldCheck, Upload, UserPlus } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { checkResumeForm, cleanPhone, HEARD_FROM, MAX_RESUME_MB, OS_API_BASE, PHONE_INPUT_MAX, RESUME_EXT } from "@/lib/sendResume";

/**
 * recruitkr.com/send-resume: the one link shared on WhatsApp. A candidate leaves a
 * resume and four answers; the OS saves it in the Drive folder Excel-DATA reads daily.
 * In the homepage hero's theme (rk-* tokens, dotted grid, green CTA).
 */
const TRUST = [
  { icon: BadgeCheck, text: "Free for candidates. We never charge you." },
  { icon: Lock, text: "No login, no app. Takes about a minute." },
  { icon: ShieldCheck, text: "Your resume is seen only by RecruitKr recruiters." },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2";
// text-base on phones: anything under 16px makes iOS Safari zoom when a field is focused.
const inputClass =
  "w-full rounded-xl border border-slate-200 bg-rk-surface px-4 py-3 text-base text-rk-ink placeholder:text-slate-400 transition focus:border-rk-brand focus:outline-none focus:ring-2 focus:ring-rk-brand/20 sm:text-sm";
const labelClass = "mb-1.5 block text-sm font-semibold text-rk-ink";
const chevron =
  "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%228%22><path d=%22M1 1l5 5 5-5%22 stroke=%22%23475569%22 stroke-width=%221.6%22 fill=%22none%22/></svg>')] bg-[length:12px_8px] bg-[right_1rem_center] bg-no-repeat pr-10";

const sizeLabel = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default function SendResume() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("");
  const [city, setCity] = useState("");
  const [heardFrom, setHeardFrom] = useState("");
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [website, setWebsite] = useState(""); // honeypot: hidden from people, filled by bots
  const [roles, setRoles] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");

  // Open roles as suggestions; typing any role still works if this fails.
  useEffect(() => {
    fetch(`${OS_API_BASE}/api/public/jobs`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const titles: string[] = (d?.jobs || []).map((j: { title?: string }) => (j.title || "").trim()).filter(Boolean);
        setRoles(Array.from(new Set(titles)).slice(0, 60));
      })
      .catch(() => {});
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkResumeForm({ name, phone, role, heardFrom, consent, file });
    if (problem) {
      setError(problem);
      return;
    }
    setSending(true);
    setError("");
    const body = new FormData();
    body.append("name", name.trim());
    body.append("phone", cleanPhone(phone));
    body.append("role", role.trim());
    body.append("city", city.trim());
    body.append("heard_from", heardFrom);
    body.append("consent", "yes");
    body.append("website", website);
    body.append("file", file as File);
    try {
      const res = await fetch(`${OS_API_BASE}/api/public/resume-drop`, { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSentTo(name.trim().split(/\s+/)[0]);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        // The OS's own words for a 400 / 429 / 503; never the browser's "Failed to fetch".
        setError(typeof data?.detail === "string" ? data.detail : "Couldn't send. Please try again in a minute.");
      }
    } catch {
      setError("Couldn't send. Check your internet and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-rk-canvas">
      <Navbar />

      <main id="main" className="relative isolate overflow-hidden pb-20 pt-24 sm:pt-32">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background-image:radial-gradient(rgb(29_78_137/0.13)_1px,transparent_1.2px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_70%)]"
        />

        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:items-start lg:gap-16 lg:px-8">
          {/* Why send it here */}
          <div className="min-w-0 lg:sticky lg:top-32">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-rk-brand sm:text-sm">RecruitKr · Careers</p>
            <h1 className="mt-3 font-heading text-[clamp(2rem,4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em] text-rk-ink">
              Send us your{" "}
              <span className="underline decoration-rk-accent-bright decoration-[0.12em] underline-offset-[0.14em]">resume</span>
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-rk-muted sm:text-lg">
              One resume puts you in front of every opening we&apos;re hiring for. When you match a role, a RecruitKr
              recruiter will call or WhatsApp you.
            </p>
            <ul className="mt-6 space-y-3">
              {TRUST.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-sm text-rk-ink sm:text-base">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rk-brand-tint text-rk-brand">
                    <Icon size={16} aria-hidden />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          {/* The form, or what happens next */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-rk-surface shadow-[0_8px_30px_rgb(20_33_61/0.08)]">
            <div aria-hidden className="h-1.5 bg-gradient-to-r from-rk-brand via-rk-brand to-rk-accent" />
            {sentTo ? (
              <div className="p-6 text-center sm:p-10" role="status">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rk-accent/10 text-rk-accent">
                  <CheckCircle2 size={30} aria-hidden />
                </span>
                <h2 className="mt-5 font-heading text-2xl font-extrabold text-rk-ink">Thanks {sentTo}, we have your resume</h2>
                <p className="mx-auto mt-3 max-w-md text-rk-muted">
                  Our recruiters go through every resume. If you match an opening, we&apos;ll reach you on the number you
                  gave us.
                </p>
                <div className="mx-auto mt-8 max-w-md rounded-2xl border border-rk-brand/15 bg-rk-brand-tint/60 p-5 text-left">
                  <p className="font-heading text-base font-bold text-rk-ink">Get noticed faster</p>
                  <p className="mt-1 text-sm text-rk-muted">
                    Create your free RecruitKr profile to apply to jobs in one tap and track every application.
                  </p>
                  <Link
                    href="/signup"
                    className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rk-accent px-5 py-3 font-semibold text-white transition hover:brightness-110 ${focusRing}`}
                  >
                    <UserPlus size={18} aria-hidden /> Create your free profile
                  </Link>
                </div>
                <Link
                  href="/jobs"
                  className={`mt-5 inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-rk-brand hover:underline ${focusRing}`}
                >
                  Browse open jobs <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
            ) : (
              <form onSubmit={submit} noValidate className="relative space-y-5 p-6 sm:p-8">
                <div>
                  <h2 className="font-heading text-xl font-bold text-rk-ink">Your details</h2>
                  <p className="mt-1 text-sm text-rk-muted">Fields marked * are required.</p>
                </div>

                <div>
                  <label htmlFor="sr-name" className={labelClass}>Full name *</label>
                  <input id="sr-name" name="name" autoComplete="name" required maxLength={100} className={inputClass}
                    placeholder="As written on your resume" value={name} onChange={(e) => setName(e.target.value)} />
                </div>

                <div>
                  <label htmlFor="sr-phone" className={labelClass}>WhatsApp / mobile number *</label>
                  <div className="flex">
                    <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 text-sm font-medium text-rk-muted">+91</span>
                    <input id="sr-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" required maxLength={PHONE_INPUT_MAX}
                      className={`${inputClass} rounded-l-none`} placeholder="98290 12345" value={phone}
                      onChange={(e) => setPhone(e.target.value)} />
                  </div>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sr-role" className={labelClass}>Role you&apos;re applying for *</label>
                    <input id="sr-role" name="role" list="sr-roles" required maxLength={100} className={inputClass}
                      placeholder="e.g. Telecaller" value={role} onChange={(e) => setRole(e.target.value)} />
                    <datalist id="sr-roles">
                      {roles.map((r) => <option key={r} value={r} />)}
                    </datalist>
                  </div>
                  <div>
                    <label htmlFor="sr-city" className={labelClass}>City</label>
                    <input id="sr-city" name="city" autoComplete="address-level2" maxLength={60} className={inputClass}
                      placeholder="e.g. Jaipur" value={city} onChange={(e) => setCity(e.target.value)} />
                  </div>
                </div>

                <div>
                  <label htmlFor="sr-heard" className={labelClass}>Where did you see this job? *</label>
                  <select id="sr-heard" name="heard_from" required className={`${inputClass} ${chevron}`}
                    value={heardFrom} onChange={(e) => setHeardFrom(e.target.value)}>
                    <option value="" disabled>Choose one</option>
                    {HEARD_FROM.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>

                <div>
                  <span className={labelClass} id="sr-file-label">Resume *</span>
                  <input id="sr-file" name="file" type="file" className="peer sr-only" aria-labelledby="sr-file-label"
                    accept={RESUME_EXT.join(",")} onChange={(e) => { setFile(e.target.files?.[0] || null); setError(""); }} />
                  <label htmlFor="sr-file"
                    className={`flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition peer-focus-visible:ring-2 peer-focus-visible:ring-rk-accent ${file ? "border-rk-accent/50 bg-rk-accent/5" : "border-slate-200 bg-slate-50/60 hover:border-rk-brand/40 hover:bg-rk-brand-tint/40"}`}>
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${file ? "bg-rk-accent/10 text-rk-accent" : "bg-rk-brand-tint text-rk-brand"}`}>
                      {file ? <FileText size={20} aria-hidden /> : <Upload size={20} aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-rk-ink">{file ? file.name : "Tap to upload your resume"}</span>
                      <span className="block text-xs text-rk-muted">
                        {file ? `${sizeLabel(file.size)} · tap to change` : `PDF, Word or a clear photo · up to ${MAX_RESUME_MB} MB`}
                      </span>
                    </span>
                  </label>
                </div>

                {/* Honeypot: off-screen, skipped by keyboard and screen readers. */}
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label htmlFor="sr-website">Website</label>
                  <input id="sr-website" name="website" tabIndex={-1} autoComplete="off" value={website}
                    onChange={(e) => setWebsite(e.target.value)} />
                </div>

                <label className="flex cursor-pointer items-start gap-3 text-sm text-rk-muted">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-rk-accent" />
                  <span>RecruitKr may contact me about jobs on WhatsApp or call. *</span>
                </label>

                {error && (
                  <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
                )}

                <button type="submit" disabled={sending}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rk-accent px-6 py-3.5 text-base font-semibold text-white shadow-[0_6px_20px_rgb(21_128_61/0.25)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70 ${focusRing}`}>
                  {sending ? "Sending…" : <>Send my resume <ArrowRight size={18} aria-hidden /></>}
                </button>

                <p className="text-center text-xs text-rk-muted">
                  By sending, you agree to our{" "}
                  <Link href="/privacy-policy" className="font-medium text-rk-brand hover:underline">Privacy Policy</Link>.
                </p>
              </form>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}

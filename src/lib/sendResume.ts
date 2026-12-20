/**
 * /send-resume: the candidate's resume goes straight from the browser to the Business
 * OS (POST /api/public/resume-drop), which saves it in the Drive folder Excel-DATA
 * reads every day. Same rules as the OS checks, so most mistakes are caught here.
 */

// The OS API (not the site's own backend). Cloudflare challenges Vercel's server-side
// fetches of the OS, so the browser calls it directly.
export const OS_API_BASE = (process.env.NEXT_PUBLIC_OS_API_URL || "https://os-api.recruitkr.com").replace(/\/$/, "");

// Must match HEARD_FROM in the OS (app/routers/public.py).
export const HEARD_FROM = [
  "WhatsApp", "Facebook / Instagram", "Naukri", "Apna", "WorkIndia", "Indeed", "LinkedIn", "Friend / Referral", "Other",
];

export const RESUME_EXT = [".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png", ".webp"];
export const MAX_RESUME_MB = 10;
// Room for a pasted "+91 982 901 2345" (16); cleanPhone does the real check.
export const PHONE_INPUT_MAX = 16;

export type ResumeForm = {
  name: string;
  phone: string;
  role: string;
  heardFrom: string;
  consent: boolean;
  file: { name: string; size: number } | null;
};

/** A 10-digit Indian mobile from what was typed (+91 / 0 / spaces allowed), else "". */
export function cleanPhone(s: string): string {
  let d = (s || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : "";
}

/** "" when the form can be sent, else the first problem in plain words. */
export function checkResumeForm(v: ResumeForm): string {
  if (!v.name.trim()) return "Please enter your full name.";
  if (!cleanPhone(v.phone)) return "Please enter a valid 10-digit mobile number.";
  if (!v.role.trim()) return "Please tell us the role you're applying for.";
  if (!HEARD_FROM.includes(v.heardFrom)) return "Please tell us where you saw this job.";
  if (!v.file) return "Please attach your resume.";
  const ext = v.file.name.includes(".") ? "." + v.file.name.split(".").pop()!.toLowerCase() : "";
  if (!RESUME_EXT.includes(ext)) return "Please attach your resume as a PDF, Word file or photo.";
  if (v.file.size > MAX_RESUME_MB * 1024 * 1024) return `The resume must be under ${MAX_RESUME_MB} MB.`;
  if (!v.consent) return "Please tick the box so our team can contact you.";
  return "";
}

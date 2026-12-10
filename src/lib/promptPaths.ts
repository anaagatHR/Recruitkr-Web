// Don't prompt on flows where a join CTA is redundant or in the way.
export const SUPPRESSED_PREFIXES = [
  "/login",
  "/signup",
  "/dashboard",
  "/forgot-password",
  "/reset-password",
  // Legal pages are checked by Google Play reviewers; nothing may cover them.
  "/privacy-policy",
  // Never interrupt someone filling in the partner enquiry.
  "/partners/apply",
  "/terms",
  "/delete-account",
];

export const isPromptSuppressed = (pathname: string): boolean =>
  SUPPRESSED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

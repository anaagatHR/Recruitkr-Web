import Link from "next/link";
import { ArrowRight, Briefcase, Home, MapPin, Search } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { cityPath } from "@/lib/locations";

/**
 * The 404 page, in the homepage hero's theme (rk-* tokens, dotted grid, green CTA).
 * A server component with no data fetch: bots hit 404s constantly, so it must stay cheap.
 * Its job is to get the visitor back to a job search, not to apologise.
 */
const CITY_LINKS = [
  ["jaipur", "Jaipur"],
  ["jodhpur", "Jodhpur"],
  ["kota", "Kota"],
  ["udaipur", "Udaipur"],
  ["ajmer", "Ajmer"],
  ["remote", "Remote"],
] as const;

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2 focus-visible:ring-offset-rk-canvas";

/** A closed job card with a "Position filled" stamp: the visual pun for a missing page. */
function FilledCard() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-sm">
      <span className="pointer-events-none absolute -top-[7.75rem] left-1/2 -translate-x-1/2 select-none font-heading text-[9rem] font-extrabold leading-none tracking-[-0.06em] text-rk-brand-tint">
        404
      </span>
      <div className="relative rotate-[-2deg] rounded-2xl border border-slate-200 bg-rk-surface p-6 shadow-[0_8px_30px_rgb(20_33_61/0.12)]">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rk-brand-tint text-rk-brand">
            <Briefcase size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-heading text-base font-bold text-rk-ink">The page you wanted</p>
            <p className="text-sm text-rk-muted">recruitkr.com</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 text-xs font-medium text-rk-muted">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1">
            <MapPin size={12} /> Somewhere
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1">Full-time</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1">₹ —</span>
        </div>
        <div className="mt-5 space-y-2">
          <span className="block h-2 w-full rounded-full bg-slate-100" />
          <span className="block h-2 w-4/5 rounded-full bg-slate-100" />
          <span className="block h-2 w-3/5 rounded-full bg-slate-100" />
        </div>
        <span className="absolute bottom-5 right-4 rotate-[-10deg] rounded-lg border-[3px] border-rk-accent bg-rk-surface px-3 py-1.5 font-heading text-lg font-extrabold uppercase tracking-wider text-rk-accent">
          Position filled
        </span>
      </div>
    </div>
  );
}

export default function NotFound() {
  return (
    <div className="min-h-screen bg-rk-canvas">
      <Navbar />
      <main id="main" className="relative isolate overflow-hidden pt-28 sm:pt-32">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background-image:radial-gradient(rgb(29_78_137/0.13)_1px,transparent_1.2px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
        />

        <div className="mx-auto grid max-w-7xl gap-16 px-4 pb-20 sm:px-6 lg:grid-cols-[55fr_45fr] lg:items-center lg:px-8 lg:pb-28">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-rk-brand sm:text-sm">Error 404 · Page not found</p>
            <h1 className="mt-4 max-w-[18ch] font-heading text-[clamp(2.1rem,4.2vw,3.4rem)] font-extrabold leading-[1.05] tracking-[-0.025em] text-rk-ink">
              This page has already been{" "}
              <span className="underline decoration-rk-accent-bright decoration-[0.12em] underline-offset-[0.12em]">filled.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-rk-muted">
              The link may be old, or the job may have closed. Verified openings are still waiting for you, so let&apos;s find the next one.
            </p>

            <form role="search" action="/jobs" method="get" className="mt-8 flex max-w-xl flex-col gap-3 rounded-2xl border border-slate-200 bg-rk-surface p-3 shadow-[0_8px_30px_rgb(20_33_61/0.08)] sm:flex-row sm:items-center">
              <label htmlFor="nf-search" className="sr-only">
                Search jobs by title, skill or company
              </label>
              <div className="flex min-w-0 flex-1 items-center gap-2 px-2">
                <Search aria-hidden size={20} className="shrink-0 text-rk-muted" />
                <input
                  id="nf-search"
                  name="search"
                  type="search"
                  placeholder="Job title, skill or company"
                  className="min-h-[48px] w-full min-w-0 bg-transparent text-base text-rk-ink placeholder:text-rk-muted focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className={`inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-rk-accent px-6 text-base font-semibold text-white transition-colors hover:bg-rk-ink ${focusRing}`}
              >
                Search jobs
                <ArrowRight aria-hidden size={18} />
              </button>
            </form>

            <nav aria-label="Jobs by city" className="mt-5 text-sm text-rk-muted">
              <span className="mr-1">Popular:</span>
              {CITY_LINKS.map(([slug, name], i) => (
                <span key={slug}>
                  {i > 0 && <span aria-hidden> · </span>}
                  <Link href={cityPath(slug)} className={`rounded font-medium text-rk-brand hover:underline ${focusRing}`}>
                    {slug === "remote" ? "Remote jobs" : `Jobs in ${name}`}
                  </Link>
                </span>
              ))}
            </nav>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className={`inline-flex min-h-[48px] items-center gap-2 rounded-full border-2 border-rk-brand px-6 text-base font-semibold text-rk-brand transition-colors hover:bg-rk-brand hover:text-white ${focusRing}`}
              >
                <Home aria-hidden size={18} />
                Back to home
              </Link>
              <Link
                href="/employers"
                className={`inline-flex min-h-[48px] items-center gap-2 rounded-full px-4 text-base font-semibold text-rk-ink hover:text-rk-brand ${focusRing}`}
              >
                Hiring? Post a job
                <ArrowRight aria-hidden size={18} />
              </Link>
            </div>

            <p className="mt-8 text-sm text-rk-muted">
              Followed a link here from our site?{" "}
              <Link href="/contact" className={`rounded font-medium text-rk-brand underline underline-offset-2 ${focusRing}`}>
                Tell us
              </Link>{" "}
              and we&apos;ll fix it.
            </p>
          </div>

          <div className="hidden pt-32 lg:block">
            <FilledCard />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

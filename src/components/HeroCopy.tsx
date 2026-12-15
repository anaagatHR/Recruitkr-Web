"use client";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronDown } from "lucide-react";
import { useSiteContent } from "@/components/site/SiteContentProvider";
import { editable } from "@/lib/siteContentCore";
import { CITIES, cityPath } from "@/lib/locations";
import { fact } from "@/lib/trackRecord";
import { useBoard } from "@/components/HeroLive";

/**
 * The hero's words: eyebrow, the one static H1, subhead and the sentence
 * search. A client component only so Site Studio's live preview can stream
 * draft copy into it; it still renders in full on the server, and the search
 * is a plain GET form that works before (or without) any JavaScript.
 *
 * The old H1 held two <select>s and rotated their words every 2.6 s, so
 * crawlers read "Find me a TelecallerSalesAccountant… job in …". The pickers
 * now live in a labelled form under a static heading, and nothing rotates.
 */

const ROLES = ["Sales", "Telecaller", "Accountant", "Receptionist", "Data entry", "Teacher", "Driver", "Marketing", "HR", "Delivery"];

// Site Studio key `home.hero`: these are the defaults, published values replace them field by field.
export const HERO_DEFAULTS = {
  badgeFree: "₹0 for job seekers",
  headline: "Verified jobs across Jaipur & India — free for job seekers.",
  headlineHighlight: "Verified jobs",
  subhead: "Real openings from real employers. Apply free and chat directly with the recruiter.",
  roles: ROLES.map((name) => ({ name })),
};

// Curated names (the DB's location strings include neighbourhoods and typos such as "vaishali dcm").
const SEARCH_CITIES = CITIES.filter((c) => c.slug !== "remote");
const LINKED_CITIES = ["jaipur", "jodhpur", "kota", "udaipur", "ajmer", "remote"];

/** Headline with the highlight words underlined in accent-bright; plain if the highlight isn't in it. */
function Headline({ text, highlight }: { text: string; highlight: string }) {
  const at = highlight ? text.indexOf(highlight) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="underline decoration-rk-accent-bright decoration-[0.12em] underline-offset-[0.14em] [text-decoration-skip-ink:none]">
        {highlight}
      </span>
      {text.slice(at + highlight.length)}
    </>
  );
}

/** A native select dressed as an inline pill: the OS picker on phones beats any custom dropdown. */
function SentenceSelect({ id, name, label, options, defaultValue }: { id: string; name: string; label: string; options: { value: string; label: string }[]; defaultValue: string }) {
  return (
    <span className="relative inline-flex align-middle">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        // field-sizing: the pill fits the chosen word (Chromium); other browsers fall back to the widest option.
        className="min-h-[44px] cursor-pointer appearance-none [field-sizing:content] rounded-xl border border-rk-brand-tint bg-rk-brand-tint py-1.5 pl-3 pr-9 font-bold text-rk-brand outline-none transition-colors hover:border-rk-brand focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-rk-brand" strokeWidth={2.5} />
    </span>
  );
}

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2 focus-visible:ring-offset-rk-canvas";

export default function HeroCopy() {
  // The whole board, the same set /jobs counts; 0 (left out) until it has loaded.
  const openings = useBoard()?.length ?? 0;
  const hero = useSiteContent("home.hero", HERO_DEFAULTS);
  const roles = hero.roles.map((r) => r.name).filter((n): n is string => Boolean(n));
  const roleOptions = (roles.length ? roles : ROLES).map((r) => ({ value: r, label: r }));
  const cityOptions = [...SEARCH_CITIES.map((c) => ({ value: c.name, label: c.name })), { value: "", label: "anywhere in India" }];

  // Live openings (left out when 0). Companies is the track-record figure, the same one
  // "By the numbers" shows: the live employer count (17) contradicted it.
  const eyebrow = [
    openings > 0 && `${openings} verified ${openings === 1 ? "opening" : "openings"}`,
    `${fact("hiringCompanies")} hiring companies`,
  ].filter(Boolean) as string[];

  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold uppercase tracking-[0.14em] text-rk-brand sm:text-sm">
        {eyebrow.map((item) => (
          <span key={item} className="sm:after:ml-2.5 sm:after:text-rk-muted sm:after:content-['·']">
            {item}
          </span>
        ))}
        <span {...editable("home.hero.badgeFree")}>{hero.badgeFree}</span>
      </p>

      <h1
        id="hero-heading"
        className="mt-4 max-w-[20ch] font-heading text-[clamp(2.25rem,4.4vw,3.6rem)] font-extrabold leading-[1.05] tracking-[-0.025em] text-rk-ink"
        {...editable("home.hero.headline")}
      >
        <Headline text={hero.headline} highlight={hero.headlineHighlight} />
      </h1>

      <p className="mt-4 max-w-xl text-base leading-relaxed text-rk-muted sm:text-lg" {...editable("home.hero.subhead")}>
        {hero.subhead}
      </p>

      <form
        role="search"
        aria-label="Find jobs by role and city"
        action="/jobs"
        method="get"
        className="mt-6 flex max-w-xl flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl border border-rk-brand-tint bg-rk-surface p-4 shadow-[0_8px_30px_rgb(20_33_61/0.08)] sm:p-5"
      >
        <p className="text-lg font-medium leading-[2.6] text-rk-ink sm:text-xl sm:leading-[2.4]" {...editable("home.hero.roles")}>
          I&rsquo;m looking for a{" "}
          <SentenceSelect id="hero-role" name="search" label="Job role" options={roleOptions} defaultValue={roleOptions[0].value} /> job in{" "}
          <SentenceSelect id="hero-city" name="location" label="City" options={cityOptions} defaultValue="Jaipur" />
        </p>
        <button
          type="submit"
          className={`group inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-rk-accent px-7 text-base font-semibold text-white shadow-[0_8px_20px_-8px_rgb(21_128_61/0.6)] transition-transform hover:-translate-y-0.5 sm:w-auto ${focusRing}`}
        >
          Find jobs
          <ArrowRight aria-hidden size={18} className="transition-transform group-hover:translate-x-1" />
        </button>
      </form>

      <nav aria-label="Jobs by city" className="mt-4 max-w-xl text-sm text-rk-muted">
        <span className="mr-1">Popular:</span>
        {LINKED_CITIES.map((slug, i) => {
          const city = CITIES.find((c) => c.slug === slug);
          if (!city) return null;
          return (
            <span key={slug}>
              {i > 0 && <span aria-hidden> · </span>}
              <Link href={cityPath(slug)} className={`inline-block rounded py-2 font-medium text-rk-brand underline-offset-4 hover:underline ${focusRing}`}>
                {slug === "remote" ? "Remote jobs" : `Jobs in ${city.name}`}
              </Link>
            </span>
          );
        })}
      </nav>

      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        <Link
          href="/employers"
          className={`inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border-2 border-rk-brand px-6 text-base font-semibold text-rk-brand transition-colors hover:bg-rk-brand hover:text-white ${focusRing}`}
        >
          Hire talent
          <ArrowRight aria-hidden size={18} />
        </Link>
        {/* Track-record figures, the same ones the "By the numbers" section shows. */}
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-rk-ink">
          {[`${fact("candidatesPlaced")} candidates placed`, `${fact("internsTrained")} interns trained`].map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <CheckCircle2 aria-hidden size={16} className="text-rk-accent" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

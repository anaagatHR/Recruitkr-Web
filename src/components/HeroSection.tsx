import Image from "next/image";
import { ArrowRight, ShieldCheck } from "lucide-react";
import HeroCopy from "@/components/HeroCopy";
import { HeroLiveBadge, HiringNow } from "@/components/HeroLive";
import { whatsappLink } from "@/lib/whatsapp";

/**
 * Homepage hero: a Server Component. The live numbers (openings, "new today",
 * hiring companies) are client islands (HeroLive) reading the same board as
 * /jobs, so they can't go stale in the ISR HTML. Motion is a CSS bob on the
 * glass cards only: no timers, no image swapping, off under reduced motion.
 */

export const HERO_PHOTOS = {
  team: {
    src: "/images/hero/recruitkr-team-recruiters-jaipur.webp",
    alt: "RecruitKr recruiters reviewing candidate profiles together at the Jaipur office",
  },
  handshake: {
    src: "/images/hero/recruitkr-candidate-placement-handshake.webp",
    alt: "RecruitKr recruiter congratulating a placed candidate with a handshake",
  },
  recruiter: {
    src: "/images/hero/recruitkr-recruiter-video-interview.webp",
    alt: "RecruitKr recruiter conducting a video interview with a candidate",
  },
} as const;

const glass = "rounded-2xl border border-white/70 bg-white/85 shadow-[0_8px_30px_rgb(20_33_61/0.12)] backdrop-blur-md";
const float = "animate-[rk-float_6s_ease-in-out_infinite] motion-reduce:animate-none";
const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-rk-accent focus-visible:ring-offset-2";

export default function HeroSection() {
  return (
    <section aria-labelledby="hero-heading" className="relative isolate overflow-hidden bg-rk-canvas pt-24 sm:pt-28">
      {/* Dotted grid texture, CSS only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background-image:radial-gradient(rgb(29_78_137/0.13)_1px,transparent_1.2px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
      />

      <div className="mx-auto grid max-w-7xl gap-12 px-4 pb-14 sm:px-6 lg:grid-cols-[55fr_45fr] lg:items-center lg:gap-14 lg:px-8 lg:pb-20">
        <HeroCopy />

        <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-rk-brand-tint shadow-[0_8px_30px_rgb(20_33_61/0.08)] lg:aspect-[6/5]">
            <Image
              src={HERO_PHOTOS.team.src}
              alt={HERO_PHOTOS.team.alt}
              fill
              priority
              fetchPriority="high"
              sizes="(min-width:1024px) 45vw, 100vw"
              quality={72}
              className="object-cover object-[58%_35%]"
            />
          </div>

          <HeroLiveBadge
            className={`${glass} ${float} ${focusRing} absolute bottom-4 left-4 inline-flex min-h-[44px] items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-rk-ink lg:-left-8 lg:bottom-auto lg:top-8`}
          />

          <div className={`${glass} ${float} absolute -bottom-6 right-4 hidden max-w-[17rem] items-center gap-3 p-3 pr-4 [animation-delay:-3s] sm:flex lg:-right-4`}>
            <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full ring-2 ring-white">
              <Image src={HERO_PHOTOS.handshake.src} alt={HERO_PHOTOS.handshake.alt} fill sizes="48px" className="object-cover object-[48%_40%]" />
            </span>
            <span className="text-sm leading-snug">
              <span className="flex items-center gap-1 font-semibold text-rk-ink">
                <ShieldCheck aria-hidden size={15} className="text-rk-accent" />
                Verified employers only
              </span>
              <span className="text-rk-muted">Every job is checked by our recruiters</span>
            </span>
          </div>

          <a
            href={whatsappLink("Hi RecruitKr, I'd like to talk to a recruiter about jobs.")}
            target="_blank"
            rel="noopener noreferrer"
            className={`${glass} ${focusRing} group absolute -bottom-8 -left-8 hidden items-center gap-3 rounded-full p-1.5 pr-5 xl:flex`}
          >
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full ring-2 ring-rk-accent-bright">
              <Image src={HERO_PHOTOS.recruiter.src} alt="" fill sizes="56px" className="object-cover object-[50%_30%]" />
            </span>
            <span className="text-sm font-semibold text-rk-brand">
              Talk to a recruiter
              <ArrowRight aria-hidden size={15} className="ml-1 inline transition-transform group-hover:translate-x-1" />
              <span className="sr-only"> on WhatsApp (opens in a new tab)</span>
            </span>
          </a>
        </div>
      </div>

      <HiringNow />
    </section>
  );
}

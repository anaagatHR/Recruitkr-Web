"use client";
import { Quote, Star, Sparkles } from "lucide-react";
import { GraduationCapIcon, OfficeIcon, PeopleIcon, ThumbUpIcon } from "@/components/icons8";
import { fact } from "@/lib/trackRecord";
import { whatsappLink } from "@/lib/whatsapp";

// Brand palette (navy / green / amber) — keep accents on-brand across cards.
const NAVY = "#264a7f";
const GREEN = "#69a44f";
const AMBER = "#e59f56";

// Icon tiles: a light tint of four distinct colours.
const stats = [
  { value: fact("candidatesPlaced"), label: "Candidates Placed", icon: PeopleIcon, color: NAVY },
  { value: fact("hiringCompanies"), label: "Hiring Companies", icon: OfficeIcon, color: "#15803d" },
  { value: fact("internsTrained"), label: "Interns Trained", icon: GraduationCapIcon, color: "#c2410c" },
  { value: fact("placementSatisfaction"), label: "Placement Satisfaction", icon: ThumbUpIcon, color: "#6d28d9" },
];

const stories = [
  {
    name: "Priya Sharma",
    role: "Frontend Developer @ TechNova",
    initials: "PS",
    quote:
      "I had zero work experience after college. RecruitKr's free training and an internship got me a full-time developer role in four months.",
    tag: "Career Transformation",
    color: NAVY,
  },
  {
    name: "Aman Verma",
    role: "Founder, GigCraft Studio",
    initials: "AV",
    quote:
      "As a startup founder I needed skilled people fast and affordably. I hired my first three engineers through RecruitKr within two weeks.",
    tag: "Startup Founder",
    color: GREEN,
  },
  {
    name: "Neha Gupta",
    role: "Data Analyst @ FinEdge",
    initials: "NG",
    quote:
      "The real-world projects gave me a portfolio that actually got noticed. Employers responded — something that never happened on other platforms.",
    tag: "Candidate Success",
    color: AMBER,
  },
  {
    name: "Rahul Mehta",
    role: "Remote Backend Engineer",
    initials: "RM",
    quote:
      "I switched from a non-tech job to a remote engineering role. The structured path and genuine job postings made all the difference.",
    tag: "Career Transformation",
    color: NAVY,
  },
];

const SuccessStoriesSection = () => {
  return (
    <section id="success-stories" className="relative overflow-hidden border-y border-border pb-12 pt-6 sm:py-28 bg-gradient-to-b from-white/80 to-transparent">
      {/* Decorative brand blobs */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full opacity-10 blur-3xl"
        style={{ backgroundColor: GREEN }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 bottom-10 h-72 w-72 rounded-full opacity-10 blur-3xl"
        style={{ backgroundColor: AMBER }}
      />

      <div className="container relative mx-auto px-4">
        <div className="mx-auto mb-6 max-w-3xl sm:mb-16 text-center">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-primary animate-fade-up">
            <Sparkles size={14} /> Success Stories
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground animate-fade-up-delay-1 sm:text-4xl md:text-5xl">
            Real People, Real Careers
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:mt-4 sm:text-base max-w-2xl mx-auto animate-fade-up-delay-2">
            Success stories from candidates and companies who scaled faster with RecruitKr — validated outcomes and measurable impact.
          </p>
        </div>

        {/* Stats */}
        <div className="mb-6 grid auto-rows-fr grid-cols-2 gap-3 sm:mb-14 sm:gap-6 lg:grid-cols-4">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="group rounded-xl bg-white p-3 text-center sm:p-6 shadow-sm ring-1 ring-border transition-all duration-300 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-lg"
            >
              <div
                className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl sm:mb-3 sm:h-11 sm:w-11"
                style={{ backgroundColor: `${stat.color}1a` }}
              >
                <stat.icon className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
              <div className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl">
                {stat.value}
              </div>
              <div className="mt-1 text-xs text-muted-foreground sm:text-sm">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Stories */}
        {/* Phone: tighter padding and a smaller avatar; the quote, name and role
            wrap in full. */}
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {stories.map((story) => (
            <figure
              key={story.name}
              className="group relative flex flex-col h-full overflow-hidden rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-border transition-all duration-300 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-lg sm:rounded-2xl sm:p-6"
            >
              <div className="flex items-start gap-2.5 sm:gap-4">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white shrink-0 sm:h-12 sm:w-12 sm:text-sm"
                  style={{ backgroundColor: story.color }}
                >
                  {story.initials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground sm:truncate sm:text-base">{story.name}</div>
                  <div className="text-xs text-muted-foreground sm:truncate sm:text-sm">{story.role}</div>
                </div>
                <div className="ml-auto flex items-center gap-0.5 text-amber-400 sm:gap-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="h-3 w-3 sm:h-3.5 sm:w-3.5" fill="currentColor" />
                  ))}
                </div>
              </div>

              <blockquote className="mt-2.5 flex-1 text-xs leading-[1.5] text-foreground/90 sm:mt-4 sm:text-sm sm:leading-relaxed">
                <Quote size={16} className="-mt-1 mr-1.5 inline-block text-muted-foreground sm:mr-2 sm:h-5 sm:w-5" />
                {story.quote}
              </blockquote>

              <div className="mt-3 sm:mt-4">
                <span
                  className="inline-block rounded-full px-3 py-1 text-xs font-semibold"
                  style={{ backgroundColor: `${story.color}1a`, color: story.color }}
                >
                  {story.tag}
                </span>
              </div>
            </figure>
          ))}
        </div>

        {/* Call to action */}
        <div className="mx-auto mt-12 max-w-3xl text-center">
          <h3 className="text-xl font-semibold text-foreground">Want results like these?</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Whether you&apos;re hiring or looking for a career change, RecruitKr partners with you to
            deliver measurable outcomes. Start a conversation today.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <a
              href="/contact"
              className="rounded-full bg-gradient-to-r from-[#264a7f] to-[#69a44f] px-6 py-2 text-sm font-semibold text-white shadow-md hover:opacity-95"
            >
              Get Started
            </a>
            <a
              href={whatsappLink("Hi RecruitKr, I'd like to speak to an expert.")}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-border px-6 py-2 text-sm font-semibold text-foreground hover:bg-card"
            >
              Speak to an Expert
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SuccessStoriesSection;

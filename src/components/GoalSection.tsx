"use client";
import { GoalIcon, GraduationCapIcon, GrowthIcon, HandshakeHeartIcon, PeopleIcon, RocketIcon } from "@/components/icons8";

const pillars = [
  {
    icon: GraduationCapIcon,
    title: "Free Skill Development",
    desc: "Industry-aligned training that turns freshers into job-ready professionals — at no cost.",
  },
  {
    icon: RocketIcon,
    title: "Real-World Experience",
    desc: "Internships, freelance gigs, and live projects that bridge the gap between education and industry.",
  },
  {
    icon: PeopleIcon,
    title: "Equal Opportunity Access",
    desc: "Every candidate gets a fair shot — hiring based on proven ability, not just resumes.",
  },
  {
    icon: GrowthIcon,
    title: "Career Growth Pathways",
    desc: "From first internship to full-time role, we support each step of the journey.",
  },
  {
    icon: HandshakeHeartIcon,
    title: "Trusted Connections",
    desc: "Verified companies and authentic job postings — no fake listings, no dead ends.",
  },
  {
    icon: GoalIcon,
    title: "Future-Ready Workforce",
    desc: "Preparing talent for the skills and roles that tomorrow's economy demands.",
  },
];

const GoalSection = () => {
  return (
    <section id="goal" className="py-12 sm:py-24">
      <div className="container mx-auto px-4">
        <div className="mx-auto mb-8 max-w-3xl text-center sm:mb-16">
          <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-primary">
            Our Goal
          </p>
          {/* h1: this section is the main content of /goal, its only consumer. */}
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl md:text-5xl">
            Building The Workforce Of Tomorrow
          </h1>
          <p className="mt-5 text-lg text-muted-foreground">
            RecruitKr exists to close the gap between talent and opportunity. We
            help students and freshers gain real-world experience, connect skilled
            people with companies that need them, and build a future-ready
            workforce through opportunities, skill development, and career growth.
          </p>
        </div>

        {/* Tighter rows on a phone (smaller icon and padding), with the full copy
            at every size. */}
        <div className="grid gap-2 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {pillars.map((pillar) => (
            <div
              key={pillar.title}
              className="transition-all duration-300 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-2 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[0_20px_40px_-12px_hsl(var(--teal)/0.15)] flex items-start gap-3 rounded-xl border border-border bg-card p-2.5 sm:gap-4 sm:p-6"
            >
              <div className="shrink-0 rounded-lg bg-primary/10 p-2 sm:p-3">
                <pillar.icon className="h-6 w-6 sm:h-8 sm:w-8" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13px] font-bold leading-tight text-foreground sm:mb-1 sm:text-lg">
                  {pillar.title}
                </h3>
                <p className="mt-0.5 text-xs leading-[1.45] text-muted-foreground sm:mt-0 sm:text-sm">
                  {pillar.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default GoalSection;

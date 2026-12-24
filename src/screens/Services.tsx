import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import DualCtaSection from "@/components/DualCtaSection";
import RouteMap from "@/components/services/RouteMap";

const prose = "text-base leading-relaxed text-muted-foreground";
const editorial = "mt-10 grid gap-4 border-t border-border pt-8 lg:mt-16 lg:grid-cols-[1fr_1.6fr] lg:gap-16 lg:pt-12";

/** /services index: every service as a stop on one route map, then how we work. */
export default function Services() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main id="main" className="pt-24">
        <section className="border-b border-border pb-12 pt-5 lg:pb-20 lg:pt-14">
          <div className="container mx-auto max-w-[78rem] px-4 lg:px-8">
            <div className="mb-4 lg:mb-14 lg:grid lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-16">
              <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-6xl">
                Recruitment and HR Services
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground lg:mt-0 lg:text-lg">
                RecruitKr is a recruitment and HR services company from Rajasthan, run by Anaagat Humanpower Private
                Limited.
              </p>
            </div>
            <RouteMap />
          </div>
        </section>

        <div className="container mx-auto max-w-[78rem] px-4 py-14 lg:px-8 lg:py-24">
          <p className="max-w-4xl font-heading text-xl font-semibold leading-snug text-foreground lg:text-3xl lg:leading-snug">
            We help startups, small and medium businesses and large employers hire, manage and grow their teams across
            India, from a single urgent hire to a workforce of hundreds.
          </p>

          <section className={editorial}>
            <h2 className="text-2xl font-bold lg:text-3xl">How we work with employers</h2>
            <div className="space-y-4">
              <p className={prose}>
                Every engagement starts with a conversation about the roles you need to fill, the skills and
                experience that matter, your budget and your timeline. From there we recommend the right model:
                direct recruitment for permanent hires, staffing or a managed workforce when you need flexibility,
                executive search for senior appointments, and campus drives for fresher intakes.
              </p>
              <p className={prose}>
                Not sure which model fits? Many clients combine them: a permanent core team hired through
                recruitment, seasonal or project staff through a managed workforce, and payroll handled by us for
                both. We will recommend the mix that keeps your costs predictable and your positions filled.
              </p>
              <p className={prose}>
                Our recruiters source candidates from our own database, job portals, referrals and direct outreach,
                then screen them on skills, experience and fit before you see a single profile. You interview a short
                list rather than a pile of resumes, and we coordinate interviews, offers and joining.
              </p>
            </div>
          </section>

          <section className={editorial}>
            <h2 className="text-2xl font-bold lg:text-3xl">Who we work with</h2>
            <div className="space-y-4">
              <p className={prose}>
                We support startups building their first teams, growing SMEs that have outgrown informal hiring, and
                established companies that need volume hiring or HR outsourcing. Our clients hire across IT, BPO,
                retail, banking and insurance, manufacturing, logistics, healthcare, hospitality and FMCG.
              </p>
              <p className={prose}>
                We are based in Jaipur and know the Rajasthan job market closely, including Jodhpur, Kota, Udaipur,
                Ajmer and Bhilwara, and we also hire for employers in Delhi NCR, Mumbai, Pune, Bengaluru, Hyderabad and
                other cities. Candidates never pay a fee to be placed through RecruitKr.
              </p>
              <Link
                href="/sectors"
                className="inline-flex min-h-[44px] items-center rounded font-semibold text-primary underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:underline"
              >
                See the sectors we serve →
              </Link>
            </div>
          </section>
        </div>

        <DualCtaSection />
      </main>
      <Footer />
    </div>
  );
}

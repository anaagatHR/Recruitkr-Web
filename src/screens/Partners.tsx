"use client";

import { GraduationCapIcon, HandshakeIcon, LaptopIcon, MegaphoneIcon, OfficeIcon, UniversityIcon } from "@/components/icons8";
import MarketingPage from "@/components/MarketingPage";

export default function Partners() {
  return (
    <MarketingPage
      eyebrow="Partners"
      title="Grow together with RecruitKr"
      highlight="together"
      subtitle="Partner with us as a staffing agency, training institute, college, channel partner or freelancer — and reach more talent and employers across India."
      primaryCta={{ label: "Become a partner", to: "/partners/apply" }}
      secondaryCta={{ label: "Success stories", to: "/success-stories" }}
      stats={[
        { value: "100+", label: "Active partners" },
        { value: "Pan-India", label: "Reach" },
        { value: "Win-win", label: "Revenue share" },
      ]}
      featuresTitle="Ways to partner with us"
      features={[
        { icon: OfficeIcon, title: "Staffing agencies", description: "Source and place candidates faster with our verified employer network." },
        { icon: GraduationCapIcon, title: "Training institutes", description: "Connect your trained learners directly to hiring companies." },
        { icon: UniversityIcon, title: "Colleges & campuses", description: "Run campus drives and give students access to verified opportunities." },
        { icon: MegaphoneIcon, title: "Channel partners", description: "Refer employers and candidates and earn through our partner program." },
        { icon: LaptopIcon, title: "Freelancers", description: "Recruit on your own schedule from anywhere: source candidates for our open roles and earn for every successful placement." },
        { icon: HandshakeIcon, title: "Dedicated support", description: "A partner success team and tooling to help you scale." },
      ]}
      steps={[
        { title: "Apply", description: "Tell us about your organisation and goals." },
        { title: "Onboard", description: "Get set up with tools, training and support." },
        { title: "Collaborate", description: "Bring talent or employers onto the platform." },
        { title: "Grow", description: "Scale placements and earn through the partnership." },
      ]}
      closingTitle="Let's build hiring together"
      closingSubtitle="Join the RecruitKr partner network and grow with us."
    />
  );
}

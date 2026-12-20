import type { Metadata } from "next";
import { buildMetadata } from "@/lib/seo";
import SendResume from "@/screens/SendResume";

// The link shared on WhatsApp: title, line and image make the preview card.
export const metadata: Metadata = buildMetadata({
  title: "Send your resume",
  description: "Free for candidates. No login. Send your resume to RecruitKr in a minute and we'll match you to open jobs.",
  path: "/send-resume",
  image: "/send-resume/opengraph-image",
});

export default function Page() {
  return <SendResume />;
}

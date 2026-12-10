import type { Metadata, Viewport } from "next";
import { Inter, Sora } from "next/font/google";
import "@/index.css";
import AnalyticsTracker from "@/components/AnalyticsTracker";
import ApiKeepAlive from "@/components/ApiKeepAlive";
import JoinPrompt from "@/components/JoinPrompt";
import MobileBottomNav from "@/components/MobileBottomNav";
import QueryProvider from "@/components/QueryProvider";
import RexWidget from "@/components/rex/RexWidget";
import ThemeProvider from "@/components/ThemeProvider";
import { SiteContentProvider } from "@/components/site/SiteContentProvider";
import { Toaster } from "@/components/ui/toaster";
import { getContent, getPublishedContent } from "@/lib/siteContent";
import { themeCss, themeFontsHref } from "@/lib/siteContentCore";

// Body / UI text — Inter: clean, neutral, legible at every size.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
});

// Display / headings — Sora: geometric, confident, a little dramatic.
// Gives the whole site a distinct, modern voice (not the OS default font).
const sora = Sora({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-display",
});

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://www.recruitkr.com";

const SITE_NAME = "RecruitKr";

const TITLE =  "Find Jobs in India | Fresher, Remote & Private Jobs | RecruitKr";
const DESCRIPTION =
  "Find verified jobs across India including fresher jobs, private jobs, remote jobs, internships and work from home opportunities. Apply directly with trusted employers on RecruitKr.";
export const viewport: Viewport = {
  themeColor: "#264a7f",
  width: "device-width",
  initialScale: 1,
};

const baseMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),

  title: {
    default: TITLE,
    template: "%s | RecruitKr",
  },

  description: DESCRIPTION,

  applicationName: SITE_NAME,

  authors: [
    {
      name: SITE_NAME,
      url: SITE_URL,
    },
  ],

  generator: "Next.js",

  keywords: [
  "jobs in india",
  "latest jobs",
  "private jobs",
  "government jobs",
  "fresher jobs",
  "internships",
  "remote jobs",
  "work from home jobs",
  "part time jobs",
  "full time jobs",
  "job portal india",
  "recruitment",
  "career opportunities",
  "RecruitKr",
],

  // No site-wide canonical here: it would be inherited by any page that forgets
  // its own and declare that page a duplicate of the homepage. Pages set theirs
  // through buildMetadata (src/lib/seo.ts).

  // Google Search Console ownership. Emitted as
  // <meta name="google-site-verification" content="..."> on every page, which
  // is what Search Console's "HTML tag" method checks for. Keep it in the root
  // layout: verification is re-checked periodically.
  verification: {
    google:  "5m8uJ9_amWtMM_haIq7hZqy0I0w309RJo19IbwgcDr0",
},
  

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  openGraph: {
    type: "website",
    locale: "en_IN",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: "/favicon.png",
        alt: SITE_NAME,
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    site: "@Recruitkr",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/favicon.png"],
  },

  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
};

// Identical to baseMetadata unless a favicon is published in Site Studio.
export async function generateMetadata(): Promise<Metadata> {
  const { favicon } = getContent(await getPublishedContent(), "brand", { favicon: "" });
  if (!favicon) return baseMetadata;
  return { ...baseMetadata, icons: { icon: [{ url: favicon }], shortcut: favicon, apple: favicon } };
}

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
      // No SearchAction: Google retired the sitelinks search box, and the
      // template URL was being crawled literally as /jobs?search={search_term_string}.
    },
    {
      // EmploymentAgency is an Organization (via LocalBusiness). Only facts
      // the site already publishes: Footer's office address, phone and socials.
      // shortcut: no geo / openingHours / aggregateRating yet, add when the team confirms them.
      "@type": "EmploymentAgency",
      name: SITE_NAME,
      // Per the /faqs page: "RecruitKr is operated by Anaagat Humanpower Private Limited".
      legalName: "Anaagat Humanpower Private Limited",
      description:
        "Recruitment agency in Jaipur, Rajasthan, connecting job seekers with verified jobs across India (free to apply) and providing recruitment, staffing and HR services to employers.",
      areaServed: [
        { "@type": "City", name: "Jaipur" },
        { "@type": "State", name: "Rajasthan" },
        { "@type": "Country", name: "India" },
      ],
      url: SITE_URL,
      logo: `${SITE_URL}/favicon.png`,
      image: {
        "@type": "ImageObject",
        url: `${SITE_URL}/images/hero/recruitkr-team-recruiters-jaipur.webp`,
        width: 1600,
        height: 900,
        caption: "RecruitKr recruiters reviewing candidate profiles together at the Jaipur office",
      },
      telephone: "+91-96363-15150",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Bhamashah Techno Hub, Sansthan Path, Jhalana Gram, Malviya Nagar",
        addressLocality: "Jaipur",
        addressRegion: "Rajasthan",
        postalCode: "302017",
        addressCountry: "IN",
      },
      sameAs: [
        "https://www.linkedin.com/company/recruitkr/",
        "https://www.instagram.com/recruitkr_official",
      ],
    },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Published Site Studio content ({} when none, or when the API is slow/down).
  const content = await getPublishedContent();
  const theme = themeCss(content);
  const fontsHref = themeFontsHref(content);
  // `suppressHydrationWarning` on <html> is required, not cosmetic: next-themes
  // writes the active theme onto <html> as a class from a blocking script before
  // React hydrates, so the client's className never matches the server's and
  // React logs a mismatch on every page load. Suppression applies to this
  // element's own attributes only — it does not hide mismatches in the tree.
  return (
    <html lang="en" className={`${inter.variable} ${sora.variable}`} suppressHydrationWarning>
      <body>
        {/* Site Studio theme: only rendered when one is published. */}
        {theme ? <style dangerouslySetInnerHTML={{ __html: theme }} /> : null}
        {fontsHref ? <link rel="stylesheet" href={fontsHref} /> : null}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd),
          }}
        />

        {/* Skip link: first focusable element on every page. Invisible until
            it receives keyboard focus, then drops in over the navbar so a
            keyboard / screen-reader user can jump past the nav to <main>. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-[#264a7f] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
        >
          Skip to content
        </a>
        <ThemeProvider>
          <QueryProvider>
            <AnalyticsTracker />
            <ApiKeepAlive />
            <JoinPrompt />
            <RexWidget />
            <SiteContentProvider initial={content}>{children}</SiteContentProvider>
            <MobileBottomNav />
            <Toaster />
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

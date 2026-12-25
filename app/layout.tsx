import { logoEntrance } from "@/lib/motion/logo-entrance";
import { SiteMotion } from "@/components/motion/SiteMotion";
import type { Metadata } from "next";
// Fonts are self-hosted (YCN-FONTS-LOCAL-01): same files and rules next/font/google
// produced, served from public/fonts so the build never downloads from Google.
import "./fonts.css";
import "./globals.css";
import "./ycn-orbital-glow.css";
import "./ycn-r2.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd } from "@/components/JsonLd";
import { ThemeProvider } from "@/components/ThemeProvider";
import { isCinematicEnabled, isMotionEnabled } from "@/lib/motion/config";

const MOTION_PREPAINT_SCRIPT =
  '(function(){try{if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches){var r=document.documentElement;r.classList.add("ycn-motion-ready");if(r.classList.contains("cinematic")){var hero=new URLSearchParams(location.search).get("hero");if(/^[123]$/.test(hero))r.dataset.heroPreview=hero;}setTimeout(function(){r.classList.remove("ycn-motion-ready");},1500);}}catch(e){}})();';

export const metadata: Metadata = {
  metadataBase: new URL("https://ycnlabs.com"),
  title: {
    default: "YCN Labs — Websites and software. Built around your business.",
    template: "%s | YCN Labs",
  },
  description:
    "We turn business problems into digital products that help customers act, teams work clearly, and the business keep moving.",
  keywords: [
    "business websites",
    "web applications",
    "software products",
    "business automation",
    "systems integration",
    "YCN Labs",
  ],
  authors: [{ name: "YCN Labs" }],
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "https://ycnlabs.com",
    siteName: "YCN Labs",
    title: "YCN Labs — Websites and software. Built around your business.",
    description:
      "We turn business problems into digital products that help customers act, teams work clearly, and the business keep moving.",
    images: [
      {
        url: "/brand/ycn-og-1200x630.jpg",
        width: 1200,
        height: 630,
        alt: "YCN Labs — Websites and software. Built around your business.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "YCN Labs — Websites and software. Built around your business.",
    description:
      "We turn business problems into digital products that help customers act, teams work clearly, and the business keep moving.",
    images: ["/brand/ycn-og-1200x630.jpg"],
  },
  icons: {
    icon: [
      { url: "/brand/favicon.ico", sizes: "any" },
      { url: "/brand/ycn-favicon-32.png", type: "image/png", sizes: "32x32" },
    ],
    apple: [
      { url: "/brand/ycn-icon-180.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const orgSchema = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: "YCN Labs",
    url: "https://ycnlabs.com",
    logo: "https://ycnlabs.com/brand/ycn-logo-dark-transparent-448.png",
    description:
      "Websites, web applications, and software products built around your business.",
  };

  return (
    <html lang="en" suppressHydrationWarning className={isCinematicEnabled() ? "scroll-smooth cinematic" : "scroll-smooth"}>
      <head>
        {/* Preload the Latin files, as next/font/google did for subsets: ["latin"]. */}
        <link rel="preload" href="/fonts/inter/inter-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/space-grotesk/space-grotesk-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <JsonLd data={orgSchema} />
        {isMotionEnabled() && (
          <script dangerouslySetInnerHTML={{
            __html: MOTION_PREPAINT_SCRIPT + (isCinematicEnabled() ? logoEntrance : ""),
          }} />
        )}
      </head>
      <body className="ycn-font-vars font-sans antialiased min-h-screen flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:px-4 focus:py-2 focus:bg-[var(--action-blue)] focus:text-[var(--text-on-action)] focus:rounded-md focus:shadow-lg focus:outline-none"
          >
            Skip to main content
          </a>
          <Header />
          <main id="main-content" className="flex-grow">
            {children}
          </main>
          <Footer />
          {isCinematicEnabled() && <SiteMotion />}
        </ThemeProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { OPENER_HEAD_SCRIPT } from "@/lib/homepage/opener";
import { Playfair_Display, Source_Serif_4, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/nav";
import { Footer } from "@/components/footer";
import { siteUrl } from "@/lib/article-metadata";

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["700", "900"],
  variable: "--font-display",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["300", "400", "600"],
  variable: "--font-body",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  // "700" added for the PRESS WIRE ticker (breaking-ticker.tsx): its
  // font-weight:700 needs a true bold face, not browser-synthesized bold —
  // the WCAG large-text contrast pass on cream-on-orange (3.011:1) depends
  // on rendering as genuinely bold, not just fatter via faux-bold skew.
  weight: ["400", "500", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "Sandbox Daily — News · Tech · Sport",
  description:
    "The intelligence of a broadsheet, the urgency of a live broadcast, the data depth of a financial terminal.",
  alternates: { types: { "application/rss+xml": "/feed.xml" } },
  openGraph: { siteName: "Sandbox Daily", type: "website", locale: "en_GB" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${sourceSerif.variable} ${ibmPlexMono.variable}`}
      // data-theme is stamped by the inline script below BEFORE hydration, so
      // the server HTML (no attribute) and the client's first paint disagree
      // on purpose — suppress the attribute-mismatch warning for this element.
      suppressHydrationWarning
    >
      <head>
        {/* Pre-paint theme stamp: runs before first paint so there is never a
            flash of the wrong stock. The NIGHT edition is the house default
            (SanSan's call); a stored toggle choice beats it. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("sd-theme");if(t!=="dark"&&t!=="light")t="dark";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}`,
          }}
        />
        {/* Pre-paint arrival stamp: the front page's entrance curtain plays
            once per tab, only when the tab opens on the front page, and
            never under reduced motion. Stamped here so a repeat visit never
            flashes the curtain. `?opener` in the address replays it, for review. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var d=document.documentElement,k="sd-arrived";if(location.pathname!=="/"||(sessionStorage.getItem(k)&&!/[?&]opener\\b/.test(location.search))||matchMedia("(prefers-reduced-motion: reduce)").matches){d.dataset.arrived="1"}sessionStorage.setItem(k,"1")}catch(e){document.documentElement.dataset.arrived="1"}${OPENER_HEAD_SCRIPT}`,
          }}
        />
      </head>
      <body className="bg-cream text-ink antialiased">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-ink focus:text-cream focus:px-4 focus:py-2 focus:rounded-sharp font-mono text-meta uppercase tracking-mono-wide"
          >
            Skip to content
          </a>
          <Nav />
          <main id="main-content" className="pt-16">{children}</main>
          <Footer />
        </body>
    </html>
  );
}

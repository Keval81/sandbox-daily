import Link from "next/link";
import { CONTACT_EMAIL, INFO_PAGES_ENABLED } from "@/lib/site/publisher";

export function Footer() {
  return (
    <footer className="sd-chrome bg-ink py-16">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-12 px-6 md:grid-cols-2">
        <div>
          <p className="font-display text-xl font-black uppercase tracking-tight text-cream">
            Sandbox Daily
          </p>
          <p className="font-mono text-meta uppercase tracking-mono text-grey mt-2">
            News · Tech · Sport · Features
          </p>
        </div>
        <div>
          <p className="font-mono text-meta uppercase tracking-mono-wide text-grey mb-4">
            Sections
          </p>
          <div className="flex flex-col gap-2">
            <Link href="/news" className="font-mono text-meta uppercase tracking-mono text-cream hover:text-orange transition-colors cursor-pointer">News</Link>
            <Link href="/tech" className="font-mono text-meta uppercase tracking-mono text-cream hover:text-cream/70 transition-colors cursor-pointer">Tech</Link>
            <Link href="/sport" className="font-mono text-meta uppercase tracking-mono text-cream hover:text-accent transition-colors cursor-pointer">Sport</Link>
            <Link href="/features" className="font-mono text-meta uppercase tracking-mono text-cream hover:text-orange transition-colors cursor-pointer">Features</Link>
            <Link href="/pulse" className="font-mono text-meta uppercase tracking-mono text-cream hover:text-accent transition-colors cursor-pointer">Planet Pulse</Link>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1440px] px-6 mt-12 pt-8 border-t border-grey/20">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 font-mono text-meta-sm uppercase tracking-mono-wide text-grey">
          <p>&copy; 2026 Sandbox Daily</p>
          {INFO_PAGES_ENABLED && (
            <>
              <Link href="/about" className="text-cream hover:text-orange transition-colors">About</Link>
              <Link href="/privacy" className="text-cream hover:text-orange transition-colors">Privacy</Link>
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-cream hover:text-orange transition-colors">Contact</a>
            </>
          )}
        </div>
        <p className="mt-4 max-w-[70ch] font-mono text-meta-sm tracking-mono text-grey">
          Written with AI, approved by a human editor. Illustrations are AI-generated.
        </p>
        <a
          href="https://digitalinroads.com"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Made in partnership with Digital Inroads"
          className="mt-6 inline-flex items-center gap-3 font-mono text-meta-sm uppercase tracking-mono-wide text-grey opacity-85 transition-opacity hover:opacity-100"
        >
          <span>Made in partnership with</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- a 6 KB SVG wordmark; nothing for the optimiser to do */}
          <img src="/images/brand/digital-inroads-logo.svg" alt="Digital Inroads" className="h-6 w-auto" />
        </a>
      </div>
    </footer>
  );
}

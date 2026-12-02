import Link from "next/link";
import { getPulseSnapshot } from "@/lib/pulse/snapshot";
import { deriveHeroStatus } from "@/lib/pulse/hero";

export async function Footer() {
  // Same 600s in-process cache as /pulse and the homepage hero — no new
  // upstream traffic. deriveHeroStatus is reused rather than re-derived so
  // the footer can never state a number the hero would refuse to show.
  const snapshot = await getPulseSnapshot();
  const status = deriveHeroStatus(snapshot, Date.parse(snapshot.generatedAt));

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
          {status.indexChips.length > 0 && (
            <p className="font-mono text-meta uppercase tracking-mono mt-2">
              <Link href="/pulse" className="text-grey hover:text-accent transition-colors">
                planet pulse:{" "}
                {status.indexChips.map((c, i) => (
                  <span key={c.layerId}>
                    {i > 0 && " · "}{c.label} index{" "}
                    <span style={{ color: c.color }}>{c.score}</span>
                  </span>
                ))}
              </Link>
            </p>
          )}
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
        <p className="font-mono text-meta-sm uppercase tracking-mono-wide text-grey">
          &copy; 2026 Sandbox Daily
        </p>
      </div>
    </footer>
  );
}

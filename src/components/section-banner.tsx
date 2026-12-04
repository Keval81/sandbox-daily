import Link from "next/link";
import type { Vertical } from "@/lib/types";
import { verticals } from "@/lib/verticals";

/** Ticks sit on the ink banner, so tech uses cream where the rail uses ink. */
const BANNER_TICK: Record<Vertical, string> = {
  news: "var(--color-orange)",
  tech: "var(--color-cream)",
  sport: "var(--color-accent)",
  features: "var(--color-orange)",
};

export function SectionBanner({
  vertical,
  as: Heading = "h2",
  linked = false,
}: {
  vertical: Vertical;
  as?: "h1" | "h2";
  linked?: boolean;
}) {
  const config = verticals[vertical];
  return (
    <div className="section-banner" style={{ borderTopColor: BANNER_TICK[vertical] }}>
      <div className="section-banner-inner">
        <Heading className="section-banner-title">{config.label}</Heading>
        {linked && (
          <Link href={config.route} className="section-banner-link font-mono">
            All <span className="section-banner-link-name">{config.label.toLowerCase()}</span> →
          </Link>
        )}
      </div>
    </div>
  );
}

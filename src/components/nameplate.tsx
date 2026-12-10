import Link from "next/link";
import { FolioRow } from "@/components/folio-row";
import { MastheadScene } from "@/components/masthead-scene";
import { ThemeToggle } from "@/components/theme-toggle";
import { verticals } from "@/lib/verticals";
import type { WeatherReading } from "@/lib/folio/weather";
import type { Vertical } from "@/lib/types";

const RAIL_ORDER: Vertical[] = ["news", "tech", "sport", "features"];

/** Tick colours are literal print swatches on paper, so tech can't use its
 *  cream `navIndicator` here — cream-on-paper is invisible. Ink stands in. */
const RAIL_TICK: Record<Vertical, string> = {
  news: "var(--color-orange)",
  tech: "var(--color-ink)",
  sport: "var(--color-green)",
  features: "var(--color-orange)",
};

/**
 * The printed masthead, top of the front page (Day Edition): the nameplate
 * set over its layered artwork, then the folio line (client — it ticks), then the section
 * rail, closed by the broadsheet double rule. Server component; FolioRow is
 * the one client island inside it.
 */
export function Nameplate({
  folioSeedEpochMs,
  weather,
}: {
  folioSeedEpochMs: number;
  weather: WeatherReading | null;
}) {
  return (
    <header className="masthead">
      <div className="masthead-plate">
        <MastheadScene />
        <h1 className="masthead-title" aria-label="Sandbox Daily">
          <span aria-hidden>
            Sandbo
            {/* eslint-disable-next-line @next/next/no-img-element -- the opener draws the same file; they must share one cached copy */}
            <span className="title-x-slot"><img className="title-x" src="/images/masthead/seller-x.webp" alt="" width={451} height={640} /></span> <em>Daily</em>
          </span>
        </h1>
      </div>

      <FolioRow seedEpochMs={folioSeedEpochMs} weather={weather} />

      <nav className="masthead-rail" aria-label="Sections">
        {RAIL_ORDER.map((v) => (
          <Link key={v} href={verticals[v].route} className="masthead-rail-link font-mono">
            <span className="masthead-rail-tick" style={{ background: RAIL_TICK[v] }} aria-hidden />
            {verticals[v].label}
          </Link>
        ))}
        <Link href="/pulse" className="masthead-rail-link font-mono">
          <span className="masthead-rail-tick" style={{ background: "var(--color-accent)" }} aria-hidden />
          PULSE
        </Link>
        <ThemeToggle />
      </nav>
    </header>
  );
}

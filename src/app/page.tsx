import { getAllArticles } from "@/lib/articles";
import { selectHomepage } from "@/lib/homepage/select";
import { getTickerHeadlines } from "@/lib/radar/ticker";
import { VerticalStrip } from "@/components/vertical-strip";
import { SubscribeStrip } from "@/components/subscribe-strip";
import { getPulseSnapshot } from "@/lib/pulse/snapshot";
import { getLondonWeather } from "@/lib/folio/weather";
import { getMarketQuotes } from "@/lib/markets/quotes";
import { NightHero, type HeroArticle } from "@/components/night-hero";
import { Arrival } from "@/components/arrival";
import { arrivalFrames } from "@/lib/homepage/arrival";
import { GlobeTexturePreload } from "@/components/pulse/globe-texture-preload";

/** Must match REVALIDATE_SECONDS in @/lib/pulse/freshness — Next statically
 *  analyses this segment export, so it has to be a literal, not an import. */
export const revalidate = 600;

export default async function Home() {
  // One pass decides the whole page. Nothing below may reach for an article on
  // its own — that independence is what printed the lead story four times.
  const articles = getAllArticles();
  const { hero, sections } = selectHomepage(articles);
  // Same fields the section cards build their hrefs from (article-card.tsx:
  // `/${article.category}/${article.slug}`) — kept in sync by construction, not
  // by convention, since both read off the same Article shape. Only the lead
  // (index 0) carries its standfirst through — HeroFrontPage renders it as
  // THE LEAD's two-column dek; the other three are the thumbnail briefs.
  const heroArticles: HeroArticle[] = hero.map((a, i) => ({
    href: `/${a.category}/${a.slug}`,
    section: a.category,
    title: a.title,
    standfirst: i === 0 ? a.standfirst : undefined,
    thumb: a.heroImage,
  }));
  // Independent of each other, so fetched in parallel rather than one after
  // the other. getPulseSnapshot's own fetches are cached for 600s, shared
  // with /pulse — this is not a second upstream request. getLondonWeather is
  // its own 30-minute in-process cache (src/lib/folio/weather.ts); a keyless
  // third-party fetch that must never block or fail the page — null (segment
  // omitted downstream) is a legitimate result, not an error to handle here.
  const [breakingHeadlines, pulse, weather, markets] = await Promise.all([
    getTickerHeadlines(),
    getPulseSnapshot(),
    getLondonWeather(),
    getMarketQuotes(),
  ]);

  return (
    <>
      <Arrival frames={arrivalFrames(articles, 10)} />
      <GlobeTexturePreload />
      <NightHero
        snapshot={pulse}
        articles={heroArticles}
        weather={weather}
        wireHeadlines={breakingHeadlines}
        markets={markets}
      />
      {/* The perforated fold itself is inside NightHero now — nested in
         .night-hero so the ink background paints behind its dashes. */}

      {/* The section rows ARE the rest of the front page now. The INSIDE THE
         EDITION grid used to sit here showing the newest nine overall, which
         re-printed the hero's four and the tiles' top stories; below the fold
         should be previous stories by section, so the grid moved out (it still
         serves /news, /tech, /sport and /features). */}
      <VerticalStrip sections={sections} />
      <SubscribeStrip />
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { InfoPage } from "@/components/info-page";
import { CONTACT_EMAIL, INFO_PAGES_ENABLED } from "@/lib/site/publisher";

export const metadata: Metadata = {
  title: "About — Sandbox Daily",
  description: "How Sandbox Daily is made: written with AI, sourced in the open, approved by a human editor.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  if (!INFO_PAGES_ENABLED) notFound();
  return (
    <InfoPage kicker="About" title="A newspaper written with AI, edited by a person.">
      <p>
        Sandbox Daily covers news, tech, sport and features. We would rather tell you plainly how it is made than
        leave you to guess.
      </p>

      <h2>How a story is made</h2>
      <p>
        Software watches what established news outlets are reporting and ranks the stories several of them are
        running. A human editor chooses which ones to pursue and, on some, sets out the view the piece should argue.
        An AI model then researches the story from published reporting and writes the article.
      </p>
      <p>
        Nothing is published automatically. Every article is read and approved by the editor before it appears on
        the site.
      </p>

      <h2>Sources and quotations</h2>
      <p>
        We do not have reporters in the field. Our articles are built on the reporting of others, and each one lists
        its sources at the foot of the page so you can check them yourself. Quotations are checked against that
        source material before publication.
      </p>

      <h2>Illustrations</h2>
      <p>
        The pictures on our articles are AI-generated illustrations in a house comic style, including those showing
        public figures. They are drawings made to accompany a story. They are not photographs and do not record
        real events.
      </p>

      <h2>Opinion</h2>
      <p>
        Much of what we publish is analysis with a point of view. Where a piece argues a position, that position is
        the editor&apos;s.
      </p>

      <h2>Live data</h2>
      <p>
        <Link href="/pulse">Planet Pulse</Link> draws on public feeds from USGS, NASA and other agencies. Its list of active wars is reviewed by hand from
        published tallies, which are estimates. Market
        prices on the front page may be delayed and are shown for information only. They are not financial advice.
      </p>

      <h2>Corrections and contact</h2>
      <p>
        AI makes mistakes, and so do editors. If we have something wrong, tell us at{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we will correct it. The same address reaches us
        for anything else.
      </p>
      <p>
        How we handle your data is set out in our <Link href="/privacy">privacy notice</Link>.
      </p>
    </InfoPage>
  );
}

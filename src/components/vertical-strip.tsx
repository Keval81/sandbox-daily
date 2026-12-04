import { type Article, type Vertical } from "@/lib/types";
import { SectionBanner } from "@/components/section-banner";
import { SectionList } from "@/components/section-list";

const SECTION_ORDER: Vertical[] = ["news", "tech", "sport", "features"];

/**
 * Presentational by design: the homepage runs one selection pass
 * (@/lib/homepage/select) and hands each section what it may show, so a story
 * never prints twice on the front page.
 */
export function VerticalStrip({
  sections,
}: {
  sections: Record<Vertical, Article[]>;
}) {
  return (
    <div className="section-stack">
      {SECTION_ORDER.filter((v) => sections[v].length > 0).map((v) => (
        <section key={v} aria-label={v}>
          <SectionBanner vertical={v} linked />
          <SectionList articles={sections[v]} />
        </section>
      ))}
    </div>
  );
}

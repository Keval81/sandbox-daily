import { type Vertical } from "@/lib/types";
import { SectionBanner } from "@/components/section-banner";

interface HeroProps {
  vertical: Vertical;
  headline: string;
  standfirst: string;
  children?: React.ReactNode;
}

export function Hero({ vertical, headline, standfirst, children }: HeroProps) {
  return (
    <header className="section-head">
      <SectionBanner vertical={vertical} as="h1" />
      <div className="section-head-intro">
        <p className="section-head-tagline">{headline}</p>
        <p className="section-head-standfirst">{standfirst}</p>
        {children}
      </div>
    </header>
  );
}

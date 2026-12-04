import Image from "next/image";
import Link from "next/link";
import type { Article } from "@/lib/types";

const PER_SECTION = 4;

export function SectionList({ articles }: { articles: Article[] }) {
  const stories = articles.slice(0, PER_SECTION);
  if (stories.length === 0) return null;
  return (
    <div className="section-list">
      {stories.map((article, i) => (
        <Link
          key={article.slug}
          href={`/${article.category}/${article.slug}`}
          className={i === 0 ? "story-row story-row--first" : "story-row"}
        >
          {article.heroImage && (
            <span className="story-row-thumb">
              <Image
                src={article.heroImage}
                alt=""
                fill
                sizes={i === 0 ? "(max-width: 899px) 100vw, 36vw" : "(max-width: 899px) 96px, 22vw"}
                className="object-cover"
              />
            </span>
          )}
          <span className="story-row-text">
            <span className="story-row-title">
              {article.subjectName ? `Spotlight: ${article.subjectName}. ` : ""}
              {article.title}
            </span>
            {i === 0 && article.standfirst && (
              <span className="story-row-standfirst">{article.standfirst}</span>
            )}
          </span>
        </Link>
      ))}
    </div>
  );
}

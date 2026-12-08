"use client";

import { useEffect, useState } from "react";
import { formatChange, MARKETS_REVALIDATE_SECONDS, type Quote } from "@/lib/markets/quotes";

const direction = (changePct: number): "up" | "down" | "flat" => {
  const rounded = Number(changePct.toFixed(2));
  if (rounded > 0) return "up";
  if (rounded < 0) return "down";
  return "flat";
};

const ARROW = { up: "▲", down: "▼", flat: "–" } as const;
const SPOKEN = { up: "up", down: "down", flat: "unchanged" } as const;

function QuoteRun({ quotes, hidden = false }: { quotes: Quote[]; hidden?: boolean }) {
  return (
    <ul className="markets-ticker__run" aria-hidden={hidden || undefined}>
      {quotes.map((q) => {
        const dir = direction(q.changePct);
        return (
          <li key={q.label} className="markets-ticker__item">
            <span className="markets-ticker__label">{q.label}</span>
            <span className="markets-ticker__price">{q.price}</span>
            <span className={`markets-ticker__change markets-ticker__change--${dir}`}>
              <span aria-hidden>{ARROW[dir]}</span>
              <span className="sr-only">{SPOKEN[dir]}</span> {formatChange(q.changePct)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function MarketsTicker({ initial }: { initial: Quote[] }) {
  const [quotes, setQuotes] = useState(initial);

  useEffect(() => {
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/markets");
        if (!res.ok) return;
        const next = (await res.json()) as Quote[];
        if (Array.isArray(next) && next.length > 0) setQuotes(next);
      } catch {
        // Keep showing the last prices; the next tick tries again.
      }
    };
    void refresh();
    const timer = setInterval(refresh, MARKETS_REVALIDATE_SECONDS * 1000);
    return () => clearInterval(timer);
  }, []);

  if (quotes.length === 0) return null;

  return (
    <div className="sd-chrome markets-ticker" role="region" aria-label="Markets">
      <div className="markets-ticker__inner">
        <span className="markets-ticker__title">Markets</span>
        <div className="markets-ticker__window">
          <div className="markets-ticker__track">
            <QuoteRun quotes={quotes} />
            <QuoteRun quotes={quotes} hidden />
          </div>
        </div>
      </div>
    </div>
  );
}

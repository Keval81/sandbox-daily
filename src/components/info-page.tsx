import type { ReactNode } from "react";

export function InfoPage({ kicker, title, children }: { kicker: string; title: string; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-[1440px] px-6 py-16 md:py-24">
      <p className="font-mono text-meta uppercase tracking-mono-wide text-orange">{kicker}</p>
      <h1 className="mt-4 max-w-[20ch] font-display text-4xl font-black leading-tight md:text-6xl">{title}</h1>
      <div className="info-page mt-10 max-w-reading font-body text-body-lg leading-reading">{children}</div>
    </section>
  );
}

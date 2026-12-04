"use client";

import { useCallback, useEffect } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";

/** Must outlast the CSS: the flick, the hold and the lift in globals.css. */
const ARRIVAL_MS = 2400;

const markArrived = (): void => {
  document.documentElement.dataset.arrived = "1";
};

/**
 * The front page's entrance: the day's illustrations flick past under the
 * nameplate, then the curtain lifts. Once per tab — the pre-paint script in
 * layout.tsx hides it on a repeat visit and under reduced motion, and the CSS
 * lifts it on its own, so a failed script never leaves the page covered.
 */
export function Arrival({ frames }: { frames: string[] }) {
  useEffect(() => {
    const id = setTimeout(markArrived, ARRIVAL_MS);
    return () => clearTimeout(id);
  }, []);
  const skip = useCallback(() => markArrived(), []);

  return (
    <div className="arrival" aria-hidden onClick={skip}>
      <div className="arrival-inner">
        {frames.length > 0 && (
          <div className="arrival-flick">
            {frames.map((src, i) => (
              <Image
                key={src}
                src={src}
                alt=""
                width={480}
                height={270}
                sizes="240px"
                loading="eager"
                className="arrival-frame"
                style={{ "--i": i } as CSSProperties}
              />
            ))}
          </div>
        )}
        <p className="arrival-title">
          Sandbox <em>Daily</em>
        </p>
        <p className="arrival-line font-mono">Printed nightly · Fact-checked</p>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";

/** Must outlast the CSS: the flick, the hold and the lift in globals.css. */
const ARRIVAL_MS = 2400;

const markArrived = (): void => {
  document.documentElement.dataset.arrived = "1";
};

// Inline, not in the stylesheet: if the stylesheet is late or stale these
// would otherwise render as a stack of pictures on top of the page.
const CURTAIN: CSSProperties = { position: "fixed", inset: 0, zIndex: 1000, background: "#14110F" };
const FLICK: CSSProperties = { position: "relative" };
const FRAME: CSSProperties = { position: "absolute", opacity: 0 };

/**
 * The front page's entrance: the day's illustrations flick past under the
 * nameplate, then the curtain lifts. Once per tab — the pre-paint script in
 * layout.tsx hides it on a repeat visit and under reduced motion, and the CSS
 * lifts it on its own, so a failed script never leaves the page covered.
 */
export function Arrival({ frames }: { frames: string[] }) {
  const [done, setDone] = useState(false);
  const finish = useCallback(() => {
    markArrived();
    setDone(true);
  }, []);
  useEffect(() => {
    const id = setTimeout(finish, ARRIVAL_MS);
    return () => clearTimeout(id);
  }, [finish]);

  if (done) return null;

  return (
    <div className="arrival" aria-hidden onClick={finish} style={CURTAIN}>
      <div className="arrival-inner">
        {frames.length > 0 && (
          <div className="arrival-flick" style={FLICK}>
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
                style={{ ...FRAME, "--i": i } as CSSProperties}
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

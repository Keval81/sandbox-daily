"use client";

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";

/** Must outlast the CSS: the flick, the hold and the lift in globals.css. */
const ARRIVAL_MS = 2500;

const markArrived = (): void => {
  document.documentElement.dataset.arrived = "1";
};

// Inline, not in the stylesheet: if the stylesheet is late or stale these
// would otherwise render as a stack of pictures on top of the page.
const CURTAIN: CSSProperties = { position: "fixed", inset: 0, zIndex: 1000, background: "#14110F" };
const FILL: CSSProperties = { position: "absolute", inset: 0 };
// Wider than the screen so the camera has room to travel across the shot.
const PAN: CSSProperties = { position: "absolute", top: 0, bottom: 0, left: "-9%", right: "-9%" };
const FRAME: CSSProperties = { ...FILL, width: "100%", height: "100%", objectFit: "cover", opacity: 0 };

/**
 * The front page's entrance: the day's illustrations flick past across the
 * whole screen behind the nameplate while the camera tracks across them, then
 * the curtain clears in the direction of travel to reveal the page. Once per tab — the pre-paint script in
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
      {frames.length > 0 && (
        <div className="arrival-flick" style={PAN}>
          {frames.map((src, i) => (
            <Image
              key={src}
              src={src}
              alt=""
              width={960}
              height={540}
              // Half the viewport on purpose: each frame is on screen for a
              // fraction of a second behind a scrim, so sharpness is wasted
              // and ten full-width images would hold up the first paint.
              sizes="60vw"
              loading="eager"
              className="arrival-frame"
              style={{ ...FRAME, "--i": i } as CSSProperties}
            />
          ))}
        </div>
      )}
      <div className="arrival-scrim" style={FILL} />
      <div className="arrival-inner">
        <p className="arrival-title">
          Sandbox <em>Daily</em>
        </p>
        <p className="arrival-line font-mono">Printed nightly · Fact-checked</p>
      </div>
    </div>
  );
}

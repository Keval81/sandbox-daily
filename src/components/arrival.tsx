"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";

/** Must outlast the CSS: the flick, the hold and the lift in globals.css. */
const ARRIVAL_MS = 1950;
/** Second aim, by which time the webfont has swapped in. */
const DOCK_MEASURE_MS = 850;

/** Aims the curtain's nameplate at the page's own masthead, so one becomes
 *  the other. Without a masthead to land on the CSS falls back to a fade. */
const aimAtMasthead = (curtain: HTMLElement): void => {
  const from = curtain.querySelector<HTMLElement>(".arrival-title");
  const to = document.querySelector<HTMLElement>(".masthead-title");
  if (!from || !to) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (a.width === 0 || b.width === 0) return;
  // The nameplate may already be moving; undo its transform to get where it rests.
  const moved = new DOMMatrixReadOnly(getComputedStyle(from).transform);
  const rest = { left: a.left - moved.e, top: a.top - moved.f, width: a.width / moved.a };
  curtain.style.setProperty("--to-x", `${b.left - rest.left}px`);
  curtain.style.setProperty("--to-y", `${b.top - rest.top}px`);
  curtain.style.setProperty("--to-s", String(b.width / rest.width));
  curtain.style.setProperty("--to-c", getComputedStyle(to).color);
  curtain.style.setProperty("--to-o", "1");
};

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
 * the pictures dissolve and the nameplate travels up to become the masthead. Once per tab — the pre-paint script in
 * layout.tsx hides it on a repeat visit and under reduced motion, and the CSS
 * lifts it on its own, so a failed script never leaves the page covered.
 */
export function Arrival({ frames }: { frames: string[] }) {
  const [done, setDone] = useState(false);
  const curtain = useRef<HTMLDivElement>(null);
  const finish = useCallback(() => {
    markArrived();
    setDone(true);
  }, []);
  useEffect(() => {
    const takeAim = (): void => {
      if (curtain.current) aimAtMasthead(curtain.current);
    };
    // Once now so the move always has a target, once more when fonts have settled.
    takeAim();
    const aim = setTimeout(takeAim, DOCK_MEASURE_MS);
    const id = setTimeout(finish, ARRIVAL_MS);
    return () => {
      clearTimeout(aim);
      clearTimeout(id);
    };
  }, [finish]);

  if (done) return null;

  return (
    <div ref={curtain} className="arrival" aria-hidden onClick={finish} style={CURTAIN}>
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
          {/* The last picture, the one the curtain dissolves from, is always
              the planet: never a person, whatever the day's articles show. */}
          <img
            src="/images/pulse-globe-poster.webp"
            alt=""
            className="arrival-frame arrival-frame--end"
            style={{ ...FRAME, objectFit: "contain", background: "#14110F", "--i": frames.length } as CSSProperties}
          />
        </div>
      )}
      <div className="arrival-scrim" style={FILL} />
      <div className="arrival-inner">
        <p className="arrival-title">
          Sandbox <em>Daily</em>
        </p>
        <p className="arrival-line font-mono">The planet, fact-checked</p>
      </div>
    </div>
  );
}

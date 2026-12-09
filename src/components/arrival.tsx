"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";
import { MastheadScene } from "@/components/masthead-scene";
import { OPENER, flickDelays, sceneScale } from "@/lib/homepage/opener";

/** Second aim, by which time the webfont has swapped in. Before the settle starts. */
const AIM_AGAIN_MS = OPENER.settleAtMs - 150;

/** Aims the curtain at the page's own masthead: the scene at the masthead's
 *  artwork and the nameplate at its title, so each becomes the other. Without
 *  a masthead to land on the CSS falls back to a fade. */
const aimAtMasthead = (curtain: HTMLElement): void => {
  const scene = document.querySelector<HTMLElement>(".masthead .masthead-scene");
  if (scene) {
    const s = scene.getBoundingClientRect();
    if (s.width > 0 && s.height > 0) {
      curtain.style.setProperty("--sc-top", `${s.top}px`);
      curtain.style.setProperty("--sc-left", `${s.left}px`);
      curtain.style.setProperty("--sc-w", `${s.width}px`);
      curtain.style.setProperty(
        "--sc-s",
        String(sceneScale(s, { width: window.innerWidth, height: window.innerHeight - s.top }))
      );
      curtain.dataset.aimed = "1";
    }
  }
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
  curtain.style.setProperty("--to-o", "1");
};

const markArrived = (): void => {
  document.documentElement.dataset.arrived = "1";
};

// Inline, not in the stylesheet: if the stylesheet is late or stale these
// would otherwise render as a stack of pictures on top of the page.
const CURTAIN: CSSProperties = { position: "fixed", inset: 0, zIndex: 1000 };
const FILL: CSSProperties = { position: "absolute", inset: 0 };
// Wider than the screen so the camera has room to travel across the shot.
const PAN: CSSProperties = { position: "absolute", top: 0, bottom: 0, left: "-9%", right: "-9%" };
const FRAME: CSSProperties = { ...FILL, width: "100%", height: "100%", objectFit: "cover", opacity: 0 };

const SKIP_EVENTS = ["wheel", "touchmove", "keydown"] as const;

/**
 * The front page's entrance. The day's illustrations flick past behind the
 * nameplate, then give way to the masthead artwork filling the screen: the
 * planet rises, the skyline and the dunes come up in front of it at their own
 * speeds. The whole scene then draws up into the masthead's own spot and
 * stays there as the masthead, the nameplate travelling with it, while the
 * page rises in beneath. Nothing fades out. Once per tab (the pre-paint
 * script in layout.tsx hides it on a repeat visit and under reduced motion);
 * a tap, a scroll or a key skips it.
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
    const aim = setTimeout(takeAim, AIM_AGAIN_MS);
    const id = setTimeout(finish, OPENER.totalMs);
    SKIP_EVENTS.forEach((type) => window.addEventListener(type, finish, { once: true, passive: true }));
    return () => {
      clearTimeout(aim);
      clearTimeout(id);
      SKIP_EVENTS.forEach((type) => window.removeEventListener(type, finish));
    };
  }, [finish]);

  if (done) return null;

  const delays = flickDelays(frames.length);

  return (
    <div ref={curtain} className="arrival" aria-hidden onClick={finish} style={CURTAIN}>
      {delays.length > 0 && (
        <div className="arrival-flick" style={PAN}>
          {delays.map((delay, i) => (
            <Image
              key={frames[i]}
              src={frames[i]}
              alt=""
              width={960}
              height={540}
              // Half the viewport on purpose: each frame is on screen for a
              // fraction of a second behind a scrim, so sharpness is wasted
              // and full-width images would hold up the first paint.
              sizes="60vw"
              loading="eager"
              className="arrival-frame"
              style={{ ...FRAME, animationDelay: `${delay}ms` }}
            />
          ))}
        </div>
      )}
      <div className="arrival-scrim" style={FILL} />
      <div className="arrival-scene">
        <MastheadScene />
      </div>
      <div className="arrival-inner">
        <p className="arrival-title">
          Sandbox <em>Daily</em>
        </p>
        <p className="arrival-line font-mono">The planet, fact-checked</p>
      </div>
    </div>
  );
}

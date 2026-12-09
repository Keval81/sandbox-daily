import type { CSSProperties } from "react";
import Image from "next/image";
import { MastheadScene } from "@/components/masthead-scene";
import { OPENER_BODY_SCRIPT, flickDelays } from "@/lib/homepage/opener";

// Inline, not in the stylesheet: if the stylesheet is late or stale these
// would otherwise render as a stack of pictures on top of the page.
const CURTAIN: CSSProperties = { position: "fixed", inset: 0, zIndex: 1000 };
const FILL: CSSProperties = { position: "absolute", inset: 0 };
// Wider than the screen so the camera has room to travel across the shot.
const PAN: CSSProperties = { position: "absolute", top: 0, bottom: 0, left: "-9%", right: "-9%" };
const FRAME: CSSProperties = { ...FILL, width: "100%", height: "100%", objectFit: "cover", opacity: 0 };

/**
 * The front page's entrance. The day's illustrations flick past behind the
 * nameplate, then give way to the masthead artwork filling the screen: the
 * planet rises, the skyline and the dunes come up in front of it at their own
 * speeds. The whole scene then draws up into the masthead's own spot and
 * stays there as the masthead, the nameplate travelling with it, uncovering
 * the page beneath. Nothing fades out.
 *
 * All of the motion is CSS, placed from the screen size alone, and the
 * inline script below starts and ends it, so none of it waits on hydration.
 * Once per tab (the pre-paint script in layout.tsx hides it on a repeat
 * visit and under reduced motion); a tap, a scroll or a key skips it.
 */
export function Arrival({ frames }: { frames: string[] }) {
  const delays = flickDelays(frames.length);

  return (
    <div className="arrival" aria-hidden style={CURTAIN}>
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
              // fraction of a second behind a scrim, so sharpness is wasted.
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
      <script dangerouslySetInnerHTML={{ __html: OPENER_BODY_SCRIPT }} />
    </div>
  );
}

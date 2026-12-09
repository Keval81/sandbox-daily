import type { CSSProperties } from "react";
import { getImageProps } from "next/image";
import { getAllArticles } from "@/lib/articles";
import { arrivalFrames } from "@/lib/homepage/arrival";
import { openerBodyScript, openerMarkup } from "@/lib/homepage/opener";

// Inline, not in the stylesheet: if the stylesheet is late or stale the
// curtain's pictures would otherwise render stacked on top of the page.
const CURTAIN: CSSProperties = { position: "fixed", inset: 0, zIndex: 1000 };

/**
 * The site's entrance, on whichever page a visit starts. The day's
 * illustrations flick past behind the nameplate, then give way to the
 * masthead artwork filling the screen: the planet rises, the skyline and the
 * dunes come up in front of it at their own speeds. On the front page the
 * scene then draws up into the masthead's own spot and stays there; on any
 * other page it lifts away off the top. Either way the page rises in beneath.
 *
 * The curtain is served empty. Its inline script builds the contents only
 * when the opener is going to play, so a repeat visit downloads none of its
 * pictures, and runs the whole thing without waiting on hydration. Once per
 * visit, never in the back office or under reduced motion (the pre-paint
 * script in layout.tsx decides); a tap, a scroll or a key skips it.
 */
export function Arrival() {
  const frames = arrivalFrames(getAllArticles(), 9).map((src) => {
    // Half the viewport on purpose: each frame is on screen for a fraction
    // of a second behind a scrim, so sharpness is wasted.
    const { props } = getImageProps({ src, alt: "", width: 960, height: 540, sizes: "60vw" });
    return { src: props.src, srcSet: props.srcSet };
  });
  const script = `<script>${openerBodyScript(openerMarkup(frames))}</script>`;

  return (
    <div
      className="arrival"
      aria-hidden
      style={CURTAIN}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: script }}
    />
  );
}

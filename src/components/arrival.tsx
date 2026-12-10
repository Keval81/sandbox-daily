import type { CSSProperties } from "react";
import { getImageProps } from "next/image";
import { getAllArticles } from "@/lib/articles";
import { arrivalFrames } from "@/lib/homepage/arrival";
import { FLICK_SIZES, FRAMES_NEEDED, openerBodyScript, openerMarkup } from "@/lib/homepage/opener";

// Inline, not in the stylesheet: if the stylesheet is late or stale the
// curtain's pictures would otherwise render stacked on top of the page.
const CURTAIN: CSSProperties = { position: "fixed", inset: 0, zIndex: 1000 };

/**
 * The site's entrance, on whichever page a visit starts. The day's
 * illustrations flick past behind the nameplate, then give way to the
 * masthead artwork filling the screen: the skyline and the dunes come up
 * under a night sky at their own speeds. On the front page the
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
  const frames = arrivalFrames(getAllArticles(), FRAMES_NEEDED).map((src) => {
    const { props } = getImageProps({ src, alt: "", width: 1920, height: 1080, sizes: FLICK_SIZES });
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

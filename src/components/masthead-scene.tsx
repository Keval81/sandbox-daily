import { Fragment } from "react";
import Image from "next/image";

const LAYERS = ["sky", "city", "front"] as const;

/** Now and then something small crosses the sky, behind the skyline: a
 *  satellite on a slow steady pass, and far more rarely a saucer. Meant to
 *  be noticed on the tenth visit, not the first. Pure CSS; see globals.css. */
function Flybys() {
  return (
    <>
      <svg className="masthead-flyby masthead-flyby--satellite" viewBox="0 0 22 10" width="22" height="10">
        <path d="M1 3h6v4H1zM15 3h6v4h-6z" fill="#3E6470" stroke="#14110F" strokeWidth="0.8" />
        <path d="M7 5h8" stroke="#14110F" strokeWidth="1" />
        <rect x="8.5" y="2" width="5" height="6" rx="1" fill="#EDE4CD" stroke="#14110F" strokeWidth="0.8" />
      </svg>
      <svg className="masthead-flyby masthead-flyby--saucer" viewBox="0 0 22 10" width="22" height="10">
        <path d="M7 5a4 4 0 0 1 8 0z" fill="#8FB3B0" stroke="#14110F" strokeWidth="0.8" />
        <ellipse cx="11" cy="6" rx="10" ry="2.6" fill="#EDE4CD" stroke="#14110F" strokeWidth="0.8" />
        <circle cx="5" cy="6" r="0.8" fill="#E75D31" />
        <circle cx="11" cy="6.6" r="0.8" fill="#E75D31" />
        <circle cx="17" cy="6" r="0.8" fill="#E75D31" />
      </svg>
    </>
  );
}

/**
 * The masthead artwork as three stacked planes: sky and planet, skyline,
 * dunes and newspaper seller. The front page's masthead and the opener both
 * render this, with the same files at the same size, so the opener's scene
 * can shrink into the masthead's and be swapped for it without a jump.
 */
export function MastheadScene({ className = "" }: { className?: string }) {
  return (
    <div className={`masthead-scene ${className}`} aria-hidden>
      {LAYERS.map((layer) => (
        <Fragment key={layer}>
        <Image
          src={`/images/masthead/${layer}.webp`}
          alt=""
          width={2000}
          height={500}
          // One pre-sized file per layer, not the optimiser: the opener and
          // the masthead must share a cached file, and they show it at
          // different sizes, which the optimiser would serve as two.
          unoptimized
          loading="eager"
          className={`masthead-scene-layer masthead-scene-layer--${layer}`}
        />
          {layer === "sky" && <Flybys />}
        </Fragment>
      ))}
    </div>
  );
}

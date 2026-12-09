import Image from "next/image";

const LAYERS = ["sky", "city", "front"] as const;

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
        <Image
          key={layer}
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
      ))}
    </div>
  );
}

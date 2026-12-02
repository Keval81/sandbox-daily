"use client";

import type { CSSProperties } from "react";
import type { LayerIndex } from "@/lib/pulse/types";

interface HazardIndexProps {
  index: LayerIndex;
  eventCount: number;
  fireDetections: number;
}

/**
 * The score is printed once and never animated. A JS count-up seeded with the
 * true value flashes it, drops to ~0 on the first frame and climbs back — the
 * number appears to be wrong twice before it settles. The arc sweeps instead, as
 * a CSS animation over the registered --pulse-pct property, which reduced motion
 * switches off without the number ever changing.
 */
export function HazardIndex({ index, eventCount, fireDetections }: HazardIndexProps) {
  return (
    <div className="pulse-index">
      <div
        className="pulse-gauge"
        role="img"
        aria-label={`Activity index ${index.score} out of 100`}
        // Custom properties are not in CSSProperties; the cast is the standard
        // escape hatch and keeps the value typed as a number.
        style={{ "--pulse-pct": index.score } as CSSProperties}
      >
        <span className="pulse-gauge-num">
          <b className="font-mono">{index.score}</b>
          <small>/ 100</small>
        </span>
      </div>

      <div className="pulse-index-meta">
        <span className="pulse-label">Activity index</span>
        <span className="pulse-index-sub">
          <span className="font-mono">{eventCount}</span> events ·{" "}
          <span className="font-mono">{fireDetections}</span>{" "}
          fire &amp; heat detections
        </span>
        <p className="pulse-index-note">
          A rough count-and-size measure of what the feeds report. Not a risk rating.
        </p>
      </div>
    </div>
  );
}

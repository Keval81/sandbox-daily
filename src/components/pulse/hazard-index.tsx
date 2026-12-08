"use client";

import type { CSSProperties } from "react";
import { activityLabel } from "@/lib/pulse/hazard-index";
import type { LayerIndex } from "@/lib/pulse/types";

interface HazardIndexProps {
  index: LayerIndex;
  /** "Activity index", or the topic the reader filtered to. */
  name: string;
  eventCount: number;
  /** Omitted when the score is for a filtered topic: the count would be of other things. */
  fireDetections?: number;
  explainOpen: boolean;
  onExplainToggle: (open: boolean) => void;
}

/**
 * The score is printed once and never animated. A JS count-up seeded with the
 * true value flashes it, drops to ~0 on the first frame and climbs back — the
 * number appears to be wrong twice before it settles. The arc sweeps instead, as
 * a CSS animation over the registered --pulse-pct property, which reduced motion
 * switches off without the number ever changing.
 */
export function HazardIndex({ index, name, eventCount, fireDetections, explainOpen, onExplainToggle }: HazardIndexProps) {
  return (
    <div className="pulse-index">
      <div
        className="pulse-gauge"
        role="img"
        aria-label={`${name} ${index.score} out of 100`}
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
        <span className="pulse-label">{name} · {index.label ?? activityLabel(index.score)}</span>
        <span className="pulse-index-sub">
          <span className="font-mono">{eventCount}</span> events
          {fireDetections !== undefined && (
            <>
              {" "}· <span className="font-mono">{fireDetections}</span> fire &amp; heat detections
            </>
          )}
        </span>
        <details
          className="pulse-explain"
          open={explainOpen}
          onToggle={(e) => onExplainToggle(e.currentTarget.open)}
        >
          <summary>What does this mean?</summary>
          {index.note ? (
            <p>{index.note}</p>
          ) : (
          <>
          <p>
            One number for how much is happening on the planet right now. It rises with how strong the worst
            current events are and how many serious ones there are at once.
          </p>
          <ul>
            <li><b>0–24</b> Quiet</li>
            <li><b>25–49</b> Typical: a normal week</li>
            <li><b>50–74</b> Busy: several serious events at once</li>
            <li><b>75–100</b> Exceptional</li>
          </ul>
          <p>
            Earthquakes, storms, floods and declared wildfires count in full. Routine satellite heat detections
            count for less. It measures activity in the feeds, not danger to you.
          </p>
          </>
          )}
        </details>
      </div>
    </div>
  );
}

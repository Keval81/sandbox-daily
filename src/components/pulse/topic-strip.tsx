"use client";

import type { CategoryMeta } from "@/lib/pulse/types";

export interface TopicSwitch {
  key: string;
  meta: CategoryMeta;
  count: number;
}

interface TopicStripProps {
  topics: TopicSwitch[];
  active: Set<string>;
  onSwitch: (key: string) => void;
}

/**
 * Phone only: one small switch per kind of pin, laid over the top of the
 * globe, so a reader can see what the colours are and turn each on or off
 * without opening the full panel.
 */
export function TopicStrip({ topics, active, onSwitch }: TopicStripProps) {
  if (topics.length === 0) return null;
  return (
    <div className="pulse-topics" role="group" aria-label="Show on the globe">
      {topics.map(({ key, meta, count }) => {
        const on = active.size === 0 || active.has(key);
        return (
          <button
            key={key}
            type="button"
            role="switch"
            aria-checked={on}
            className="pulse-topic"
            onClick={() => onSwitch(key)}
          >
            <span className="pulse-topic-dot" style={{ background: meta.color }} aria-hidden />
            {meta.label}
            <span className="font-mono">{count}</span>
          </button>
        );
      })}
    </div>
  );
}

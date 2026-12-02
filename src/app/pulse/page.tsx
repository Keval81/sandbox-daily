import type { Metadata } from "next";
import { getPulseSnapshot } from "@/lib/pulse/snapshot";
import { PulseClient } from "@/components/pulse/pulse-client";
import { PulseAttribution } from "@/components/pulse/pulse-attribution";
import { GlobeTexturePreload } from "@/components/pulse/globe-texture-preload";

/** Must match REVALIDATE_SECONDS in @/lib/pulse/freshness — Next statically
 *  analyses this segment export, so it has to be a literal, not an import. */
export const revalidate = 600;

export const metadata: Metadata = {
  title: "Planet Pulse — Sandbox Daily",
  description:
    "A globe of the past week's earthquakes and the past day's satellite fire and heat detections, from USGS and NASA.",
};

export default async function PulsePage() {
  const snapshot = await getPulseSnapshot();
  return (
    <>
      <GlobeTexturePreload />
      <PulseClient snapshot={snapshot} />
      <PulseAttribution />
    </>
  );
}

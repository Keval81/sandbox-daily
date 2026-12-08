import { WARS_REVIEWED, WARS_SOURCE_URL } from "@/lib/pulse/layers/wars.data";

const FIRMS_URL = "https://earthdata.nasa.gov/firms";

export function PulseAttribution() {
  return (
    <section
      aria-label="Data sources and limits"
      className="pulse-attribution"
    >
      <p className="pulse-attribution-text">
        Earthquakes: U.S. Geological Survey. Fire and heat detections: we acknowledge the use of
        data from NASA&rsquo;s FIRMS (
        <a href={FIRMS_URL} target="_blank" rel="noopener noreferrer">
          {FIRMS_URL}
        </a>
        ), part of NASA&rsquo;s ESDIS. Events: NASA EONET. Disaster alerts: GDACS. Active wars:{" "}
        <a href={WARS_SOURCE_URL} target="_blank" rel="noopener noreferrer">
          Wikipedia, List of ongoing armed conflicts
        </a>{" "}
        (CC BY-SA 4.0), with the Gaza toll from the Gaza Health Ministry; reviewed by hand, last on{" "}
        {WARS_REVIEWED}. War tolls are estimates and yearly figures count direct violent deaths only; pin positions are ours. Near-real-time
        data, may be incomplete or wrong. Indicative only. Not for emergency or safety use.
      </p>
    </section>
  );
}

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
        ), part of NASA&rsquo;s ESDIS. Events: NASA EONET. Disaster alerts: GDACS. Near-real-time
        data, may be incomplete or wrong. Indicative only. Not for emergency or safety use.
      </p>
    </section>
  );
}

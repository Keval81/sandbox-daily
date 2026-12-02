import { ImageResponse } from "next/og";

export const alt = "Sandbox Daily — News · Tech · Sport";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 80px",
          background: "#111111",
          color: "#F5EED8",
          fontFamily: "serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 6, color: "#E75D31" }}>NEWS · TECH · SPORT · FEATURES</div>
        <div style={{ display: "flex", fontSize: 132, fontWeight: 900, letterSpacing: -3, marginTop: 20 }}>
          SANDBOX <span style={{ color: "#E75D31", fontStyle: "italic", marginLeft: 28 }}>DAILY</span>
        </div>
        <div style={{ display: "flex", height: 4, background: "#F5EED8", marginTop: 28 }} />
        <div style={{ display: "flex", fontSize: 30, marginTop: 28, color: "#F5EED8" }}>The planet, fact-checked.</div>
      </div>
    ),
    size
  );
}

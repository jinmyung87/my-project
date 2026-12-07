import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** 180×180 touch icon — same mark as the Header logo (full-bleed square; iOS rounds the corners itself). */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#c9a227" }}>
        <svg width="150" height="150" viewBox="0 0 32 32">
          <path d="M7 21l6-6 4 4 8-9" fill="none" stroke="#0f1b33" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="25" cy="10" r="2.2" fill="#0f1b33" />
        </svg>
      </div>
    ),
    size,
  );
}

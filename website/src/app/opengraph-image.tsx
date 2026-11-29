import { ImageResponse } from "next/og";
import { MARK_DOT, MARK_VIEWBOX, MARK_Z } from "@/components/brand/logo";

// The share picture for every page that has no cover of its own (brand 2026-11-29: Deep Purple, white, Electric Lime).
// Built once; no portal call, so it also works in the Docker build where the portal is not running. Uses the
// renderer's own font.
export const alt = "ZeronixTech: business IT, matched to your industry";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PURPLE = "#1b075c";
const LIME = "#c8ff00";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: PURPLE, padding: "72px 80px", color: "#ffffff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <svg width="72" height="70" viewBox={MARK_VIEWBOX}>
            <path d={MARK_Z} fill="#ffffff" />
            <rect {...MARK_DOT} fill={LIME} />
          </svg>
          <div style={{ display: "flex", fontSize: 50, fontWeight: 700, letterSpacing: -1, lineHeight: 1 }}>
            <span>Zeronix</span>
            <span style={{ color: LIME }}>Tech</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 72, lineHeight: 1.08, fontWeight: 700, display: "flex", flexWrap: "wrap", letterSpacing: -2 }}>
            Business IT, matched to&nbsp;<span style={{ color: LIME }}>your industry.</span>
          </div>
          <div style={{ fontSize: 30, color: "rgba(255,255,255,0.8)" }}>UAE-stock laptops, desktops, workstations and servers, with B2B pricing.</div>
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          {["Business-grade only", "UAE warranty", "VAT invoices"].map((t) => (
            <div key={t} style={{ display: "flex", background: "#493cd8", color: "#ffffff", borderRadius: 12, padding: "10px 22px", fontSize: 24, fontWeight: 600 }}>
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}

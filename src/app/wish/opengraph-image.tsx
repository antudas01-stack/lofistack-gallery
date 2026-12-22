import { ImageResponse } from "next/og";

export const alt = "Fireworks over a night sky and the year 2027";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** One round burst as SVG lines, fading out towards the tips. */
function burst(x: number, y: number, r: number, color: string, rays: number) {
  return Array.from({ length: rays }, (_, i) => {
    const angle = (i / rays) * Math.PI * 2;
    const reach = r * (i % 2 ? 0.72 : 1);
    const at = (d: number) => `${(x + Math.cos(angle) * d).toFixed(1)} ${(y + Math.sin(angle) * d + (d / r) ** 2 * r * 0.1).toFixed(1)}`;
    return `<path d="M${at(reach * 0.35)}L${at(reach * 0.8)}" stroke="${color}" stroke-opacity=".55" stroke-width="2.4" stroke-linecap="round"/><path d="M${at(reach * 0.86)}L${at(reach)}" stroke="${color}" stroke-width="4.5" stroke-linecap="round"/>`;
  }).join("");
}

/** What WhatsApp and Messenger show under a wish link. It never holds a name. */
export default function Image() {
  const art = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">${burst(170, 180, 150, "#ffd682", 30)}${burst(1040, 165, 135, "#ff9bb4", 26)}${burst(1010, 480, 88, "#be96ff", 22)}${burst(205, 490, 76, "#a9ecdf", 20)}</svg>`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#fff", background: "linear-gradient(#070b1f, #1d1540 55%, #5a2b4c)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- satori draws plain img tags only */}
        <img alt="" src={`data:image/svg+xml;base64,${Buffer.from(art).toString("base64")}`} width={1200} height={630} style={{ position: "absolute", top: 0, left: 0 }} />
        <div style={{ display: "flex", fontSize: 230, letterSpacing: -6, lineHeight: 1 }}>2027</div>
        <div style={{ display: "flex", fontSize: 44, color: "#f6d38b", marginTop: 18 }}>A New Year wish for you</div>
      </div>
    ),
    size,
  );
}

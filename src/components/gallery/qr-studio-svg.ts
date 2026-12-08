import type { QrMatrix } from "./qr-studio-encoder";

export type QrDotShape = "square" | "rounded" | "dots" | "soft";
export type QrEyeShape = "square" | "rounded" | "dot" | "leaf";
export type QrBadgeIcon = "mail" | "phone" | "chat";

export interface QrStyle {
  dots: QrDotShape;
  eyes: QrEyeShape;
  /** Code colour (hex). */
  fg: string;
  /** Second colour: the code fades from fg to fg2. */
  fg2?: string;
  /** Colour of the three corner eyes. Defaults to the code colour. */
  eye?: string;
  /** Background colour (hex). */
  bg: string;
}

export type QrLogo =
  | { kind: "badge"; letter?: string; icon?: QrBadgeIcon }
  | { kind: "image"; src: string };

export interface QrSvgOptions {
  style: QrStyle;
  /** Caption printed in a frame under the code. Leave empty for no frame. */
  frame?: string;
  /** Picture in the middle. Use error correction H with a logo. */
  logo?: QrLogo | null;
  /** Prefix for gradient ids; must be unique when several SVGs share a page. */
  idPrefix?: string;
  /** Pixel width written on the SVG (needed to rasterise it). */
  width?: number;
  /** Leave out the logo image (to draw it on a canvas yourself). */
  omitLogoImage?: boolean;
}

export interface QrSvg {
  svg: string;
  /** viewBox size. */
  width: number;
  height: number;
  /** Where an image logo sits, in viewBox units. */
  logoRect: { x: number; y: number; size: number; radius: number } | null;
}

const QUIET = 4;
const FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Bengali', 'Nirmala UI', Arial, sans-serif";

const f = (n: number) => String(Math.round(n * 1000) / 1000);

export function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** Rounded rectangle path; radii are [top-left, top-right, bottom-right, bottom-left]. */
function roundRect(x: number, y: number, w: number, h: number, r: readonly [number, number, number, number]) {
  const [tl, tr, br, bl] = r;
  let d = `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}`;
  if (tr) d += `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}`;
  d += `V${f(y + h - br)}`;
  if (br) d += `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}`;
  d += `H${f(x + bl)}`;
  if (bl) d += `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}`;
  d += `V${f(y + tl)}`;
  if (tl) d += `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}`;
  return d + "Z";
}

function circle(cx: number, cy: number, r: number) {
  return `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;
}

/** Side of the logo hole in modules, centred on the module grid. */
export function logoModules(size: number) {
  let side = Math.ceil(size * 0.2);
  if ((size - side) % 2 !== 0) side++;
  return side;
}

function eyePath(shape: QrEyeShape, ox: number, oy: number, corner: "tl" | "tr" | "bl") {
  // A fully round ring confuses some decoders when the modules are separate dots,
  // so "dot" keeps the rounded ring and only makes the centre round.
  const radii = (r: number): [number, number, number, number] => {
    if (shape === "square") return [0, 0, 0, 0];
    if (shape === "rounded" || shape === "dot") return [r, r, r, r];
    // Leaf: sharp at the outer corner and the corner facing the middle.
    return corner === "tl" ? [0, r, 0, r] : [r, 0, r, 0];
  };
  const big = shape === "leaf" ? 2.8 : 2.1;
  return {
    ring: roundRect(ox, oy, 7, 7, radii(big)) + roundRect(ox + 1, oy + 1, 5, 5, radii(big * 0.62)),
    ball:
      shape === "dot"
        ? circle(ox + 3.5, oy + 3.5, 1.5)
        : roundRect(ox + 2, oy + 2, 3, 3, radii(shape === "leaf" ? 1.45 : 1)),
  };
}

const BADGE_ICONS: Record<QrBadgeIcon, string> = {
  // Drawn on a 24 × 24 grid, stroked.
  mail: "M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6",
  phone: "M8 3.5h8a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5zM10.5 17.5h3",
  chat: "M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16.5h-8l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z",
};

/** Centres of the alignment patterns (same rule as the encoder). */
function alignmentCentres(version: number, size: number): Array<[number, number]> {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const pos = [6];
  for (let p = size - 7; pos.length < count; p -= step) pos.splice(1, 0, p);
  const out: Array<[number, number]> = [];
  for (const ay of pos) {
    for (const ax of pos) {
      const corner = (ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6);
      if (!corner) out.push([ax, ay]);
    }
  }
  return out;
}

/** Draws a QR matrix as a styled SVG. */
export function qrToSvg(qr: QrMatrix, options: QrSvgOptions): QrSvg {
  const { style, logo } = options;
  const id = (options.idPrefix ?? "qr").replace(/[^a-zA-Z0-9_-]/g, "") || "qr";
  const n = qr.size;

  const hole = logo ? logoModules(n) : 0;
  const holeStart = (n - hole) / 2;

  const inFinder = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const inHole = (x: number, y: number) =>
    hole > 0 && x >= holeStart && x < holeStart + hole && y >= holeStart && y < holeStart + hole;
  // Alignment patterns are drawn whole (like small eyes) instead of as separate dots,
  // which some decoders can't find when the code is small. Ones under the logo are left to the hole.
  const aligns = alignmentCentres(qr.version, n).filter(
    ([ax, ay]) => !(hole > 0 && ax + 2 >= holeStart && ax - 2 < holeStart + hole && ay + 2 >= holeStart && ay - 2 < holeStart + hole),
  );
  const inAlign = (x: number, y: number) => aligns.some(([ax, ay]) => Math.abs(x - ax) <= 2 && Math.abs(y - ay) <= 2);
  const on = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < n &&
    y < n &&
    qr.modules[y * n + x] === 1 &&
    !inFinder(x, y) &&
    !inHole(x, y) &&
    !inAlign(x, y);

  // ------------------------------------------------------------ modules
  let dots = "";
  for (let y = 0; y < n; y++) {
    if (style.dots === "square") {
      for (let x = 0; x < n; x++) {
        if (!on(x, y)) continue;
        let run = 1;
        while (on(x + run, y)) run++;
        dots += `M${x} ${y}h${run}v1h-${run}Z`;
        x += run - 1;
      }
      continue;
    }
    for (let x = 0; x < n; x++) {
      if (!on(x, y)) continue;
      if (style.dots === "dots") {
        dots += circle(x + 0.5, y + 0.5, 0.46);
      } else if (style.dots === "soft") {
        dots += roundRect(x + 0.06, y + 0.06, 0.88, 0.88, [0.3, 0.3, 0.3, 0.3]);
      } else {
        const up = on(x, y - 1);
        const down = on(x, y + 1);
        const left = on(x - 1, y);
        const right = on(x + 1, y);
        const r = 0.5;
        dots += roundRect(x, y, 1, 1, [
          !up && !left ? r : 0,
          !up && !right ? r : 0,
          !down && !right ? r : 0,
          !down && !left ? r : 0,
        ]);
      }
    }
  }

  // ------------------------------------------------------------ eyes
  const eyes = [
    eyePath(style.eyes, 0, 0, "tl"),
    eyePath(style.eyes, n - 7, 0, "tr"),
    eyePath(style.eyes, 0, n - 7, "bl"),
  ];
  const ringPath = eyes.map((e) => e.ring).join("");
  const ballPath = eyes.map((e) => e.ball).join("");

  const ar = style.eyes === "square" ? 0 : 1.4;
  let alignPath = "";
  for (const [ax, ay] of aligns) {
    alignPath += roundRect(ax - 2, ay - 2, 5, 5, [ar, ar, ar, ar]) + roundRect(ax - 1, ay - 1, 3, 3, [ar * 0.6, ar * 0.6, ar * 0.6, ar * 0.6]);
    alignPath +=
      style.dots === "dots" || style.eyes === "dot"
        ? circle(ax + 0.5, ay + 0.5, 0.5)
        : roundRect(ax, ay, 1, 1, style.dots === "square" ? [0, 0, 0, 0] : [0.3, 0.3, 0.3, 0.3]);
  }

  // ------------------------------------------------------------ layout (viewBox units = modules)
  const tile = n + QUIET * 2;
  const caption = options.frame?.trim() ?? "";
  const framed = caption.length > 0;
  const border = framed ? tile * 0.035 : 0;
  const band = framed ? tile * 0.17 : 0;
  const width = tile + border * 2;
  const height = tile + border + band;
  const ox = border + QUIET;
  const oy = border + QUIET;

  // One gradient across the whole code (module coordinates), another across the frame.
  const fade = Boolean(style.fg2);
  const codeFill = fade ? `url(#${id}-g)` : escapeXml(style.fg);
  const frameFill = fade ? `url(#${id}-f)` : escapeXml(style.fg);
  const eyeFill = style.eye ? escapeXml(style.eye) : codeFill;
  const bg = escapeXml(style.bg);

  const defs: string[] = [];
  if (fade) {
    const stops = `<stop offset="0" stop-color="${escapeXml(style.fg)}"/><stop offset="1" stop-color="${escapeXml(style.fg2 as string)}"/>`;
    defs.push(
      `<linearGradient id="${id}-g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n}" y2="${n}">${stops}</linearGradient>`,
      `<linearGradient id="${id}-f" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient>`,
    );
  }

  const parts: string[] = [];
  if (framed) {
    parts.push(`<rect width="${f(width)}" height="${f(height)}" rx="${f(tile * 0.08)}" fill="${frameFill}"/>`);
    parts.push(`<rect x="${f(border)}" y="${f(border)}" width="${tile}" height="${tile}" rx="${f(tile * 0.055)}" fill="${bg}"/>`);
    const fontSize = Math.min(tile * 0.078, (width * 0.84) / Math.max(1, caption.length * 0.58));
    parts.push(
      `<text x="${f(width / 2)}" y="${f(border + tile + band / 2)}" dy="0.35em" text-anchor="middle" font-family="${escapeXml(FONT)}" font-size="${f(fontSize)}" font-weight="700" letter-spacing="${f(fontSize * 0.02)}" fill="${bg}">${escapeXml(caption)}</text>`,
    );
  } else {
    parts.push(`<rect width="${tile}" height="${tile}" rx="${f(tile * 0.06)}" fill="${bg}"/>`);
  }

  parts.push(`<g transform="translate(${f(ox)} ${f(oy)})">`);
  if (dots) parts.push(`<path d="${dots}" fill="${codeFill}"/>`);
  if (alignPath) parts.push(`<path d="${alignPath}" fill="${codeFill}" fill-rule="evenodd"/>`);
  parts.push(`<path d="${ringPath}" fill="${eyeFill}" fill-rule="evenodd"/>`);
  parts.push(`<path d="${ballPath}" fill="${eyeFill}"/>`);

  let logoRect: QrSvg["logoRect"] = null;
  if (logo) {
    const pad = 0.25;
    const plate = hole - pad * 2;
    const px = holeStart + pad;
    parts.push(`<rect x="${f(px)}" y="${f(px)}" width="${f(plate)}" height="${f(plate)}" rx="${f(plate * 0.24)}" fill="${bg}"/>`);
    const c = holeStart + hole / 2;
    if (logo.kind === "badge") {
      const r = plate * 0.43;
      parts.push(`<path d="${circle(c, c, r)}" fill="${codeFill}"/>`);
      if (logo.icon) {
        const s = (r * 1.25) / 24;
        parts.push(
          `<path d="${BADGE_ICONS[logo.icon]}" transform="translate(${f(c - 12 * s)} ${f(c - 12 * s)}) scale(${f(s)})" fill="none" stroke="${bg}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
        );
      } else if (logo.letter) {
        parts.push(
          `<text x="${f(c)}" y="${f(c)}" dy="0.36em" text-anchor="middle" font-family="${escapeXml(FONT)}" font-size="${f(r * 1.15)}" font-weight="800" fill="${bg}">${escapeXml(logo.letter)}</text>`,
        );
      }
    } else {
      const inset = plate * 0.1;
      const size = plate - inset * 2;
      const radius = size * 0.18;
      logoRect = { x: ox + px + inset, y: oy + px + inset, size, radius };
      if (!options.omitLogoImage) {
        defs.push(
          `<clipPath id="${id}-c"><rect x="${f(px + inset)}" y="${f(px + inset)}" width="${f(size)}" height="${f(size)}" rx="${f(radius)}"/></clipPath>`,
        );
        parts.push(
          `<image href="${escapeXml(logo.src)}" x="${f(px + inset)}" y="${f(px + inset)}" width="${f(size)}" height="${f(size)}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${id}-c)"/>`,
        );
      }
    }
  }
  parts.push("</g>");

  const size = options.width ? ` width="${Math.round(options.width)}" height="${Math.round((options.width * height) / width)}"` : "";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(width)} ${f(height)}"${size}>` +
    (defs.length ? `<defs>${defs.join("")}</defs>` : "") +
    parts.join("") +
    "</svg>";
  return { svg, width, height, logoRect };
}

// ------------------------------------------------------------ colour checks

function channel(v: number) {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a #rgb / #rrggbb colour, or null if it can't be read. */
export function luminance(hex: string) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string) {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 1;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

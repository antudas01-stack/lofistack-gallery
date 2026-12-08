"use client";

import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { encodeQr, maxQrBytes, QrTooLongError, type QrEcl, type QrMatrix } from "./qr-studio-encoder";
import {
  contrastRatio,
  luminance,
  qrToSvg,
  type QrDotShape,
  type QrEyeShape,
  type QrLogo,
  type QrStyle,
} from "./qr-studio-svg";

export { encodeQr, type QrEcl, type QrMatrix } from "./qr-studio-encoder";
export { qrToSvg, type QrDotShape, type QrEyeShape, type QrLogo, type QrStyle } from "./qr-studio-svg";

export type QrKind = "link" | "email" | "phone" | "text";
export type QrPhoneAction = "call" | "sms" | "whatsapp";
export type QrLogoMode = "none" | "badge" | "image";

export interface QrStudioResult {
  kind: QrKind;
  /** Exact text stored in the code, e.g. "https://…", "mailto:…", "tel:…". */
  payload: string;
  version: number;
  /** Modules per side. */
  size: number;
  ecl: QrEcl;
}

export const QR_PRESETS = {
  classic: { label: "Classic", style: { dots: "square", eyes: "square", fg: "#111111", bg: "#ffffff" } },
  ink: { label: "Ink", style: { dots: "rounded", eyes: "rounded", fg: "#1e1b4b", eye: "#4f46e5", bg: "#ffffff" } },
  ocean: { label: "Ocean", style: { dots: "dots", eyes: "rounded", fg: "#0e7490", fg2: "#1d4ed8", bg: "#f0f9ff" } },
  sunset: { label: "Sunset", style: { dots: "soft", eyes: "leaf", fg: "#be123c", fg2: "#c2410c", bg: "#fff7ed" } },
  forest: { label: "Forest", style: { dots: "rounded", eyes: "leaf", fg: "#14532d", eye: "#15803d", bg: "#f0fdf4" } },
  grape: { label: "Grape", style: { dots: "dots", eyes: "dot", fg: "#6d28d9", fg2: "#be185d", bg: "#faf5ff" } },
} as const satisfies Record<string, { label: string; style: QrStyle }>;

export type QrPreset = keyof typeof QR_PRESETS;

export interface QrStudioProps {
  title?: string;
  description?: string;
  /** Starting content: a link, email, phone number or any text. */
  defaultValue?: string;
  placeholder?: string;
  defaultPreset?: QrPreset;
  /** Changes on top of the preset, e.g. { fg: "#0f766e" }. */
  defaultStyle?: Partial<QrStyle>;
  defaultLogo?: QrLogoMode;
  /** Image used when the logo is "image" (data: or same-origin URL). */
  defaultLogoSrc?: string;
  defaultFrame?: boolean;
  /** Frame caption. By default it follows the content (domain, "Scan to call"…). */
  defaultCaption?: string;
  defaultPhoneAction?: QrPhoneAction;
  /** Show the style panel (presets, dots, eyes, colours, logo, frame). */
  showStyle?: boolean;
  /** Read the content from this URL parameter and offer a "Copy link" that fills it in. */
  urlParam?: string;
  /** Download name without extension. By default it follows the content. */
  fileName?: string;
  onChange?: (result: QrStudioResult | null) => void;
}

// ---------------------------------------------------------------- detection

const URL_WITH_SCHEME = /^[a-z][a-z\d+.-]*:\/\/[^\s/?#]+\S*$/i;
const DOMAIN = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}(?::\d{2,5})?(?:[/?#]\S*)?$/i;
const EMAIL = /^[a-z\d.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i;
const PHONE = /^\+?[\d\s().-]+$/;
const DATE = /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/;

export interface QrDetection {
  detected: QrKind;
  /** Normalised link ("example.com" → "https://example.com"). */
  link: string | null;
  email: string | null;
  /** Digits, with a leading + when the number has a country code. */
  phone: string | null;
}

/** Works out whether the text is a link, an email address, a phone number or plain text. */
export function detectQrContent(raw: string): QrDetection {
  const value = raw.trim();
  let link: string | null = null;
  let email: string | null = null;
  let phone: string | null = null;

  if (value && !/\s/.test(value)) {
    const address = value.replace(/^mailto:/i, "");
    if (EMAIL.test(address)) email = address;
    else if (URL_WITH_SCHEME.test(value)) link = value;
    else if (DOMAIN.test(value)) link = `https://${value}`;
  }

  const tel = value.replace(/^tel:/i, "");
  if (PHONE.test(tel) && !DATE.test(tel)) {
    let digits = tel.replace(/\D/g, "");
    let plus = tel.startsWith("+");
    if (!plus && digits.startsWith("00")) {
      digits = digits.slice(2);
      plus = true;
    }
    if (digits.length >= 7 && digits.length <= 15) phone = (plus ? "+" : "") + digits;
  }

  const detected: QrKind = email ? "email" : link ? "link" : phone ? "phone" : "text";
  return { detected, link, email, phone };
}

function hostOf(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

interface Extras {
  subject: string;
  body: string;
  phoneAction: QrPhoneAction;
  message: string;
}

function buildPayload(kind: QrKind, info: QrDetection, raw: string, x: Extras) {
  if (kind === "link" && info.link) return info.link;
  if (kind === "email" && info.email) {
    const query = [
      x.subject.trim() && `subject=${encodeURIComponent(x.subject.trim())}`,
      x.body.trim() && `body=${encodeURIComponent(x.body.trim())}`,
    ].filter(Boolean);
    return `mailto:${info.email}${query.length ? `?${query.join("&")}` : ""}`;
  }
  if (kind === "phone" && info.phone) {
    const message = x.message.trim();
    if (x.phoneAction === "sms") return `SMSTO:${info.phone}:${message}`;
    if (x.phoneAction === "whatsapp") {
      return `https://wa.me/${info.phone.replace("+", "")}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
    }
    return `tel:${info.phone}`;
  }
  return raw.trim();
}

const PHONE_CAPTIONS: Record<QrPhoneAction, string> = {
  call: "Scan to call",
  sms: "Scan to text",
  whatsapp: "Chat on WhatsApp",
};

function autoCaption(kind: QrKind, info: QrDetection, action: QrPhoneAction) {
  if (kind === "link" && info.link) return hostOf(info.link);
  if (kind === "email") return "Scan to email";
  if (kind === "phone") return PHONE_CAPTIONS[action];
  return "Scan me";
}

function badgeFor(kind: QrKind, info: QrDetection, action: QrPhoneAction, raw: string): QrLogo {
  if (kind === "email") return { kind: "badge", icon: "mail" };
  if (kind === "phone") return { kind: "badge", icon: action === "call" ? "phone" : "chat" };
  const source = kind === "link" && info.link ? hostOf(info.link) : raw.trim();
  const letter = Array.from(source)[0]?.toLocaleUpperCase() ?? "Q";
  return { kind: "badge", letter };
}

function fileSlug(kind: QrKind, info: QrDetection, action: QrPhoneAction) {
  if (kind === "link" && info.link) return `qr-${hostOf(info.link).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  if (kind === "phone") return `qr-${action === "call" ? "phone" : action}`;
  return `qr-${kind}`;
}

// ---------------------------------------------------------------- browser helpers

const subscribeNothing = () => () => {};

function readParam(name: string | undefined) {
  if (!name) return null;
  return new URLSearchParams(window.location.search).get(name);
}

function readCanShareFiles() {
  try {
    const file = new File([new Uint8Array(1)], "qr.png", { type: "image/png" });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image failed to load"));
    img.src = src;
  });
}

async function renderPng(qr: QrMatrix, options: Omit<Parameters<typeof qrToSvg>[1], "width">, px: number) {
  const out = qrToSvg(qr, { ...options, width: px, omitLogoImage: true, idPrefix: "png" });
  const url = URL.createObjectURL(new Blob([out.svg], { type: "image/svg+xml" }));
  try {
    const img = await loadImage(url);
    const scale = px / out.width;
    const canvas = document.createElement("canvas");
    canvas.width = px;
    canvas.height = Math.round(out.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Logo images are drawn on the canvas, not inside the SVG, so the canvas stays exportable everywhere.
    if (out.logoRect && options.logo?.kind === "image") {
      const logo = await loadImage(options.logo.src);
      const { x, y, size, radius } = out.logoRect;
      ctx.save();
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(x * scale, y * scale, size * scale, size * scale, radius * scale);
      else ctx.rect(x * scale, y * scale, size * scale, size * scale);
      ctx.clip();
      const fit = Math.min((size * scale) / logo.naturalWidth, (size * scale) / logo.naturalHeight);
      const w = logo.naturalWidth * fit;
      const h = logo.naturalHeight * fit;
      ctx.drawImage(logo, x * scale + (size * scale - w) / 2, y * scale + (size * scale - h) / 2, w, h);
      ctx.restore();
    }

    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------------------------------------------------------------- small UI pieces

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

interface ChipOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  hint?: string;
}

function Chips<T extends string>({
  labelId,
  options,
  value,
  onChange,
}: {
  labelId: string;
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = options.findIndex((o) => o.value === value);
  const tabStop = current >= 0 ? current : options.findIndex((o) => !o.disabled);

  const move = (from: number, dir: 1 | -1) => {
    for (let step = 1; step <= options.length; step++) {
      const i = (from + dir * step + options.length) % options.length;
      if (!options[i].disabled) {
        onChange(options[i].value);
        refs.current[i]?.focus();
        return;
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      move(i, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      move(i, -1);
    }
  };

  return (
    <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
      {options.map((o, i) => {
        const checked = i === current;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={o.disabled || undefined}
            title={o.hint}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => !o.disabled && onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:outline-none dark:focus-visible:ring-offset-zinc-950",
              checked
                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-200"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100",
              o.disabled && "cursor-not-allowed opacity-40 hover:border-zinc-200 hover:text-zinc-600 dark:hover:border-zinc-800 dark:hover:text-zinc-400",
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 shrink-0" fill="currentColor">
      {children}
    </svg>
  );
}

function StrokeIcon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const KIND_ICONS: Record<QrKind, string> = {
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  email: "M4 6h16v12H4zM4.5 6.5 12 13l7.5-6.5",
  phone: "M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 17.5h2",
  text: "M5 6h14M12 6v13M9 19h6",
};

const KIND_LABELS: Record<QrKind, string> = { link: "Link", email: "Email", phone: "Phone", text: "Text" };

const DOT_ICONS: Record<QrDotShape, ReactNode> = {
  square: (
    <Icon>
      <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2z" />
    </Icon>
  ),
  rounded: (
    <Icon>
      <path d="M4.5 2H14v4.5A2.5 2.5 0 0 1 11.5 9H7v2.5A2.5 2.5 0 0 1 4.5 14 2.5 2.5 0 0 1 2 11.5v-7A2.5 2.5 0 0 1 4.5 2z" />
    </Icon>
  ),
  dots: (
    <Icon>
      <circle cx="4.5" cy="4.5" r="2.5" />
      <circle cx="11.5" cy="4.5" r="2.5" />
      <circle cx="4.5" cy="11.5" r="2.5" />
    </Icon>
  ),
  soft: (
    <Icon>
      <rect x="2" y="2" width="5" height="5" rx="1.6" />
      <rect x="9" y="2" width="5" height="5" rx="1.6" />
      <rect x="2" y="9" width="5" height="5" rx="1.6" />
    </Icon>
  ),
};

const EYE_ICONS: Record<QrEyeShape, ReactNode> = {
  square: (
    <Icon>
      <path fillRule="evenodd" d="M1 1h14v14H1zM3 3v10h10V3z" />
      <path d="M5 5h6v6H5z" />
    </Icon>
  ),
  rounded: (
    <Icon>
      <path fillRule="evenodd" d="M5 1h6a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4zm0 2a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z" />
      <rect x="5" y="5" width="6" height="6" rx="1.8" />
    </Icon>
  ),
  dot: (
    <Icon>
      <path fillRule="evenodd" d="M5 1h6a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4zm0 2a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z" />
      <circle cx="8" cy="8" r="3" />
    </Icon>
  ),
  leaf: (
    <Icon>
      <path fillRule="evenodd" d="M1 1h9a5 5 0 0 1 5 5v9H6a5 5 0 0 1-5-5zm2 2v7a3 3 0 0 0 3 3h7V6a3 3 0 0 0-3-3z" />
      <path d="M5 5h3.5A2.5 2.5 0 0 1 11 7.5V11H7.5A2.5 2.5 0 0 1 5 8.5z" />
    </Icon>
  ),
};

const ECL_RECOVERY: Record<QrEcl, string> = { L: "7%", M: "15%", Q: "25%", H: "30%" };
const PNG_SIZES = ["512", "1024", "2048"] as const;
type PngSize = (typeof PNG_SIZES)[number];

const SAMPLE = encodeQr("LofiStack", { ecl: "M", mask: 2 });

const inputClass =
  "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400";
const labelClass = "text-xs font-medium text-zinc-500 dark:text-zinc-400";
const buttonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-sm transition hover:border-zinc-300 hover:text-zinc-950 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:text-white dark:focus-visible:ring-offset-zinc-950";

// ---------------------------------------------------------------- component

export function QrStudio({
  title = "QR Code Studio",
  description = "Paste a link, email, phone number or any text. The right QR code appears as you type.",
  defaultValue = "",
  placeholder = "riocoffee.com, hello@riocoffee.com, +880 1712-345678…",
  defaultPreset = "ink",
  defaultStyle,
  defaultLogo = "none",
  defaultLogoSrc,
  defaultFrame = true,
  defaultCaption,
  defaultPhoneAction = "call",
  showStyle = true,
  urlParam,
  fileName,
  onChange,
}: QrStudioProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ids = {
    title: `${uid}-title`,
    input: `${uid}-input`,
    kind: `${uid}-kind`,
    action: `${uid}-action`,
    preset: `${uid}-preset`,
    dots: `${uid}-dots`,
    eyes: `${uid}-eyes`,
    logo: `${uid}-logo`,
    png: `${uid}-png`,
    file: `${uid}-file`,
    caption: `${uid}-caption`,
  };

  // Content: a value from the URL parameter wins over defaultValue until the person types.
  const fromUrl = useSyncExternalStore(
    subscribeNothing,
    () => readParam(urlParam),
    () => null,
  );
  const [typed, setTyped] = useState<string | null>(null);
  const raw = typed ?? fromUrl ?? defaultValue;

  const [kindOverride, setKindOverride] = useState<QrKind | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [phoneAction, setPhoneAction] = useState<QrPhoneAction>(defaultPhoneAction);
  const [message, setMessage] = useState("");

  const [preset, setPreset] = useState<QrPreset | null>(defaultStyle ? null : defaultPreset);
  const [style, setStyle] = useState<QrStyle>(() => ({ ...QR_PRESETS[defaultPreset].style, ...defaultStyle }));
  const [logoMode, setLogoMode] = useState<QrLogoMode>(defaultLogo);
  const [logoSrc, setLogoSrc] = useState<string | null>(defaultLogoSrc ?? null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [frame, setFrame] = useState(defaultFrame);
  const [caption, setCaption] = useState<string | null>(defaultCaption ?? null);
  const [pngSize, setPngSize] = useState<PngSize>("1024");
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<number | undefined>(undefined);

  const canShareFiles = useSyncExternalStore(subscribeNothing, readCanShareFiles, () => false);

  const info = useMemo(() => detectQrContent(raw), [raw]);
  const available: Record<QrKind, boolean> = {
    link: info.link !== null,
    email: info.email !== null,
    phone: info.phone !== null,
    text: true,
  };
  const kind = kindOverride && available[kindOverride] ? kindOverride : info.detected;
  const isAuto = kind === info.detected;

  const payload = buildPayload(kind, info, raw, { subject, body, phoneAction, message });
  const deferredPayload = useDeferredValue(payload);

  const logo: QrLogo | null =
    logoMode === "badge"
      ? badgeFor(kind, info, phoneAction, raw)
      : logoMode === "image" && logoSrc
        ? { kind: "image", src: logoSrc }
        : null;
  const ecl: QrEcl = logo ? "H" : "M";

  const encoded = useMemo(() => {
    if (!deferredPayload) return { qr: null, error: null };
    try {
      return { qr: encodeQr(deferredPayload, { ecl }), error: null };
    } catch (err) {
      if (err instanceof QrTooLongError) {
        return {
          qr: null,
          error: { bytes: new TextEncoder().encode(deferredPayload).length, max: maxQrBytes(ecl) },
        };
      }
      throw err;
    }
  }, [deferredPayload, ecl]);
  const { qr } = encoded;

  const captionText = caption ?? autoCaption(kind, info, phoneAction);
  const svgOptions = { style, logo, frame: frame ? captionText : "" };
  const preview = qr ? qrToSvg(qr, { ...svgOptions, idPrefix: `${uid}-p` }) : null;
  const placeholderSvg = useMemo(
    () => qrToSvg(SAMPLE, { style, frame: "", idPrefix: `${uid}-e` }).svg,
    [style, uid],
  );

  const presetThumbs = useMemo(
    () =>
      (Object.keys(QR_PRESETS) as QrPreset[]).map((name) => ({
        name,
        label: QR_PRESETS[name].label,
        svg: qrToSvg(SAMPLE, { style: QR_PRESETS[name].style, idPrefix: `${uid}-${name}` }).svg,
      })),
    [uid],
  );

  // Scan check
  const codeColors = [style.fg, style.fg2, style.eye].filter((c): c is string => Boolean(c));
  const worstContrast = Math.min(...codeColors.map((c) => contrastRatio(c, style.bg)));
  const inverted = codeColors.some((c) => (luminance(c) ?? 0) > (luminance(style.bg) ?? 1));
  const scan =
    worstContrast < 2.5
      ? {
          level: "bad" as const,
          text: `Too little contrast (${worstContrast.toFixed(1)}:1). Phones may not read it. Pick a darker code colour.`,
        }
      : inverted
        ? { level: "warn" as const, text: "Light code on a dark background. Some phone cameras can't read this." }
        : worstContrast < 4
          ? { level: "warn" as const, text: `Low contrast (${worstContrast.toFixed(1)}:1). Test it with your phone before printing.` }
          : qr && qr.version >= 15
            ? { level: "warn" as const, text: "Dense code. Shorten the content or print it larger." }
            : { level: "good" as const, text: `Scans well · ${worstContrast.toFixed(1)}:1 contrast` };
  const printCm = qr ? Math.max(2, (qr.size + 8) * 0.05) : 0;

  const result = useMemo<QrStudioResult | null>(
    () => (qr ? { kind, payload: deferredPayload, version: qr.version, size: qr.size, ecl: qr.ecl } : null),
    [qr, kind, deferredPayload],
  );
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    onChangeRef.current?.(result);
  }, [result]);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const say = (text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 3200);
  };

  const baseName = fileName ?? fileSlug(kind, info, phoneAction);

  const updateStyle = (patch: Partial<QrStyle>) => {
    setStyle((s) => ({ ...s, ...patch }));
    setPreset(null);
  };

  const pickPreset = (name: QrPreset) => {
    setPreset(name);
    setStyle({ ...QR_PRESETS[name].style });
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setLogoError("Choose an image file (PNG, JPG, SVG or WebP).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setLogoError("That image is over 2 MB. Choose a smaller one.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoSrc(String(reader.result));
      setLogoError(null);
      setLogoMode("image");
    };
    reader.onerror = () => setLogoError("Couldn't read that image.");
    reader.readAsDataURL(file);
  };

  const downloadPng = async () => {
    if (!qr) return;
    try {
      downloadBlob(await renderPng(qr, svgOptions, Number(pngSize)), `${baseName}.png`);
      say(`PNG saved (${pngSize} px).`);
    } catch {
      say("Couldn't make the PNG. Try the SVG instead.");
    }
  };

  const downloadSvg = () => {
    if (!qr) return;
    const { svg } = qrToSvg(qr, { ...svgOptions, idPrefix: "qr", width: 1024 });
    downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${baseName}.svg`);
    say("SVG saved.");
  };

  const copyImage = async () => {
    if (!qr) return;
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      say("This browser can't copy images. Use Download instead.");
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": renderPng(qr, svgOptions, 1024) })]);
      say("Image copied. Paste it into a chat or document.");
    } catch {
      say("Copy was blocked. Use Download instead.");
    }
  };

  const shareImage = async () => {
    if (!qr) return;
    try {
      const blob = await renderPng(qr, svgOptions, 1024);
      const file = new File([blob], `${baseName}.png`, { type: "image/png" });
      await navigator.share({ files: [file], title: captionText });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      say("Sharing didn't work. Use Download instead.");
    }
  };

  const copyLink = async () => {
    if (!urlParam) return;
    const url = new URL(window.location.href);
    url.searchParams.set(urlParam, raw.trim());
    url.hash = "";
    try {
      await navigator.clipboard.writeText(url.toString());
      say("Link copied. Opening it makes this QR code.");
    } catch {
      say("Copy was blocked by the browser.");
    }
  };

  const kindOptions: ChipOption<QrKind>[] = (["link", "email", "phone", "text"] as const).map((k) => ({
    value: k,
    label: KIND_LABELS[k],
    icon: <StrokeIcon d={KIND_ICONS[k]} />,
    disabled: !available[k],
    hint: available[k] ? undefined : `This doesn't look like ${k === "email" ? "an email address" : k === "link" ? "a link" : "a phone number"}`,
  }));

  const needsCountryCode = kind === "phone" && phoneAction === "whatsapp" && info.phone !== null && !info.phone.startsWith("+");

  return (
    <section
      aria-labelledby={ids.title}
      className="@container w-full max-w-4xl rounded-3xl border border-zinc-200 bg-zinc-50 p-4 text-zinc-900 shadow-xl shadow-black/5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
    >
      <header className="mb-4 flex flex-col gap-1">
        <h2 id={ids.title} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {description && <p className="text-sm text-zinc-500 dark:text-zinc-400">{description}</p>}
      </header>

      <div className="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_18rem]">
        {/* ------------------------------------------------ content */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.input} className={labelClass}>
              Link, email, phone or text
            </label>
            <textarea
              id={ids.input}
              rows={2}
              value={raw}
              placeholder={placeholder}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setTyped(e.target.value)}
              className={cn(inputClass, "min-h-[4.25rem] resize-y")}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span id={ids.kind} className={labelClass}>
                Type
              </span>
              {raw.trim() &&
                (isAuto ? (
                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Auto-detected</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setKindOverride(null)}
                    className="rounded text-[11px] font-medium text-indigo-600 underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:text-indigo-300"
                  >
                    Back to {KIND_LABELS[info.detected]}
                  </button>
                ))}
            </div>
            <Chips labelId={ids.kind} options={kindOptions} value={kind} onChange={setKindOverride} />
          </div>

          {kind === "link" && info.link && (
            <p className="truncate rounded-lg bg-zinc-100 px-3 py-2 font-mono text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
              Opens {info.link}
            </p>
          )}

          {kind === "email" && (
            <div className="grid gap-2 @md:grid-cols-2">
              <input
                aria-label="Email subject (optional)"
                placeholder="Subject (optional)"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={inputClass}
              />
              <input
                aria-label="Email message (optional)"
                placeholder="Message (optional)"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className={inputClass}
              />
            </div>
          )}

          {kind === "phone" && (
            <div className="flex flex-col gap-2">
              <span id={ids.action} className="sr-only">
                What the code does
              </span>
              <Chips
                labelId={ids.action}
                value={phoneAction}
                onChange={setPhoneAction}
                options={[
                  { value: "call", label: "Call" },
                  { value: "sms", label: "SMS" },
                  { value: "whatsapp", label: "WhatsApp" },
                ]}
              />
              {phoneAction !== "call" && (
                <input
                  aria-label="Ready-made message (optional)"
                  placeholder="Ready-made message (optional)"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className={inputClass}
                />
              )}
              {needsCountryCode && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Add the country code (like +880) so WhatsApp finds the number.
                </p>
              )}
            </div>
          )}

          {kind === "text" && raw.trim() && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {Array.from(raw.trim()).length} characters · shows as text when scanned
            </p>
          )}
        </div>

        {/* ------------------------------------------------ preview */}
        <div className="flex min-w-0 flex-col gap-3 @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            {qr && preview ? (
              <div
                role="img"
                aria-label={`QR code (${KIND_LABELS[kind]}): ${payload}`}
                className="mx-auto w-full max-w-[16rem] drop-shadow-[0_10px_24px_rgba(24,24,27,0.14)] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: preview.svg }}
              />
            ) : (
              <div className="relative mx-auto w-full max-w-[16rem]">
                <div
                  aria-hidden="true"
                  className="opacity-15 blur-[1px] grayscale [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: placeholderSvg }}
                />
                <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm font-medium text-zinc-600 dark:text-zinc-300">
                  {encoded.error
                    ? `Too long for one QR code: ${encoded.error.bytes.toLocaleString()} of ${encoded.error.max.toLocaleString()} bytes${logo ? " with a logo" : ""}. ${logo ? "Remove the logo or shorten it." : "Shorten it or use a link."}`
                    : "Your QR code appears here"}
                </p>
              </div>
            )}
          </div>

          {qr && (
            <div className="flex flex-col gap-1.5 text-xs">
              <p
                className={cn(
                  "flex items-start gap-1.5 font-medium",
                  scan.level === "good" && "text-emerald-700 dark:text-emerald-400",
                  scan.level === "warn" && "text-amber-700 dark:text-amber-300",
                  scan.level === "bad" && "text-rose-700 dark:text-rose-400",
                )}
              >
                <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-current" />
                {scan.text}
              </p>
              <p className="text-zinc-500 tabular-nums dark:text-zinc-400">
                Version {qr.version} · {qr.size}×{qr.size} · recovers {ECL_RECOVERY[qr.ecl]} damage · print ≥{" "}
                {printCm.toFixed(1)} cm
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span id={ids.png} className={labelClass}>
                PNG size
              </span>
              <Chips
                labelId={ids.png}
                value={pngSize}
                onChange={setPngSize}
                options={PNG_SIZES.map((s) => ({ value: s, label: s }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={downloadPng}
                disabled={!qr}
                className={cn(
                  buttonClass,
                  "col-span-2 border-indigo-600 bg-indigo-600 text-white hover:border-indigo-500 hover:bg-indigo-500 hover:text-white dark:border-indigo-500 dark:bg-indigo-500 dark:text-white dark:hover:bg-indigo-400",
                )}
              >
                <StrokeIcon d="M12 4v11M7 10l5 5 5-5M5 20h14" />
                Download PNG
              </button>
              <button type="button" onClick={downloadSvg} disabled={!qr} className={buttonClass}>
                SVG
              </button>
              <button type="button" onClick={copyImage} disabled={!qr} className={buttonClass}>
                Copy image
              </button>
              {canShareFiles && (
                <button type="button" onClick={shareImage} disabled={!qr} className={buttonClass}>
                  Share
                </button>
              )}
              {urlParam && (
                <button
                  type="button"
                  onClick={copyLink}
                  disabled={!raw.trim()}
                  className={cn(buttonClass, !canShareFiles && "col-span-2")}
                >
                  Copy share link
                </button>
              )}
            </div>
            <p role="status" aria-live="polite" className="min-h-4 text-xs text-zinc-500 dark:text-zinc-400">
              {notice}
            </p>
          </div>
        </div>

        {/* ------------------------------------------------ style */}
        {showStyle && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <div className="flex flex-col gap-2">
              <span id={ids.preset} className={labelClass}>
                Style
              </span>
              <div role="radiogroup" aria-labelledby={ids.preset} className="grid grid-cols-3 gap-2 @lg:grid-cols-6">
                {presetThumbs.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    role="radio"
                    aria-checked={preset === p.name}
                    onClick={() => pickPreset(p.name)}
                    onKeyDown={(e) => {
                      const keys = Object.keys(QR_PRESETS) as QrPreset[];
                      const i = keys.indexOf(p.name);
                      const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                      if (!dir) return;
                      e.preventDefault();
                      const next = keys[(i + dir + keys.length) % keys.length];
                      pickPreset(next);
                      (e.currentTarget.parentElement?.children[keys.indexOf(next)] as HTMLElement | undefined)?.focus();
                    }}
                    tabIndex={preset === p.name || (preset === null && p.name === "classic") ? 0 : -1}
                    className={cn(
                      "group flex flex-col items-center gap-1.5 rounded-xl border bg-white p-2 text-[11px] font-medium transition focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-zinc-900 dark:focus-visible:ring-offset-zinc-950",
                      preset === p.name
                        ? "border-indigo-500 text-indigo-700 ring-1 ring-indigo-500 dark:border-indigo-400 dark:text-indigo-200 dark:ring-indigo-400"
                        : "border-zinc-200 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-700",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="block w-full max-w-16 transition group-hover:scale-105 [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
                      dangerouslySetInnerHTML={{ __html: p.svg }}
                    />
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 @lg:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span id={ids.dots} className={labelClass}>
                  Dots
                </span>
                <Chips
                  labelId={ids.dots}
                  value={style.dots}
                  onChange={(dots) => updateStyle({ dots })}
                  options={(["square", "rounded", "dots", "soft"] as const).map((d) => ({
                    value: d,
                    label: d[0].toUpperCase() + d.slice(1),
                    icon: DOT_ICONS[d],
                  }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span id={ids.eyes} className={labelClass}>
                  Corners
                </span>
                <Chips
                  labelId={ids.eyes}
                  value={style.eyes}
                  onChange={(eyes) => updateStyle({ eyes })}
                  options={(["square", "rounded", "dot", "leaf"] as const).map((d) => ({
                    value: d,
                    label: d[0].toUpperCase() + d.slice(1),
                    icon: EYE_ICONS[d],
                  }))}
                />
              </div>
            </div>

            <fieldset className="flex flex-col gap-1.5">
              <legend className={cn(labelClass, "mb-1.5")}>Colours</legend>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <ColorField label="Code" value={style.fg} onChange={(fg) => updateStyle({ fg })} />
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={Boolean(style.fg2)}
                    onChange={(e) => updateStyle({ fg2: e.target.checked ? style.eye ?? "#4f46e5" : undefined })}
                    className="size-4 rounded accent-indigo-600"
                  />
                  Fade to
                </label>
                {style.fg2 && <ColorField label="Second colour" hideLabel value={style.fg2} onChange={(fg2) => updateStyle({ fg2 })} />}
                <ColorField label="Corners" value={style.eye ?? style.fg} onChange={(eye) => updateStyle({ eye })} />
                <ColorField label="Background" value={style.bg} onChange={(bg) => updateStyle({ bg })} />
              </div>
            </fieldset>

            <div className="grid gap-4 @lg:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span id={ids.logo} className={labelClass}>
                  Logo in the middle
                </span>
                <Chips
                  labelId={ids.logo}
                  value={logoMode}
                  onChange={(mode) => {
                    setLogoMode(mode);
                    setLogoError(null);
                  }}
                  options={[
                    { value: "none", label: "None" },
                    { value: "badge", label: "Badge" },
                    { value: "image", label: "Image" },
                  ]}
                />
                {logoMode === "image" && (
                  <div className="flex items-center gap-2">
                    <label htmlFor={ids.file} className={cn(buttonClass, "cursor-pointer")}>
                      {logoSrc ? "Change image" : "Choose image"}
                    </label>
                    <input id={ids.file} type="file" accept="image/*" onChange={onFile} className="sr-only" />
                    {logoSrc && (
                      // eslint-disable-next-line @next/next/no-img-element -- local data URL from the file picker
                      <img src={logoSrc} alt="Chosen logo" className="size-8 rounded-md border border-zinc-200 object-contain dark:border-zinc-700" />
                    )}
                  </div>
                )}
                {logoError && <p className="text-xs text-rose-700 dark:text-rose-400">{logoError}</p>}
                {logo && <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Strongest error correction is used so it still scans.</p>}
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={ids.caption} className={labelClass}>
                    Frame caption
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={frame}
                      onChange={(e) => setFrame(e.target.checked)}
                      className="size-4 rounded accent-indigo-600"
                    />
                    Frame
                  </label>
                </div>
                <input
                  id={ids.caption}
                  value={caption ?? ""}
                  placeholder={autoCaption(kind, info, phoneAction)}
                  maxLength={40}
                  disabled={!frame}
                  onChange={(e) => setCaption(e.target.value || null)}
                  className={cn(inputClass, "disabled:opacity-50")}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function ColorField({
  label,
  value,
  onChange,
  hideLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
      <input
        type="color"
        value={value}
        aria-label={hideLabel ? label : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-9 cursor-pointer rounded-md border border-zinc-200 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
      />
      {!hideLabel && label}
    </label>
  );
}

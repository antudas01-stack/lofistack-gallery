"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createFireworks, type Fireworks } from "./new-year-wish-fireworks";
import { countdownTo, localDigits, messageText, wishFromHash, WORDS, type Wish, type WishTheme } from "./new-year-wish-link";

/**
 * What the person who gets the link sees: a sealed wish, then the night sky over a Dhaka
 * rooftop skyline and river, their name written in sparks, the countdown, and the fireworks at
 * midnight on their own clock.
 */
export interface NewYearWishSceneProps {
  wish: Wish;
  /** "live" follows the clock; "midnight" shows the moment the year turns. */
  moment?: "live" | "midnight";
  /** Skip the sealed cover. */
  startOpen?: boolean;
  /** One still picture instead of moving fireworks. */
  still?: boolean;
  /** Where "Make one back" leads. Leave out to hide it. */
  makeHref?: string;
  className?: string;
}

const LATIN = 'var(--inv-font-serif, "Cormorant Garamond"), Georgia, serif';
const BENGALI = 'var(--inv-font-bangla, "Noto Serif Bengali"), "Nirmala UI", Vrinda, serif';
export const wishFont = (language: Wish["language"]) => (language === "bn" ? BENGALI : `${LATIN}, ${BENGALI}`);

interface Palette {
  /** Sky from top to horizon. */
  sky: [string, string, string];
  /** Accent for the seal, names and small text. */
  accent: string;
  /** Sparks as r,g,b; the first one writes the name. */
  sparks: string[];
}

export const PALETTES: Record<WishTheme, Palette> = {
  gold: { sky: ["#070b1f", "#1d1540", "#5a2b4c"], accent: "#f6d38b", sparks: ["255,214,130", "255,150,90", "255,240,205", "190,150,255"] },
  rose: { sky: ["#10081f", "#35103d", "#7d2c50"], accent: "#ffc2cf", sparks: ["255,170,190", "255,105,150", "255,230,215", "255,200,110"] },
  aqua: { sky: ["#03101b", "#0a2940", "#1c5a68"], accent: "#a9ecdf", sparks: ["150,240,225", "110,190,255", "240,255,235", "255,215,130"] },
};

const HORIZON = 0.82;

const subscribeSecond = (tell: () => void) => {
  const id = setInterval(tell, 250);
  return () => clearInterval(id);
};
const readSecond = () => Math.floor(Date.now() / 1000);
const readNone = () => null;

/** Small seeded list, so the server and the browser draw the same sky. */
const scatter = (count: number, seed: number) => {
  let s = seed;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: count }, () => [next(), next(), next()] as const);
};
const STARS = scatter(70, 41).map(([a, b, c]) => ({ x: Math.round(a * 1000) / 10, y: Math.round(b * b * 640) / 10, r: c > 0.86 ? 1.6 : c > 0.5 ? 1.1 : 0.8, slow: c < 0.4 }));

/** Rooftops: x, width, height, and a water tank or a lift room on top. */
const ROOFS: [number, number, number, ("tank" | "room" | "mast" | "")?][] = [
  [0, 58, 62, "tank"], [58, 44, 92, "room"], [102, 66, 54], [168, 40, 112, "mast"], [208, 56, 74, "tank"], [264, 72, 48], [420, 50, 84, "room"],
  [470, 38, 120, "mast"], [508, 64, 66, "tank"], [572, 46, 98, "room"], [618, 70, 50, "tank"], [900, 52, 70, "tank"], [952, 40, 104, "mast"],
  [992, 62, 58, "room"], [1054, 48, 88, "tank"], [1102, 98, 46],
];
const WINDOWS = ROOFS.flatMap(([x, w, h], r) =>
  scatter(Math.floor((w * h) / 420), 97 + r * 31).map(([a, b, c]) => ({ x: Math.round(x + 7 + Math.floor(a * ((w - 14) / 9)) * 9), y: Math.round(160 - h + 9 + Math.floor(b * ((h - 16) / 12)) * 12), dim: c > 0.6 })),
);

/** One 1200-wide stretch of city, repeated to both sides so a wide screen is never left empty. */
function Skyline() {
  const id = useId();
  return (
    <svg viewBox="-1200 0 3600 160" preserveAspectRatio="xMidYMax slice" className="block h-full w-full" aria-hidden="true">
      <use href={`#${id}`} x="-1200" />
      <use href={`#${id}`} x="1200" />
      <g id={id}>
        <g fill="#060713">
          {ROOFS.map(([x, w, h, top]) => (
            <g key={x}>
              <rect x={x} y={160 - h} width={w + 0.5} height={h} />
              {top === "tank" && <path d={`M${x + w * 0.55} ${160 - h}v-5h3v-9h15v9h3v5z`} />}
              {top === "room" && <rect x={x + w * 0.2} y={160 - h - 10} width={w * 0.42} height={10} />}
              {top === "mast" && (
                <>
                  <path d={`M${x + w / 2 - 5} ${160 - h}l4-24h2l4 24M${x + w / 2 - 4} ${160 - h - 6}l6.8-6M${x + w / 2 + 4} ${160 - h - 6}l-6.8-6M${x + w / 2 - 2.6} ${160 - h - 13}l4-5`} fill="none" stroke="#060713" strokeWidth="1.1" />
                  <circle cx={x + w / 2} cy={160 - h - 25} r="1.3" fill="#ff6b5e" />
                </>
              )}
            </g>
          ))}
          {/* Mosque: domes and two minarets */}
          <path d="M344 160v-44h52v44zM350 116c0-17 12-21 20-31 8 10 20 14 20 31zM369.2 85v-9h1.6v9zM337 160V88l4-12 4 12v72zM395 160V88l4-12 4 12v72z" />
          {/* Cable-stayed bridge */}
          <path d="M690 138h210v5H690zM752 160V70h5v90zM833 160V70h5v90z" />
          {/* Coconut palms */}
          <path d="M676 160c2-24 1-40-3-56l3-1c4 17 5 34 4 57zM674 104c-10-7-20-6-26 2 9-3 17-2 26 0-9-1-16 4-18 13 6-7 12-10 19-11 1 8 5 13 12 15-3-6-5-10-8-15 9-1 15 3 20 10 0-9-6-15-15-15 8-4 15-3 22 2-5-9-15-12-24-4 1-8-2-13-8-17 2 7 2 12 0 20z" />
        </g>
        <g stroke="#060713" strokeWidth="1.1">
          {[14, 28, 42, 56].flatMap((d) => [
            <path key={`a${d}`} d={`M754.5 ${72 + d * 0.35}L${754.5 - d} 139M754.5 ${72 + d * 0.35}L${754.5 + Math.min(d, 40)} 139`} />,
            <path key={`b${d}`} d={`M835.5 ${72 + d * 0.35}L${835.5 - Math.min(d, 40)} 139M835.5 ${72 + d * 0.35}L${835.5 + d} 139`} />,
          ])}
        </g>
        <g fill="#ffd58a">
          {WINDOWS.map((w, i) => (
            <rect key={i} x={w.x} y={w.y} width={3.6} height={5} opacity={w.dim ? 0.28 : 0.75} />
          ))}
        </g>
      </g>
    </svg>
  );
}

export function NewYearWishScene({ wish, moment = "live", startOpen = false, still = false, makeHref, className }: NewYearWishSceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const engine = useRef<Fireworks | null>(null);
  const [open, setOpen] = useState(startOpen);
  const [run, setRun] = useState(0);
  const second = useSyncExternalStore(subscribeSecond, readSecond, readNone);

  const { language, theme, year, to } = wish;
  const words = WORDS[language];
  const palette = PALETTES[theme];
  const name = to.trim();
  const from = wish.from.trim();
  const clock = second === null ? null : countdownTo(year, second * 1000);
  const arrived = moment === "midnight" || (clock?.arrived ?? false);
  const yearText = localDigits(year, language);

  // One canvas engine per palette; it rests while the scene is off screen or in a hidden tab.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const fireworks = createFireworks(el, { colors: palette.sparks, horizon: HORIZON });
    engine.current = fireworks;
    const calm = still || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    const update = () => (seen && !document.hidden && !calm ? fireworks.start() : fireworks.stop());
    const sizes = new ResizeObserver(() => {
      fireworks.resize();
      if (calm) fireworks.still();
    });
    const views = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      update();
    });
    fireworks.resize();
    sizes.observe(el);
    views.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      sizes.disconnect();
      views.disconnect();
      document.removeEventListener("visibilitychange", update);
      fireworks.stop();
      engine.current = null;
    };
  }, [palette, still]);

  // The show: the name in sparks when it opens; the year, then the name, when midnight comes.
  useEffect(() => {
    if (!open) return;
    const calm = still || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, action: () => void) => timers.push(setTimeout(action, ms));
    const lead = name || yearText;
    const family = heading.current ? getComputedStyle(heading.current).fontFamily : "serif";
    const font = `600 {size}px ${family}`;
    let live = true;
    // The letters can only be traced once their font has arrived.
    void document.fonts
      .load(font.replace("{size}", "80"), lead + yearText)
      .catch(() => [])
      .then(() => {
        const sky = engine.current;
        if (!live || !sky) return;
        if (calm) {
          sky.resize();
          sky.still(arrived ? yearText : lead, font);
          return;
        }
        sky.clear();
        sky.setRate(0);
        if (arrived) {
          sky.write(yearText, font);
          later(500, () => sky.launch(0.2, 0.3));
          later(900, () => sky.launch(0.8, 0.24));
          later(1500, () => sky.setRate(1.7));
          if (name) later(5600, () => sky.write(name, font));
          later(16000, () => sky.setRate(0.6));
        } else {
          later(450, () => sky.write(lead, font));
          later(7000, () => sky.setRate(0.22));
        }
      });
    return () => {
      live = false;
      timers.forEach(clearTimeout);
    };
  }, [open, arrived, name, yearText, still, run, palette]);

  const rise = (step: number): CSSProperties => ({
    opacity: open ? 1 : 0,
    transform: open ? "none" : "translateY(14px)",
    transition: still ? "none" : `opacity 1.1s ease ${0.35 + step * 0.22}s, transform 1.3s cubic-bezier(.2,.7,.2,1) ${0.35 + step * 0.22}s`,
  });
  const quiet = "rounded-full px-3 py-1.5 text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

  return (
    <div
      lang={language}
      className={`relative isolate h-full w-full overflow-hidden text-white ${className ?? ""}`}
      style={{ containerType: "size", fontFamily: wishFont(language), background: `linear-gradient(${palette.sky[0]}, ${palette.sky[1]} 48%, ${palette.sky[2]} ${HORIZON * 100}%, ${palette.sky[1]} ${HORIZON * 100}%, #04050d)` }}
    >
      <style href="new-year-wish" precedence="default">{`
        @keyframes nyw-star { 50% { opacity: .25 } }
        @keyframes nyw-bob { 50% { transform: translateY(2px) rotate(-.7deg) } }
        @keyframes nyw-seal { 50% { box-shadow: 0 0 0 14px rgb(255 255 255 / .05), 0 0 70px rgb(255 255 255 / .22) } }
        @media (prefers-reduced-motion: no-preference) {
          .nyw-star { animation: nyw-star 4.5s ease-in-out infinite }
          .nyw-bob { animation: nyw-bob 5s ease-in-out infinite }
          .nyw-seal { animation: nyw-seal 3.6s ease-in-out infinite }
        }
      `}</style>

      {/* Sky, water and skyline */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {STARS.map((s, i) => (
          <span key={i} className={s.slow && !still ? "nyw-star absolute rounded-full bg-white" : "absolute rounded-full bg-white"} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r * 2, height: s.r * 2, opacity: 0.7, animationDelay: `${-(i % 9) * 0.5}s` }} />
        ))}
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-x-0 h-[12%] opacity-25 [transform:scaleY(-1)]" style={{ top: `${HORIZON * 100}%` }}>
          <Skyline />
        </div>
        <div className="absolute inset-x-0 h-[14%]" style={{ bottom: `${(1 - HORIZON) * 100}%` }}>
          <Skyline />
        </div>
        <div className="absolute inset-x-0 bottom-0 opacity-40" style={{ top: `${HORIZON * 100}%`, background: "repeating-linear-gradient(rgb(255 255 255 / .09) 0 1px, transparent 1px 7px)", maskImage: "linear-gradient(90deg, transparent, #000 30%, #000 70%, transparent)" }} />
        <svg viewBox="0 0 120 40" className={still ? "absolute left-[14%] w-24" : "nyw-bob absolute left-[14%] w-24"} style={{ top: `${HORIZON * 100 + 1.6}%` }}>
          <path d="M4 22c18 9 88 9 112-4-8 14-24 19-54 19S14 34 4 22z" fill="#04050d" />
          <path d="M42 24c1-14 34-14 36-1z" fill="#0b0c1c" />
          <path d="M96 21l-1-15 1.4 0 1 15z" fill="#04050d" />
          <circle cx="83" cy="19" r="2.4" fill="#ffd58a" />
          <circle cx="83" cy="19" r="7" fill="#ffd58a" opacity=".22" />
        </svg>
      </div>

      {/* The wish */}
      <div inert={!open} className="absolute inset-x-0 flex flex-col items-center px-[7cqw] text-center" style={{ top: "32%", bottom: `${(1 - HORIZON) * 100 + 11}%`, justifyContent: "center" }}>
        <h2 ref={heading} style={{ ...rise(0), fontSize: arrived ? "clamp(1.9rem, min(11cqw, 10cqh), 5rem)" : "clamp(1.5rem, min(8cqw, 5.4cqh), 3.4rem)", lineHeight: 1.25, textShadow: "0 2px 24px rgb(0 0 0 / .45)" }} className="max-w-full font-semibold text-balance break-words">
          {arrived ? `${words.happy} ${yearText}` : words.forYou(name)}
        </h2>
        {arrived ? (
          name && (
            <p style={{ ...rise(1), color: palette.accent, fontSize: "clamp(1.15rem, min(6cqw, 5cqh), 2.2rem)", lineHeight: 1.4 }} className="font-medium">
              {name}
            </p>
          )
        ) : (
          <div style={rise(1)} className="mt-[1.5cqh]">
            <p style={{ color: palette.accent, fontSize: "clamp(.8rem, 3.4cqw, 1.05rem)" }}>{words.until}</p>
            <div role="timer" className="mt-1 flex justify-center gap-[3.5cqw]">
              {(clock?.parts ?? [null, null, null, null]).map((n, i) => (
                <span key={i} className="flex flex-col items-center" style={{ minWidth: "15cqmin" }}>
                  <span style={{ fontSize: "clamp(1.6rem, min(11cqw, 6.6cqh), 4.2rem)", lineHeight: 1.15 }} className="font-semibold lining-nums tabular-nums">
                    {n === null ? "–" : localDigits(String(n).padStart(2, "0"), language)}
                  </span>
                  <span style={{ fontSize: "clamp(.68rem, 2.6cqw, .9rem)" }} className="text-white/70">
                    {words.units[i]}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
        <p style={{ ...rise(2), fontSize: "clamp(.95rem, min(4.3cqw, 2.6cqh), 1.5rem)", lineHeight: 1.6, textShadow: "0 1px 14px rgb(0 0 0 / .6)" }} className="mt-[1.8cqh] max-w-[34ch] text-pretty break-words text-white/90">
          {messageText(wish).trim()}
        </p>
        {from && (
          <p style={{ ...rise(3), color: palette.accent, fontSize: "clamp(.9rem, min(3.8cqw, 2.4cqh), 1.25rem)" }} className="mt-[1cqh]">
            {words.from} {from}
          </p>
        )}
      </div>

      <div inert={!open} style={rise(4)} className="absolute inset-x-0 bottom-3 flex justify-center gap-1 text-xs">
        {!still && (
          <button type="button" onClick={() => setRun((n) => n + 1)} className={quiet}>
            {words.replay}
          </button>
        )}
        {makeHref && (
          <a href={makeHref} className={quiet}>
            {language === "bn" ? "আমিও একটা বানাবো" : "Make one back"}
          </a>
        )}
      </div>

      {/* The cover */}
      {!startOpen && (
        <div
          inert={open}
          className="absolute inset-0 grid place-items-center px-6 text-center"
          style={{ opacity: open ? 0 : 1, transition: "opacity 1s ease", pointerEvents: open ? "none" : "auto", background: `radial-gradient(circle at 50% 45%, ${palette.sky[1]}e6, ${palette.sky[0]}fa 70%)` }}
        >
          <div>
            <p style={{ color: palette.accent, fontSize: "clamp(.85rem, 3.6cqw, 1.1rem)" }}>{words.sealed}</p>
            <p style={{ fontSize: "clamp(1.7rem, min(9cqw, 8cqh), 3.6rem)", lineHeight: 1.3 }} className="mt-1 font-semibold text-balance break-words">
              {words.forYou(name)}
            </p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              style={{ background: palette.accent, color: palette.sky[0], fontSize: "clamp(.95rem, 4cqw, 1.15rem)" }}
              className="nyw-seal mt-7 size-28 rounded-full font-semibold transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-transparent active:scale-95"
            >
              {words.open}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const subscribeHash = (tell: () => void) => {
  window.addEventListener("hashchange", tell);
  return () => window.removeEventListener("hashchange", tell);
};
const readHash = () => window.location.hash;

/** The page a wish link opens: reads the wish from the address and shows it. */
export function NewYearWishFromLink({ makeHref, year = 2027 }: { makeHref?: string; year?: number }) {
  const hash = useSyncExternalStore(subscribeHash, readHash, readNone);
  if (hash === null) return <div className="h-full w-full" style={{ background: PALETTES.gold.sky[0] }} />;
  const wish = wishFromHash(hash);
  if (wish) return <NewYearWishScene key={hash} wish={wish} makeHref={makeHref} />;
  return (
    <div className="relative h-full w-full">
      <NewYearWishScene wish={{ to: "", from: "", message: 0, language: "en", theme: "gold", year }} makeHref={makeHref} startOpen />
      {hash.length > 1 && (
        <p role="alert" className="absolute inset-x-0 top-4 mx-auto w-fit max-w-[90%] rounded-full bg-black/50 px-4 py-2 text-center text-sm text-white">
          This link is cut short, so the name is missing. Ask for it again.
        </p>
      )}
    </div>
  );
}

/**
 * Canvas fireworks for NewYearWish: rockets, round bursts, and bursts whose sparks fly into the
 * shape of a word (a name, or the year) before they fall. No dependencies.
 */

export interface FireworksOptions {
  /** Spark colours, as "r,g,b". */
  colors: string[];
  /** Where the water starts, as a part of the height; sparks above it are mirrored below. */
  horizon: number;
}

export interface Fireworks {
  /** Sends one rocket up; x and y are parts of the width and height. */
  launch: (x?: number, y?: number) => void;
  /** Sends a rocket up that bursts into the text. */
  write: (text: string, font: string, y?: number) => void;
  /** Rockets a second on their own; 0 for a quiet sky. */
  setRate: (perSecond: number) => void;
  /** One still picture, for reduced motion and thumbnails. Without a text it keeps the last one. */
  still: (text?: string, font?: string) => void;
  start: () => void;
  stop: () => void;
  resize: () => void;
  clear: () => void;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  /** Text sparks only: the point of the letter it flies to, and how long it stays. */
  tx?: number;
  ty?: number;
  hold?: number;
}

interface Rocket {
  x: number;
  y: number;
  targetY: number;
  vy: number;
  drift: number;
  color: string;
  burst: () => void;
}

const MAX_SPARKS = 2600;
const GRAVITY = 70;
/** Height of written text, as a part of the canvas. */
const TEXT_AT = 0.2;

/** Small seeded generator, so a still picture is the same on every draw. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Points inside the letters of `text`, centred on 0,0 and at most `width` wide. */
function letterPoints(text: string, font: string, width: number, height: number, limit: number, random: () => number): { x: number; y: number }[] {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  const base = 100;
  ctx.font = font.replace("{size}", String(base));
  const measured = Math.max(1, ctx.measureText(text).width);
  const size = Math.max(14, Math.min((base * width) / measured, height));
  const w = Math.ceil((measured * size) / base + size * 0.6);
  const h = Math.ceil(size * 1.9);
  canvas.width = w;
  canvas.height = h;
  ctx.font = font.replace("{size}", String(size));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.fillText(text, w / 2, h / 2);
  const { data } = ctx.getImageData(0, 0, w, h);
  let inked = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 128) inked++;
  if (!inked) return [];
  const step = Math.max(1.6, Math.sqrt(inked / limit));
  const points: { x: number; y: number }[] = [];
  // Each point sits somewhere in its cell, so the letters look like sparks and not like a grid.
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const px = Math.min(w - 1, x + random() * step);
      const py = Math.min(h - 1, y + random() * step);
      if (data[(Math.floor(py) * w + Math.floor(px)) * 4 + 3] > 128) points.push({ x: px - w / 2, y: py - h / 2 });
    }
  }
  return points;
}

export function createFireworks(canvas: HTMLCanvasElement, options: FireworksOptions): Fireworks {
  const ctx = canvas.getContext("2d");
  const { colors, horizon } = options;
  let width = 0;
  let height = 0;
  let sparks: Spark[] = [];
  let rockets: Rocket[] = [];
  let rate = 0;
  let wait = 0.4;
  let frame = 0;
  let last = 0;
  let random: () => number = Math.random;
  let stillText = "";
  let stillFont = "";

  const pick = () => colors[Math.floor(random() * colors.length)];

  function resize() {
    const box = canvas.getBoundingClientRect();
    // offsetWidth ignores CSS transforms, so a scaled-down preview keeps its real size.
    width = canvas.offsetWidth || box.width;
    height = canvas.offsetHeight || box.height;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  const unit = () => Math.min(width, height * 0.9);

  function burst(x: number, y: number, color: string) {
    const room = MAX_SPARKS - sparks.length;
    const count = Math.min(room, Math.round(70 + random() * 50));
    const speed = unit() * (0.3 + random() * 0.22);
    const second = random() < 0.45 ? pick() : color;
    const ring = random() < 0.25;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + random() * 0.12;
      const v = speed * (ring ? 0.92 + random() * 0.08 : Math.sqrt(random()) * 0.95 + 0.05);
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        age: 0,
        life: 1.3 + random() * 0.9,
        size: 1.1 + random() * 0.9,
        color: i % 3 === 0 ? second : color,
      });
    }
  }

  function burstText(text: string, font: string, x: number, y: number) {
    const points = letterPoints(text, font, width * 0.82, Math.min(height * 0.16, width * 0.3), width < 420 ? 850 : 1300, random);
    const main = colors[0];
    for (const p of points) {
      const angle = random() * Math.PI * 2;
      const v = unit() * (0.2 + random() * 0.55);
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        age: 0,
        life: 5.9 + random() * 0.8,
        size: 0.9 + random() * 0.8,
        color: random() < 0.3 ? "255,250,238" : random() < 0.85 ? main : pick(),
        tx: x + p.x,
        ty: y + p.y,
        hold: 3.8 + random() * 0.6,
      });
    }
  }

  function rocket(x: number, targetY: number, color: string, onBurst: () => void) {
    const from = height * horizon;
    // Slows to a stop at the height it bursts at.
    rockets.push({ x, y: from, targetY, vy: -Math.sqrt(2 * 260 * Math.max(20, from - targetY)), drift: (random() - 0.5) * 14, color, burst: onBurst });
  }

  function launch(x = 0.14 + random() * 0.72, y = 0.12 + random() * 0.32) {
    const color = pick();
    const px = x * width;
    const py = y * height;
    rocket(px, py, color, () => burst(px, py, color));
  }

  function write(text: string, font: string, y = TEXT_AT) {
    rocket(width / 2, height * y, colors[0], () => burstText(text, font, width / 2, height * y));
  }

  function step(dt: number) {
    if (rate > 0) {
      wait -= dt;
      if (wait <= 0) {
        launch();
        wait = (0.6 + random() * 0.8) / rate;
      }
    }
    rockets = rockets.filter((r) => {
      r.vy += 260 * dt;
      r.y += r.vy * dt;
      r.x += r.drift * dt;
      if (r.vy < -14 && r.y > r.targetY) return true;
      r.burst();
      return false;
    });
    sparks = sparks.filter((s) => {
      s.age += dt;
      if (s.tx !== undefined && s.ty !== undefined && s.age < (s.hold ?? 0)) {
        // Fly out for a moment, then ease into the letter.
        const pull = Math.min(1, Math.max(0, (s.age - 0.16) / 0.5));
        const drag = Math.exp(-(2 + pull * 9) * dt);
        s.vx = s.vx * drag + (s.tx - s.x) * 34 * pull * dt;
        s.vy = s.vy * drag + (s.ty - s.y) * 34 * pull * dt;
      } else {
        const drag = Math.exp(-1.9 * dt);
        s.vx *= drag;
        s.vy = s.vy * drag + GRAVITY * dt;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      return s.age < s.life;
    });
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const r of rockets) {
      const glow = ctx.createLinearGradient(r.x, r.y, r.x, r.y + 26);
      glow.addColorStop(0, `rgba(${r.color},0.9)`);
      glow.addColorStop(1, `rgba(${r.color},0)`);
      ctx.strokeStyle = glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.drift * 0.05, r.y + 26);
      ctx.stroke();
    }
    for (const s of sparks) {
      const held = s.tx !== undefined && s.age < (s.hold ?? 0);
      const fade = held ? 1 : Math.max(0, 1 - ((s.age - (s.hold ?? 0)) / (s.life - (s.hold ?? 0))) ** 2);
      const twinkle = held ? 0.72 + 0.28 * Math.sin(s.age * 9 + s.x) : 1;
      if (held && s.age > 0.6) {
        // A soft glow around the letters once they have formed.
        ctx.fillStyle = `rgba(${s.color},${(0.1 * Math.min(1, s.age - 0.6)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(${s.color},${(fade * twinkle).toFixed(3)})`;
      ctx.lineWidth = s.size * 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.045 - 0.01, s.y - s.vy * 0.045 - 0.01);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    // The river keeps a squashed, faint copy of the sky.
    const line = height * horizon;
    const water = height - line;
    if (water > 4 && (sparks.length || rockets.length)) {
      const ratio = canvas.width / Math.max(1, width);
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.translate(0, line);
      ctx.scale(1, (-water * 0.72) / line);
      ctx.drawImage(canvas, 0, 0, canvas.width, line * ratio, 0, -line, width, line);
      ctx.restore();
    }
  }

  function tick(time: number) {
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016);
    last = time;
    step(dt);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function clear() {
    sparks = [];
    rockets = [];
    ctx?.clearRect(0, 0, width, height);
  }

  return {
    launch,
    write,
    setRate: (perSecond) => {
      rate = perSecond;
    },
    still: (text = stillText, font = stillFont) => {
      stillText = text;
      stillFont = font;
      clear();
      const before = random;
      random = seeded(20270101);
      burst(width * 0.16, height * 0.1, colors[0]);
      burst(width * 0.86, height * 0.12, colors[1 % colors.length]);
      for (let i = 0; i < 26; i++) step(1 / 40);
      if (text && font) {
        burstText(text, font, width / 2, height * TEXT_AT);
        for (const s of sparks) {
          if (s.tx === undefined || s.ty === undefined) continue;
          Object.assign(s, { x: s.tx, y: s.ty, vx: 0, vy: 0, age: 1.5 });
        }
      }
      random = before;
      draw();
    },
    start: () => {
      if (frame) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    },
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    },
    resize,
    clear,
  };
}

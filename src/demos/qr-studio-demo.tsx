"use client";

import { useState, type ReactNode } from "react";
import { QrStudio, type QrStudioResult } from "@/components/gallery/qr-studio";
import { Toggle } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const SAMPLES = [
  { label: "Link", value: "antu-lofistack-gallery.vercel.app" },
  { label: "Email", value: "hello@riocoffee.com" },
  { label: "Phone", value: "+880 1712-345678" },
  { label: "Text", value: "Wi-Fi: RioGuest · Password on the counter" },
  { label: "Bangla", value: "ধন্যবাদ, আবার আসবেন!" },
] as const;

const CUP_LOGO =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7c2d12"/><path d="M16 26h26v10a13 13 0 0 1-26 0z" fill="#fde68a"/><path d="M42 29h3a5 5 0 0 1 0 10h-4" fill="none" stroke="#fde68a" stroke-width="4"/><path d="M23 14c0 4-3 4-3 8M30 14c0 4-3 4-3 8M37 14c0 4-3 4-3 8" fill="none" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/></svg>`,
  );

export function QrStudioPlayground() {
  const [sample, setSample] = useState(0);
  const [showStyle, setShowStyle] = useState(true);
  const [last, setLast] = useState<QrStudioResult | null>(null);

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <QrStudio
            key={sample}
            defaultValue={SAMPLES[sample].value}
            showStyle={showStyle}
            urlParam="qr"
            defaultLogo="badge"
            onChange={setLast}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">
            {last
              ? `onChange → { kind: "${last.kind}", version: ${last.version}, ecl: "${last.ecl}", payload: "${last.payload}" }`
              : "onChange → null (nothing to encode)"}
          </p>
        </div>
      }
      controls={
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-fg-muted">Try a sample</span>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLES.map((s, i) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    // A ?qr= value in the address bar wins over defaultValue, so drop it when picking a sample.
                    const url = new URL(window.location.href);
                    if (url.searchParams.has("qr")) {
                      url.searchParams.delete("qr");
                      window.history.replaceState(window.history.state, "", url);
                    }
                    setSample(i);
                  }}
                  aria-pressed={sample === i}
                  className={
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none " +
                    (sample === i
                      ? "border-accent/50 bg-accent-soft text-accent"
                      : "border-line bg-surface-sunken text-fg-muted hover:text-fg")
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1 border-t border-line pt-3">
            <Toggle label="Style panel" checked={showStyle} onChange={setShowStyle} />
          </div>
          <p className="text-xs leading-relaxed text-fg-muted">
            Type <span className="font-medium text-fg">example.com</span>, an email, a phone number or any text, and
            the type switches on its own. For a phone number, pick <span className="font-medium text-fg">Call</span>,{" "}
            <span className="font-medium text-fg">SMS</span> or <span className="font-medium text-fg">WhatsApp</span>.{" "}
            <span className="font-medium text-fg">Copy share link</span> gives a link that opens this page with the same
            QR code ready.
          </p>
        </>
      }
    />
  );
}

/** Renders the studio at a fixed design width, scaled down to fit small tiles. */
function Mini({ width, height, scale, children }: { width: number; height: number; scale: number; children: ReactNode }) {
  return (
    <div className="overflow-hidden" style={{ width: width * scale, height: height * scale }}>
      <div className="origin-top-left" style={{ width, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

const TILE = { width: 760, height: 660, scale: 0.55 } as const;

export function QrStudioStates() {
  const compact = { showStyle: false, description: "" } as const;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <StateTile label="Link · riocoffee.com becomes https://riocoffee.com">
        <Mini {...TILE}>
          <QrStudio {...compact} title="Link" defaultValue="riocoffee.com" />
        </Mini>
      </StateTile>
      <StateTile label="Email · opens a new email, mail badge">
        <Mini {...TILE}>
          <QrStudio {...compact} title="Email" defaultValue="hello@riocoffee.com" defaultPreset="ocean" defaultLogo="badge" />
        </Mini>
      </StateTile>
      <StateTile label="Phone · WhatsApp chat">
        <Mini {...TILE}>
          <QrStudio
            {...compact}
            title="Phone"
            defaultValue="+880 1712-345678"
            defaultPhoneAction="whatsapp"
            defaultPreset="forest"
            defaultLogo="badge"
          />
        </Mini>
      </StateTile>
      <StateTile label="Plain text · Bangla works too">
        <Mini {...TILE}>
          <QrStudio {...compact} title="Text" defaultValue="ধন্যবাদ, আবার আসবেন!" defaultPreset="sunset" />
        </Mini>
      </StateTile>
      <StateTile label="Your own logo in the middle">
        <Mini {...TILE}>
          <QrStudio
            {...compact}
            title="Logo"
            defaultValue="riocoffee.com/menu"
            defaultPreset="classic"
            defaultLogo="image"
            defaultLogoSrc={CUP_LOGO}
            defaultCaption="See our menu"
          />
        </Mini>
      </StateTile>
      <StateTile label="Low contrast · scan warning">
        <Mini {...TILE}>
          <QrStudio
            {...compact}
            title="Warning"
            defaultValue="riocoffee.com"
            defaultStyle={{ dots: "dots", eyes: "dot", fg: "#facc15", bg: "#ffffff" }}
          />
        </Mini>
      </StateTile>
      <StateTile label="Too long for one code">
        <Mini {...TILE}>
          <QrStudio {...compact} title="Too long" defaultValue={"Rio Coffee menu. ".repeat(90)} defaultLogo="badge" />
        </Mini>
      </StateTile>
      <StateTile label="Empty · waiting for content">
        <Mini {...TILE}>
          <QrStudio {...compact} title="Empty" defaultValue="" />
        </Mini>
      </StateTile>
    </div>
  );
}

export function QrStudioCard() {
  return (
    <Mini width={760} height={660} scale={0.34}>
      <QrStudio showStyle={false} defaultValue="riocoffee.com" defaultLogo="badge" />
    </Mini>
  );
}

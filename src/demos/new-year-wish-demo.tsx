"use client";

import { useState } from "react";
import { NewYearWish, NewYearWishScene, wishToHash, type Wish } from "@/components/gallery/new-year-wish";
import { Segmented } from "@/components/site/controls";
import { PlaygroundShell, StateTile } from "@/components/site/playground-shell";

const LANGUAGES = ["বাংলা", "English"] as const;
const MOMENTS = ["When it opens", "At midnight"] as const;
const SKIES = ["Gold", "Rose", "Aqua"] as const;

export function NewYearWishPlayground() {
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>("বাংলা");
  const [moment, setMoment] = useState<(typeof MOMENTS)[number]>("When it opens");
  const [sky, setSky] = useState<(typeof SKIES)[number]>("Gold");
  const [wish, setWish] = useState<Wish | null>(null);
  const bangla = language === "বাংলা";

  return (
    <PlaygroundShell
      stage={
        <div className="flex w-full max-w-4xl min-w-0 flex-col gap-3">
          <NewYearWish
            key={`${language}-${moment}-${sky}`}
            defaultLanguage={bangla ? "bn" : "en"}
            defaultTo={bangla ? "রেহানা" : "Rehana"}
           
            defaultTheme={sky.toLowerCase() as Wish["theme"]}
            defaultMoment={moment === "At midnight" ? "midnight" : "live"}
            onChange={setWish}
          />
          <p className="truncate font-mono text-[11px] text-fg-muted">{wish ? `onChange → /wish${wishToHash(wish)}` : "onChange → waiting"}</p>
        </div>
      }
      controls={
        <>
          <Segmented label="Language" options={LANGUAGES} value={language} onChange={setLanguage} />
          <Segmented label="Preview" options={MOMENTS} value={moment} onChange={setMoment} />
          <Segmented label="Sky" options={SKIES} value={sky} onChange={setSky} />
          <p className="text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Open it</span> shows the real page: a sealed wish, then the name in sparks and a countdown to
            midnight on the reader&apos;s own clock.
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            The wish is in the part of the link after <code className="font-mono">#</code>, which browsers never send to a server.
          </p>
        </>
      }
    />
  );
}

const WISH: Wish = { to: "Rehana", from: "Nadia", message: 0, language: "en", theme: "gold", year: 2027 };
const BANGLA: Wish = { ...WISH, to: "রেহানা", from: "নাদিয়া", language: "bn" };

function Phone({ wish, moment, cover }: { wish: Wish; moment?: "live" | "midnight"; cover?: boolean }) {
  return (
    <div className="h-[480px] w-[270px] overflow-hidden rounded-3xl shadow-lg">
      <NewYearWishScene wish={wish} moment={moment} startOpen={!cover} still />
    </div>
  );
}

export function NewYearWishStates() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <StateTile label="Sealed, as the link opens">
        <Phone wish={BANGLA} cover />
      </StateTile>
      <StateTile label="Counting down, in Bangla">
        <Phone wish={BANGLA} />
      </StateTile>
      <StateTile label="Midnight">
        <Phone wish={BANGLA} moment="midnight" />
      </StateTile>
      <StateTile label="English, rose sky, own message">
        <Phone wish={{ ...WISH, theme: "rose", message: "Thank you for every cup of cha this year. More in 2027!" }} />
      </StateTile>
      <StateTile label="Midnight, aqua sky, long name">
        <Phone wish={{ ...WISH, theme: "aqua", to: "Mohammad Ashraful Islam", message: 1 }} moment="midnight" />
      </StateTile>
      <StateTile label="No names: still a wish">
        <Phone wish={{ ...WISH, to: "", from: "", message: 2 }} />
      </StateTile>
    </div>
  );
}

export function NewYearWishCard() {
  return (
    <div className="h-[170px] w-[260px] overflow-hidden rounded-xl">
      <div className="origin-top-left" style={{ width: 520, height: 340, transform: "scale(0.5)" }}>
        <NewYearWishScene wish={{ ...WISH, to: "", from: "" }} moment="midnight" startOpen still />
      </div>
    </div>
  );
}

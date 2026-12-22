import type { Metadata } from "next";
import { NewYearWishFromLink } from "@/components/gallery/new-year-wish-scene";

const title = "A New Year wish for you";
const description = "Someone wrote you a wish for 2027. Tap to open it.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, type: "website" },
  twitter: { card: "summary_large_image", title, description },
  // A private wish, not a page to find in search.
  robots: { index: false },
};

/** The wish itself is in the part of the address after "#", which only the browser reads. */
export default function WishPage() {
  return (
    <main className="fixed inset-0 bg-[#070b1f]">
      <h1 className="sr-only">{title}</h1>
      <NewYearWishFromLink makeHref="/components/new-year-wish" />
    </main>
  );
}

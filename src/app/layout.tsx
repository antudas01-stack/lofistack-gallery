import type { Metadata } from "next";
import { Cinzel, Cormorant_Garamond, Geist, Geist_Mono, Noto_Serif_Bengali, Pinyon_Script } from "next/font/google";
import Script from "next/script";
import { siteConfig } from "@/site.config";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Invitation fonts: exposed as the CSS variables FlipInvitation reads. Not preloaded,
// so the files only download on pages that actually render an invitation.
const invitationScript = Pinyon_Script({
  weight: "400",
  subsets: ["latin"],
  variable: "--inv-font-script",
  preload: false,
});
const invitationSerif = Cormorant_Garamond({
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--inv-font-serif",
  preload: false,
});
const invitationCaps = Cinzel({ subsets: ["latin"], variable: "--inv-font-caps", preload: false });
// Bangla names and messages in the New Year wish.
const banglaSerif = Noto_Serif_Bengali({ subsets: ["bengali"], variable: "--inv-font-bangla", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.siteUrl),
  title: {
    default: siteConfig.name,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
};

// Applies the saved (or system) theme before paint to avoid a flash.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${invitationScript.variable} ${invitationSerif.variable} ${invitationCaps.variable} ${banglaSerif.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans">
        <Script id="theme-init" strategy="beforeInteractive">
          {themeScript}
        </Script>
        {children}
      </body>
    </html>
  );
}

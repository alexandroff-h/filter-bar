import type { Metadata, Viewport } from "next";
import { Figtree, Geist, Geist_Mono, Inter } from "next/font/google";
import { ConfiguratorPanel } from "@/demo/configurator";
import { renderThemeCss } from "@/demo/config/themes";
import { SITE } from "@/demo/site/constants";
import { SHARE_SIZE } from "@/demo/site/og/frame";
import { DevTools } from "@/demo/site/dev-tools";
import { SiteDials } from "@/demo/site/dials";
import { DEFAULT_MODE, modeBootScript } from "@/demo/theme";
import "./globals.css";

// next/font self-hosts every font at build time: no requests to Google at runtime.

// The page's typeface (Harry's site).
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

// Literal code, and Theme 1's table headers.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Theme 1's typeface: the demo window opens on it.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Theme 3's typeface. Not preloaded: most visitors never pick that theme.
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  preload: false,
});

const DESCRIPTION = "A filter bar for data tables, with a count on every suggestion. Free and open source, for React and shadcn/ui.";
const SHARE_DESCRIPTION = "A filter bar for data tables, with a count on every suggestion.";
const SHARE_VIDEO = `${SITE.url}/og/filter-bar.mp4`;

// The preview image comes from app/opengraph-image.tsx and app/twitter-image.tsx,
// the icons from app/icon.svg, app/apple-icon.png and app/favicon.ico: Next adds their tags.
// The preview video is recorded from the real bar by scripts/og-video.mjs. Apps
// that play og:video show it; everywhere else the image stays the preview.
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: "Filter bar by Harry Alexandroff", template: "%s · Filter bar" },
  description: DESCRIPTION,
  applicationName: "Filter bar",
  authors: [{ name: SITE.author, url: SITE.authorUrl }],
  creator: SITE.author,
  // Filters live in the query string; every view is the same page to a search engine.
  alternates: { canonical: "/" },
  openGraph: {
    title: "Filter bar by Harry Alexandroff",
    description: SHARE_DESCRIPTION,
    url: "/",
    siteName: "Filter bar",
    locale: "en_US",
    type: "website",
    videos: [{ url: SHARE_VIDEO, secureUrl: SHARE_VIDEO, type: "video/mp4", width: SHARE_SIZE.width, height: SHARE_SIZE.height }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Filter bar by Harry Alexandroff",
    description: SHARE_DESCRIPTION,
  },
};

// The browser's bar matches the page: --site-page in light and dark (app/site.css).
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#081829" },
  ],
};

// Every demo theme, light and dark, as one stylesheet in the server HTML.
const themeCss = renderThemeCss();

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The boot script sets the saved (or system) mode before paint; React leaves the attribute alone.
    <html
      lang="en"
      data-mode={DEFAULT_MODE}
      suppressHydrationWarning
      className={`${geist.variable} ${geistMono.variable} ${inter.variable} ${figtree.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: modeBootScript }} />
        <style id="demo-themes" dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <ConfiguratorPanel />
        <SiteDials />
        {/* DialKit's panel and Agentation. Development only. */}
        <DevTools />
      </body>
    </html>
  );
}

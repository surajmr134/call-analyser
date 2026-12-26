import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./globals.css";

const sans = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "HTSyndicate Call Analyser",
  description: "Practise full sales calls with a prospect who behaves like a real one, then see what to fix.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#0d0d0f", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta property="og:title" content="HTSyndicate Call Analyser" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body className={sans.variable}>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}

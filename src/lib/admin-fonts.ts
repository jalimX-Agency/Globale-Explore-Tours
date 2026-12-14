import { Oswald, Cabin } from "next/font/google";

// Admin-only font set: same families and CSS variables as the public site (src/lib/fonts.ts) but
// only the weights the admin really uses, so the dashboard downloads fewer font files.
export const oswald = Oswald({
  variable: "--font-oswald",
  weight: ["500", "600"],
  subsets: ["latin"],
});

export const inter = Cabin({
  variable: "--font-inter",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

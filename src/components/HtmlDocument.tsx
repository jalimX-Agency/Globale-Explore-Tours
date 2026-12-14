import { oswald, inter } from "@/lib/fonts";
import { oswald as adminOswald, inter as adminInter } from "@/lib/admin-fonts";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { GoogleTagManagerScript, GoogleTagManagerNoscript } from "@/components/GoogleTagManager";
import { TrustpilotWidgetScript } from "@/components/TrustpilotWidget";

// Shared <html>/<body> shell for the app's two root layouts — the public site's
// (app/[locale]/layout.tsx) and the admin's (app/admin/layout.tsx). The public site is its own
// root layout (instead of sitting under a single app/layout.tsx) so `lang` can come from the
// [locale] segment and ship in the server-rendered HTML: a single top-level root layout can't
// read params below it, which left every EN/ES page served as <html lang="fr"> to any crawler
// that doesn't run JavaScript (most AI answer-engine crawlers don't).
//
// `private` marks a page nobody should index (the admin): it skips GTM, Google Analytics and the
// Trustpilot widget (three third-party scripts that add load time and pollute the site's stats with
// staff visits) and loads only the font weights the dashboard uses.
export function HtmlDocument({ lang, children, private: isPrivate = false }: { lang: string; children: React.ReactNode; private?: boolean }) {
  const fonts = isPrivate ? [adminOswald, adminInter] : [oswald, inter];
  return (
    <html lang={lang} className={`${fonts[0].variable} ${fonts[1].variable} h-full antialiased`}>
      {/* The rule targets pages/-router files; this only ever renders inside App Router root
          layouts, where a literal <head> is the documented pattern. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        {!isPrivate && <GoogleTagManagerScript />}
        {!isPrivate && <TrustpilotWidgetScript />}
      </head>
      <body className="min-h-full flex flex-col font-sans">
        {!isPrivate && <GoogleTagManagerNoscript />}
        {!isPrivate && <GoogleAnalytics />}
        {children}
      </body>
    </html>
  );
}

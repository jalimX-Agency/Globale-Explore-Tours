import type { Metadata } from "next";
import { SubscriptionPanel } from "./subscription-panel";

// The page itself is the same for everyone and stays static; the person's own link is read in the browser.
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ step: "confirmer" }, { step: "desinscription" }];
}

export const metadata: Metadata = { title: "Newsletter", robots: { index: false, follow: false }, alternates: { canonical: null, languages: {} } };

export default async function NewsletterPage({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-6 py-20 text-center">
      <SubscriptionPanel leaving={step === "desinscription"} />
    </main>
  );
}

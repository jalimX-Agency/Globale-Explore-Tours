"use client";

import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import type { EmailChoices } from "@/lib/crm-types";
import { saveEmailChoices } from "@/app/admin/(crm)/crm/messages-actions";
import { Checkbox } from "@/components/admin/ui/checkbox";

const CHOICES: { key: keyof EmailChoices; label: string; detail: string; adminOnly?: boolean }[] = [
  { key: "request", label: "Nouvelle demande du site", detail: "Tout de suite, pour répondre vite. La boîte contact@ la reçoit déjà.", adminOnly: true },
  { key: "morning", label: "Mon résumé du matin", detail: "Vers 8 h : mes relances et tâches du jour. Rien s'il n'y a rien à faire." },
  { key: "late", label: "Solde en retard", detail: "Une fois, le lendemain de la date prévue, même sans le résumé du matin." },
];

/** What this person receives by email. Each choice is kept as soon as it is made. */
export function EmailChoicesForm({ initial, mailbox, admin, onChange }: {
  initial: EmailChoices;
  /** Where the emails go; null when this account's address receives nothing. */
  mailbox: string | null;
  admin: boolean;
  onChange?: (choices: EmailChoices) => void;
}) {
  const [choices, setChoices] = useState(initial);
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null);

  async function choose(key: keyof EmailChoices, on: boolean) {
    const before = choices;
    const next = { ...choices, [key]: on };
    setChoices(next);
    setStatus(null);
    let ok = false;
    try {
      ok = (await saveEmailChoices(next)).ok;
    } catch (e) {
      unstable_rethrow(e);
    }
    if (!ok) setChoices(before);
    else onChange?.(next);
    setStatus(ok ? { text: "Choix enregistré." } : { text: "Le CRM n'a pas répondu : ce choix n'est pas enregistré. Réessayez.", bad: true });
  }

  return (
    <div>
      <ul className="divide-y divide-line">
        {CHOICES.filter((c) => admin || !c.adminOnly).map((c) => (
          <li key={c.key}>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3">
              <span>
                <span className="block text-sm font-medium">{c.label}</span>
                <span className="mt-0.5 block text-[13px] text-muted-foreground">{c.detail}</span>
              </span>
              <Checkbox checked={choices[c.key]} onCheckedChange={(on) => choose(c.key, on === true)} className="size-5" />
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {mailbox ? <>Envoyés à <span className="break-all">{mailbox}</span>. </> : "Cette adresse n'a pas de boîte email : rien ne peut lui être envoyé. "}
        Ces choix ne concernent que vous. La cloche, elle, montre toujours tout.
      </p>
      <p role="status" className={`mt-1 min-h-5 text-[13px] ${status?.bad ? "text-destructive" : "text-muted-foreground"}`}>{status?.text}</p>
    </div>
  );
}

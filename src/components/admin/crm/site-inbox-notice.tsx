"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/admin/ui/button";
import { importFromSite } from "@/app/admin/(crm)/crm/demandes/actions";

/** Says when something sent from the website has not reached the CRM yet. */
export function WaitingNotice({ waiting }: { waiting: { bookings: number; messages: number } | null }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!waiting) {
    return (
      <p role="status" className="rounded-lg border border-line bg-sunken px-4 py-3 text-sm">
        La base du site ne répond pas : impossible de vérifier si un envoi attend encore. Ceux déjà reçus sont ci-dessous.
      </p>
    );
  }
  const { bookings, messages } = waiting;
  if (bookings + messages === 0) return null;

  function send() {
    start(async () => {
      try {
        const { sent, failed } = await importFromSite();
        if (sent) toast.success(`${sent} envoi${sent > 1 ? "s" : ""} reçu${sent > 1 ? "s" : ""} dans le CRM`);
        if (failed) toast.error(`${failed} envoi${failed > 1 ? "s" : ""} en échec : réessayez plus tard`);
        router.refresh();
      } catch {
        toast.error("Impossible d'envoyer vers le CRM");
      }
    });
  }

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-sunken px-4 py-3 text-sm">
      <span>
        Pas encore dans le CRM : <strong>{bookings}</strong> demande{bookings > 1 ? "s" : ""} et <strong>{messages}</strong> message
        {messages > 1 ? "s" : ""} du site.
      </span>
      <Button type="button" variant="outline" size="sm" onClick={send} disabled={pending}>
        {pending ? "Envoi..." : "Les envoyer au CRM"}
      </Button>
    </div>
  );
}

export function CrmUnavailable({ kept = "Rien n'est perdu : les envois du site sont conservés en attendant." }: { kept?: string }) {
  return (
    <p role="alert" className="rounded-lg border border-line bg-sunken px-4 py-3 text-sm">
      Le CRM ne répond pas. {kept} Rechargez la page dans un moment.
    </p>
  );
}

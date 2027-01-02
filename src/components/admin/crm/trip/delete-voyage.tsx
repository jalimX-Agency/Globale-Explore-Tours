"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { money } from "@/lib/trip";
import { deleteVoyage } from "@/app/admin/(crm)/crm/actions";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/admin/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Problem } from "../quote/quote-parts";

export type VoyageToDelete = {
  name: string;
  client: string;
  request_id?: number | null;
  trip?: { id: number; reference: string; paid_cents: number; cancelled: boolean } | null;
  quotes: { reference: string; sent: boolean }[];
};

/** A trip made by mistake or for a try: it goes whole. With a payment it stays, and the window says what to do instead. */
export function DeleteVoyage({ v, open, onClose, onDone, finalFocus, onTripPage }: {
  v: VoyageToDelete; open: boolean; onClose: () => void; onDone: () => void; finalFocus: () => HTMLElement | true;
  /** Already on the page where payments are corrected. */
  onTripPage?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { trip } = v;
  const paid = !!trip && trip.paid_cents > 0;
  const quotes = [...new Map(v.quotes.map((q) => [q.reference, q])).values()]; // one line per quote, whatever its versions
  const sent = v.quotes.some((q) => q.sent);

  const erase = () => start(async () => {
    setError(null);
    try {
      const res = await deleteVoyage(trip ? { trip: trip.id } : { request: v.request_id! });
      if (!res.ok) return setError(res.error ?? "Réessayez.");
      toast.success(`Voyage supprimé : ${v.name}, ${v.client}.`);
      onDone();
    } catch (e) {
      unstable_rethrow(e);
      setError("Le CRM n'a pas répondu. Réessayez.");
    }
  });

  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogTitle>{paid ? "Un paiement est noté" : "Supprimer ce voyage ?"}</AlertDialogTitle>
        <AlertDialogDescription render={<div />} className="space-y-2">
          <p><strong className="text-foreground">{v.name}</strong>, {v.client}</p>
          {paid ? (
            <>
              <p>{money(trip.paid_cents)} reçus : ce voyage compte dans vos chiffres, il ne se supprime pas tel quel.</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>C&apos;était une erreur ou un essai ? {trip.cancelled ? "Cliquez sur «\u00a0Reprendre ce voyage\u00a0», puis dans" : "Dans"} «&nbsp;Paiements&nbsp;», «&nbsp;Corriger&nbsp;» : supprimez le paiement, et revenez ici.</li>
                {!trip.cancelled && <li>Le voyage n&apos;a plus lieu ? Annulez-le : le remboursement se note au même endroit.</li>}
              </ul>
            </>
          ) : (
            <>
              <ul className="list-disc space-y-1 pl-5 text-foreground">
                {v.request_id && <li>La demande et ses rappels</li>}
                {quotes.map((q) => <li key={q.reference}>Le devis {q.reference}</li>)}
                {trip && <li>Le dossier {trip.reference}, ses voyageurs et ses documents</li>}
              </ul>
              {sent && <p>Le client garde le PDF qu&apos;il a reçu.</p>}
              <p>La fiche de {v.client} reste, avec vos notes et vos échanges.</p>
              <p className="font-medium text-destructive">Impossible à annuler.</p>
            </>
          )}
        </AlertDialogDescription>
        <Problem>{error}</Problem>
        <div className="flex justify-end gap-2 max-lg:[&>*]:min-h-11">
          <AlertDialogCancel size="sm" disabled={pending}>{paid ? "Fermer" : "Garder"}</AlertDialogCancel>
          {!paid && <Button size="sm" variant="destructive" disabled={pending} onClick={erase}>{pending ? "Suppression…" : "Supprimer"}</Button>}
          {paid && !onTripPage && <Link href={`/admin/crm/dossiers/${trip.id}`} className={buttonVariants({ size: "sm" })}>Ouvrir le dossier</Link>}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ContactHeader, DeleteButton, Facts, Inbox } from "@/components/admin/inbox";
import { Segmented } from "@/components/admin/editor/list";
import { TrustpilotInviteButton } from "@/components/admin/trustpilot-invite-button";
import { deleteBooking, updateBookingStatus } from "./actions";
import { BOOKING_STATUSES } from "./schema";

type Row = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  tourId: string | null;
  tourName: string | null;
  preferredDate: string | null;
  guests: number;
  children: number;
  duration: string;
  budget: string;
  destinationsInterest: string;
  hearAboutUs: string;
  message: string;
  language: string;
  status: string;
  createdAt: string;
  createdAtFull: string;
};

type Status = (typeof BOOKING_STATUSES)[number];

const STATUS_LABEL: Record<Status, string> = {
  pending: "En attente",
  contacted: "Contacté",
  confirmed: "Confirmé",
  cancelled: "Annulé",
};

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export function DemandesTable({ data }: { data: Row[] }) {
  // Local copy so a status change or a delete shows at once, without waiting for the page.
  const [rows, setRows] = useState(data);
  const patch = (id: string, status: string) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));

  async function setStatus(booking: Row, status: Status) {
    if (status === booking.status) return;
    patch(booking.id, status);
    try {
      await updateBookingStatus(booking.id, { status });
      toast.success(`Statut : ${STATUS_LABEL[status]}`);
    } catch {
      patch(booking.id, booking.status);
      toast.error("Impossible de mettre à jour le statut");
    }
  }

  async function remove(id: string) {
    try {
      await deleteBooking(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
      toast.success("Demande supprimée");
    } catch {
      toast.error("Impossible de supprimer la demande");
    }
  }

  const travellers = (b: Row) => plural(b.guests, "adulte") + (b.children > 0 ? `, ${plural(b.children, "enfant")}` : "");

  return (
    <Inbox
      items={rows}
      filters={[
        ...BOOKING_STATUSES.map((s) => ({ value: s as string, label: STATUS_LABEL[s], match: (b: Row) => b.status === s })),
        { value: "all", label: "Toutes", match: () => true },
      ]}
      defaultFilter="pending"
      searchPlaceholder="Rechercher un nom, un email, un voyage..."
      searchText={(b) => `${b.firstName} ${b.lastName} ${b.email} ${b.tourName ?? ""}`}
      row={(b) => ({
        name: `${b.firstName} ${b.lastName}`,
        line: `${b.tourName ?? (b.destinationsInterest || "Sur mesure")} · ${travellers(b)}`,
        date: b.createdAt,
        marked: b.status === "pending",
        tag: STATUS_LABEL[b.status as Status],
      })}
      emptyText="Aucune demande dans ce filtre."
    >
      {(b) => (
        <>
          <ContactHeader
            name={`${b.firstName} ${b.lastName}`}
            email={b.email}
            phone={b.phone}
            date={b.createdAtFull}
            subject={b.tourName ? `Votre demande : ${b.tourName}` : "Votre demande de voyage"}
          />
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <span className="text-xs text-muted-foreground">Statut</span>
            <Segmented
              label="Statut de la demande"
              value={b.status as Status}
              onChange={(status) => void setStatus(b, status)}
              options={BOOKING_STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))}
            />
            {b.status === "confirmed" && (
              <TrustpilotInviteButton email={b.email} name={`${b.firstName} ${b.lastName}`} referenceId={b.id} />
            )}
          </div>
          <Facts
            items={[
              {
                label: "Voyage",
                value: b.tourId ? (
                  <Link href={`/admin/tours/${b.tourId}`} className="text-brand-accent hover:underline">
                    {b.tourName}
                  </Link>
                ) : null,
              },
              { label: "Date souhaitée", value: b.preferredDate },
              { label: "Voyageurs", value: travellers(b) },
              { label: "Durée souhaitée", value: b.duration },
              { label: "Budget par personne", value: b.budget },
              { label: "Destinations d'intérêt", value: b.destinationsInterest },
              { label: "Connu via", value: b.hearAboutUs },
              { label: "Langue", value: b.language.toUpperCase() },
            ]}
          />
          {b.message && <p className="max-w-2xl border-t border-line pt-4 text-sm break-words whitespace-pre-wrap">{b.message}</p>}
          <div className="flex justify-end border-t border-line pt-4">
            <DeleteButton
              title="Supprimer cette demande ?"
              description={`Cette action est irréversible. La demande de ${b.firstName} ${b.lastName} sera définitivement supprimée.`}
              onConfirm={() => remove(b.id)}
            />
          </div>
        </>
      )}
    </Inbox>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Mail, MailOpen, UserPlus } from "lucide-react";
import { ContactHeader, DeleteButton, Inbox } from "@/components/admin/inbox";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { frDate, type SiteMessage } from "@/lib/crm-types";
import { createRequestFromMessage, deleteMessage, setMessageRead } from "./actions";

type Row = Omit<SiteMessage, "id"> & { id: string; messageId: number };

export function MessagesTable({ data }: { data: SiteMessage[] }) {
  // Local copy so reading or deleting shows at once, without waiting for the page to reload.
  const [rows, setRows] = useState<Row[]>(() => data.map((m) => ({ ...m, id: String(m.id), messageId: m.id })));
  const [converting, setConverting] = useState(false);
  const patch = (id: string, changes: Partial<Row>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  async function setRead(row: Row, read: boolean) {
    patch(row.id, { read });
    try {
      await setMessageRead(row.messageId, read);
    } catch {
      patch(row.id, { read: !read });
      toast.error("Impossible de mettre à jour le message");
    }
  }

  async function convert(row: Row) {
    setConverting(true);
    try {
      patch(row.id, { contact_id: await createRequestFromMessage(row.messageId), read: true });
      toast.success("Demande créée dans le CRM");
    } catch {
      toast.error("Impossible de créer la demande");
    } finally {
      setConverting(false);
    }
  }

  async function remove(row: Row) {
    try {
      await deleteMessage(row.messageId);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      toast.success("Message supprimé");
    } catch {
      toast.error("Impossible de supprimer le message");
    }
  }

  return (
    <Inbox
      items={rows}
      filters={[
        { value: "unread", label: "Non lus", match: (m) => !m.read },
        { value: "all", label: "Tous", match: () => true },
      ]}
      defaultFilter="all"
      searchPlaceholder="Rechercher un nom, un email, un sujet..."
      searchText={(m) => `${m.name} ${m.email} ${m.subject ?? ""}`}
      row={(m) => ({ name: m.name, line: m.subject || m.message, date: frDate(m.received_at), marked: !m.read })}
      onOpen={(m) => {
        if (!m.read) void setRead(m, true);
      }}
      emptyText="Aucun message dans ce filtre."
    >
      {(m) => (
        <>
          <ContactHeader
            name={m.name}
            email={m.email}
            phone={m.phone ?? ""}
            date={frDate(m.received_at)}
            subject={`Re : ${m.subject || "votre message"}`}
          />
          <div className="max-w-2xl space-y-2 border-t border-line pt-4">
            <h3 className="text-sm font-semibold">{m.subject || "Message sans sujet"}</h3>
            <p className="text-sm break-words whitespace-pre-wrap">{m.message}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {m.contact_id ? (
              <Link href={`/admin/crm/prospects/${m.contact_id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Voir la fiche prospect
              </Link>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={() => void convert(m)} disabled={converting}>
                <UserPlus />
                Créer une demande
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => void setRead(m, !m.read)}>
              {m.read ? <Mail /> : <MailOpen />}
              {m.read ? "Marquer comme non lu" : "Marquer comme lu"}
            </Button>
            <div className="ml-auto">
              <DeleteButton
                title="Supprimer ce message ?"
                description={`Cette action est irréversible. Le message de ${m.name} sera définitivement supprimé.`}
                onConfirm={() => remove(m)}
              />
            </div>
          </div>
        </>
      )}
    </Inbox>
  );
}

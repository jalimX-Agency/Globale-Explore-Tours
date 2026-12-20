"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Mail, MailOpen } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { ContactHeader, DeleteButton, Inbox } from "@/components/admin/inbox";
import { deleteMessage, setMessageRead } from "./actions";

type Row = {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  read: boolean;
  createdAt: string;
  createdAtFull: string;
};

export function MessagesTable({ data }: { data: Row[] }) {
  // Local copy so reading or deleting shows at once, without waiting for the page to reload.
  const [rows, setRows] = useState(data);
  const patch = (id: string, read: boolean) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, read } : r)));

  async function setRead(id: string, read: boolean) {
    patch(id, read);
    try {
      await setMessageRead(id, read);
    } catch {
      patch(id, !read);
      toast.error("Impossible de mettre à jour le message");
    }
  }

  async function remove(id: string) {
    try {
      await deleteMessage(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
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
      searchText={(m) => `${m.name} ${m.email} ${m.subject}`}
      row={(m) => ({ name: m.name, line: m.subject || m.message, date: m.createdAt, marked: !m.read })}
      onOpen={(m) => {
        if (!m.read) void setRead(m.id, true);
      }}
      emptyText="Aucun message dans ce filtre."
    >
      {(m) => (
        <>
          <ContactHeader
            name={m.name}
            email={m.email}
            phone={m.phone}
            date={m.createdAtFull}
            subject={`Re : ${m.subject || "votre message"}`}
          />
          <div className="max-w-2xl space-y-2 border-t border-line pt-4">
            <h3 className="text-sm font-semibold">{m.subject || "Message sans sujet"}</h3>
            <p className="text-sm break-words whitespace-pre-wrap">{m.message}</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Button type="button" variant="outline" size="sm" onClick={() => void setRead(m.id, !m.read)}>
              {m.read ? <Mail /> : <MailOpen />}
              {m.read ? "Marquer comme non lu" : "Marquer comme lu"}
            </Button>
            <DeleteButton
              title="Supprimer ce message ?"
              description={`Cette action est irréversible. Le message de ${m.name} sera définitivement supprimé.`}
              onConfirm={() => remove(m.id)}
            />
          </div>
        </>
      )}
    </Inbox>
  );
}

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Mail, MailOpen, Trash2, UserPlus } from "lucide-react";
import { ContactHeader, DeleteButton, Inbox } from "@/components/admin/inbox";
import { ConfirmDelete, listNames } from "@/components/admin/crm/selection";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { frDate, type SiteMessage } from "@/lib/crm-types";
import { bulkMessages, createRequestFromMessage, deleteMessage, setMessageRead } from "./actions";

type Row = Omit<SiteMessage, "id"> & { id: string; messageId: number };

const toRows = (data: SiteMessage[]): Row[] => data.map((m) => ({ ...m, id: String(m.id), messageId: m.id }));

export function MessagesTable({ data }: { data: SiteMessage[] }) {
  // Local copy so reading or deleting shows at once; the page's own answer then replaces it, keeping the filter and the search.
  const [rows, setRows] = useState<Row[]>(() => toRows(data));
  const [seen, setSeen] = useState(data);
  if (seen !== data) {
    setSeen(data);
    setRows(toRows(data));
  }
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
      bulk={(chosen, clear) => <BulkActions chosen={chosen} clear={clear} setRows={setRows} />}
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

const s = (n: number) => (n > 1 ? "s" : "");

function BulkActions({ chosen, clear, setRows }: { chosen: Row[]; clear: () => void; setRows: React.Dispatch<React.SetStateAction<Row[]>> }) {
  const [deleting, setDeleting] = useState(false);
  const [pending, start] = useTransition();
  const n = chosen.length;
  const unread = chosen.some((m) => !m.read);

  const run = (action: "read" | "unread" | "delete", said: (n: number) => string) => {
    setDeleting(false);
    start(async () => {
      try {
        const res = await bulkMessages(chosen.map((m) => m.messageId), action);
        if (res.error !== undefined) return void toast.error(res.error);
        const ids = chosen.map((m) => m.id);
        setRows((prev) =>
          action === "delete" ? prev.filter((m) => !ids.includes(m.id)) : prev.map((m) => (ids.includes(m.id) ? { ...m, read: action === "read" } : m))
        );
        toast.success(said(res.done));
        clear();
      } catch {
        toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
      }
    });
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => (unread ? run("read", (k) => `${k} message${s(k)} lu${s(k)}`) : run("unread", (k) => `${k} message${s(k)} non lu${s(k)}`))}
      >
        {unread ? <MailOpen className="size-3.5" aria-hidden /> : <Mail className="size-3.5" aria-hidden />}
        <span><span className="max-sm:sr-only">Marquer </span>{unread ? "lu" : "non lu"}{s(n)}</span>
      </Button>
      <Button size="sm" variant="destructive" disabled={pending} onClick={() => setDeleting(true)}>
        <Trash2 className="size-3.5" aria-hidden />
        Supprimer
      </Button>
      {deleting && (
        <ConfirmDelete
          title={`Supprimer ${n} message${s(n)} ?`}
          onClose={() => setDeleting(false)}
          onConfirm={() => run("delete", (k) => `${k} message${s(k)} supprimé${s(k)}`)}
        >
          <p><strong className="text-foreground">{listNames(chosen.map((m) => m.name))}</strong> : effacé{s(n)} définitivement. Les fiches et les demandes déjà créées restent.</p>
          {unread && <p>Il y a des messages non lus dans la sélection.</p>}
        </ConfirmDelete>
      )}
    </>
  );
}

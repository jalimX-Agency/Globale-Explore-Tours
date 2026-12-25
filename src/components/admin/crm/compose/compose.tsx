"use client";

import { createContext, useContext, useRef, useState } from "react";
import { unstable_rethrow, usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Mail } from "lucide-react";
import type { TripDetail } from "@/lib/crm-types";
import { keep, recall, useKept } from "@/lib/session-store";
import { sendMessage, type About } from "@/app/admin/(crm)/crm/messages-actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent } from "@/components/admin/ui/dialog";
import { cn } from "@/lib/utils";
import { aboutOf, ComposeForm, draftPrefix, type Waiting } from "./compose-form";

type Open = { about: About; template?: string };

export type ComposeApi = {
  /** Opens the window. Without a template, the one the CRM advises. */
  write: (about?: About, template?: string) => void;
  /** What a message left unfinished is about. */
  draft: About | null;
  dropDraft: () => void;
};

/** `?ecrire=1` or `?ecrire=devis-12`: a notification leads straight to the message. */
function asked(value: string | null, about: About): Open | null {
  if (!value) return null;
  const quote = /^devis-(\d+)$/.exec(value);
  return { about: quote ? { quote_id: Number(quote[1]) } : about };
}

const NONE: About = {};

/** The one place a client is written to, on whichever page it is opened. */
export function useComposer({ contactId, name, about = NONE, enabled = true, onTrip }: {
  contactId: number;
  name: string;
  about?: About;
  enabled?: boolean;
  onTrip?: (trip: TripDetail) => void;
}): { api: ComposeApi; element: React.ReactNode } {
  const path = usePathname();
  const link = useSearchParams().get("ecrire");
  const [local, setLocal] = useState<Open | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const back = useRef<HTMLElement | null>(null);
  const draftKey = useKept(draftPrefix(contactId));
  const waitKey = `whatsapp:${contactId}|`;
  const waiting = useKept(waitKey) !== null;
  const open = enabled ? (local ?? asked(link, about)) : null;

  const api: ComposeApi = {
    write: (to = about, template) => {
      back.current = document.activeElement as HTMLElement | null;
      setLocal({ about: to, template });
    },
    draft: draftKey ? aboutOf(draftKey) : null,
    dropDraft: () => {
      if (!draftKey) return;
      const text = recall(draftKey);
      keep(draftKey, null);
      toast.success("Brouillon supprimé.", { action: { label: "Défaire", onClick: () => keep(draftKey, text) } });
    },
  };

  function shut() {
    setLocal(null);
    if (link) window.history.replaceState(null, "", path);
  }

  function close() {
    if (busy.current) return;
    shut();
    if (draftKey) toast("Brouillon gardé. Rien n'est parti.");
  }

  function sent(trip?: TripDetail) {
    shut();
    if (trip) onTrip?.(trip);
    toast.success(`Email envoyé à ${name}.`);
  }

  async function answer(yes: boolean) {
    let w: Waiting | null = null;
    try {
      w = JSON.parse(recall(waitKey) ?? "null") as Waiting | null;
    } catch {}
    if (!yes || !w) {
      keep(waitKey, null);
      toast("Rien n'est noté. Votre texte reste en brouillon.");
      return;
    }
    setSaving(true);
    try {
      const r = await sendMessage(contactId, w.about, w.out);
      if (r.error) return void toast.error(r.error);
      keep(waitKey, null);
      keep(w.draft, null);
      if (r.trip) onTrip?.(r.trip);
      toast.success("Noté dans l'historique.");
    } catch (e) {
      unstable_rethrow(e);
      toast.error("Le CRM n'a pas répondu. Réessayez.");
    } finally {
      setSaving(false);
    }
  }

  const element = (
    <>
      <Dialog open={open !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent
          finalFocus={() => (back.current?.isConnected ? back.current : true)}
          className={cn(TOUCH, "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-y-auto p-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-0 max-sm:rounded-none sm:max-w-xl")}
        >
          {open && (
            <ComposeForm
              key={JSON.stringify(open)}
              name={name}
              contactId={contactId}
              about={open.about}
              template={open.template}
              busyRef={busy}
              onClose={close}
              onSent={sent}
              onWhatsapp={(w) => {
                shut();
                keep(waitKey, JSON.stringify(w));
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      {waiting && !open && (
        <div role="status" className="fixed inset-x-3 bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+5rem))] z-40 mx-auto flex max-w-xl flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-foreground px-4 py-3 text-sm text-background shadow-[var(--elevation-shadow-light-4)] lg:bottom-6">
          <span className="min-w-0 flex-1 basis-56">Message envoyé à {name} sur WhatsApp ?</span>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" className="border-transparent bg-background text-foreground hover:bg-background/85 hover:text-foreground max-lg:h-11" disabled={saving} onClick={() => answer(true)}>{saving ? "Un instant…" : "Oui, le noter"}</Button>
            <Button size="sm" variant="ghost" className="text-background hover:bg-white/10 hover:text-background max-lg:h-11" disabled={saving} onClick={() => answer(false)}>Non</Button>
          </span>
        </div>
      )}
    </>
  );
  return { api, element };
}

const Composer = createContext<ComposeApi | null>(null);

/** For a page rendered on the server: its buttons below reach the window through this. */
export function ComposeProvider({ children, ...props }: { contactId: number; name: string; enabled?: boolean; children: React.ReactNode }) {
  const { api, element } = useComposer(props);
  return <Composer value={api}>{children}{element}</Composer>;
}

export function useCompose(): ComposeApi {
  const api = useContext(Composer);
  if (!api) throw new Error("useCompose needs a ComposeProvider above it");
  return api;
}

export function WriteButton({ about, template, children = "Écrire", ...props }: { about?: About; template?: string } & React.ComponentProps<typeof Button>) {
  const { write } = useCompose();
  return <Button variant="outline" {...props} onClick={() => write(about, template)}><Mail aria-hidden />{children}</Button>;
}

export function DraftNote({ api, className }: { api: ComposeApi; className?: string }) {
  const { draft, write, dropDraft } = api;
  if (!draft) return null;
  const link = "cursor-pointer font-semibold text-foreground underline underline-offset-4 max-lg:min-h-11";
  return (
    <p className={cn("flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground", className)}>
      Un brouillon vous attend.
      <button type="button" className={link} onClick={() => write(draft)}>Le reprendre</button>
      <button type="button" className={link} onClick={dropDraft}>Le supprimer</button>
    </p>
  );
}

export function RecordDraftNote({ className }: { className?: string }) {
  return <DraftNote api={useCompose()} className={className} />;
}

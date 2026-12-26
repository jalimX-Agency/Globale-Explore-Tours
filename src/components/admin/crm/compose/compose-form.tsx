"use client";

import { useEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, MessageCircle, Send, X } from "lucide-react";
import { daysUntil, frDate, whatsappNumber, type Lang, type TripDetail } from "@/lib/crm-types";
import { fileHref, MAX_EMAIL_BYTES, sizeText } from "@/lib/documents";
import { sampleValues } from "@/lib/message-sample";
import { keep, recall } from "@/lib/session-store";
import { count } from "@/lib/trip";
import { download } from "@/lib/upload";
import { openCompose, sendMessage, type About, type Compose, type Outgoing } from "@/app/admin/(crm)/crm/messages-actions";
import { Segmented } from "@/components/admin/editor/list";
import { Button } from "@/components/admin/ui/button";
import { DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { Problem } from "../quote/quote-parts";

export const FREE = "libre";
export const LANGS: { value: Lang; label: string }[] = [
  { value: "fr", label: "Français" },
  { value: "en", label: "Anglais" },
  { value: "es", label: "Espagnol" },
];
const HELLO: Record<Lang, (name: string) => string> = {
  fr: (n) => `Bonjour ${n},\n\n`,
  en: (n) => `Hello ${n},\n\n`,
  es: (n) => `Hola ${n}:\n\n`,
};
const NO_ANSWER = "Le CRM n'a pas répondu. Réessayez : rien ne partira deux fois.";
const INFO = "text-[13px] text-muted-foreground";
const LINK = "cursor-pointer font-semibold text-foreground underline underline-offset-4 max-lg:min-h-11";
const NAMES = Object.keys(sampleValues("fr", null));

type Text = { template: string; language: Lang; subject: string; message: string };
export type Draft = Text & { uid: string; remind: string; /** The documents attached. */ docs?: number[]; touched: boolean; old: Text | null };

/** One draft per client and per quote or trip. */
export const draftPrefix = (contactId: number) => `message:${contactId}|`;
const draftKey = (c: Compose) => draftPrefix(c.contact.id) + (c.quote_id ? `q${c.quote_id}` : c.trip_file_id ? `t${c.trip_file_id}` : c.request_id ? `r${c.request_id}` : "");
export function aboutOf(key: string): About {
  const [kind, id] = [key.split("|")[1]?.[0], Number(key.split("|")[1]?.slice(1))];
  return kind === "q" ? { quote_id: id } : kind === "t" ? { trip_file_id: id } : kind === "r" ? { request_id: id } : {};
}

function readDraft(key: string): Draft | null {
  try {
    return JSON.parse(recall(key) ?? "null") as Draft | null;
  } catch {
    return null;
  }
}

/** What a template says to this client, or the start of a free message. */
function written(c: Compose, template: string, language: Lang): Text {
  const t = c.templates.find((x) => x.key === template);
  return t ? { template, language, ...t.texts[language] } : { template: FREE, language, subject: "", message: HELLO[language](c.contact.first_name) };
}

/** By default, the travel documents the client has not received; all of them when they have everything. */
function attached(c: Compose, template: string): number[] {
  if (template !== "documents") return [];
  const all = c.documents ?? [];
  const left = all.filter((d) => !d.sent_at);
  return (left.length ? left : all).map((d) => d.id);
}

/** Travel documents ask for no answer. */
const reminder = (c: Compose, template: string) => (template === "documents" && c.reminders.optional ? "" : c.reminders.default ?? "");

function start(c: Compose, wanted?: string, documents?: number[]): Draft {
  const draft = readDraft(draftKey(c));
  const remind = reminder(c, wanted ?? c.best ?? FREE);
  // A date chosen last week is no longer one of today's choices.
  if (draft && (!wanted || draft.template === wanted)) return { ...draft, docs: documents ?? (draft.docs ?? []).filter((id) => c.documents?.some((d) => d.id === id)), remind: draft.remind === "" || c.reminders.options.some((o) => o.value === draft.remind) ? draft.remind : remind };
  const { template, language, subject, message } = draft ?? {};
  return {
    uid: crypto.randomUUID(),
    ...written(c, wanted ?? c.best ?? FREE, c.contact.language),
    remind,
    docs: documents ?? attached(c, wanted ?? c.best ?? FREE),
    touched: false,
    old: draft ? ({ template, language, subject, message } as Text) : null,
  };
}

export type Waiting = { about: About; out: Outgoing; draft: string };

type Props = {
  contactId: number;
  about: About;
  template?: string;
  documents?: number[];
  onClose: () => void;
  onSent: (trip?: TripDetail) => void;
  onWhatsapp: (w: Waiting) => void;
  busyRef: React.RefObject<boolean>;
};

/** The window's content: asks the CRM what fits this client, then lets the person write. */
export function ComposeForm({ name, ...props }: Props & { name: string }) {
  const [loaded, setLoaded] = useState<{ compose?: Compose; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { contactId } = props;
  const { quote_id, trip_file_id, request_id } = props.about;

  useEffect(() => {
    let gone = false;
    openCompose(contactId, { quote_id, trip_file_id, request_id }).then(
      (r) => !gone && setLoaded(r),
      (e) => {
        unstable_rethrow(e);
        if (!gone) setLoaded({ error: "Le CRM ne répond pas. Réessayez dans un moment." });
      },
    );
    return () => { gone = true; };
  }, [contactId, quote_id, trip_file_id, request_id, attempt]);

  return (
    <>
      <DialogTitle className="p-5 pb-0 pr-14">Écrire à {name}</DialogTitle>
      {loaded?.compose ? <Writer {...props} c={loaded.compose} /> : loaded?.error ? (
        <div className="space-y-4 p-5">
          <Problem>{loaded.error}</Problem>
          <Button variant="outline" onClick={() => { setLoaded(null); setAttempt(attempt + 1); }}>Réessayer</Button>
        </div>
      ) : (
        <div role="status" className="space-y-4 p-5">
          <span className="sr-only">Préparation du message…</span>
          {["h-9", "h-9", "h-52"].map((h, i) => <div key={i} aria-hidden className={cn("animate-pulse rounded-md bg-sunken motion-reduce:animate-none", h)} />)}
        </div>
      )}
    </>
  );
}

function Writer({ c, contactId, about, template, documents, onClose, onSent, onWhatsapp, busyRef }: Props & { c: Compose }) {
  const [v, setV] = useState(() => start(c, template, documents));
  const [wrong, setWrong] = useState<{ subject?: string; message?: string; docs?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const { contact } = c;
  const key = draftKey(c);
  // The exact subject of this message, even when the CRM chose it.
  const subjectOf: About = c.quote_id ? { quote_id: c.quote_id } : c.trip_file_id ? { trip_file_id: c.trip_file_id } : about;
  const wa = whatsappNumber(contact.whatsapp) ?? whatsappNumber(contact.phone);
  const thanks = v.template === "merci";
  const sent = c.templates.find((t) => t.key === v.template)?.sent_at;
  const signature = c.signatures[v.language];
  const others = c.templates.filter((t) => t.key !== c.best);
  const files = c.documents ?? [];
  const joined = files.filter((d) => v.docs?.includes(d.id));
  const weight = joined.reduce((sum, d) => sum + d.size, 0);

  // On a computer the text is ready to edit; on a phone the keyboard would hide what is about to be sent.
  useEffect(() => {
    const el = area.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    el.focus({ preventScroll: true });
    const at = v.template === FREE ? el.value.length : 0;
    el.setSelectionRange(at, at);
    // Only when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function put(next: Draft) {
    setV(next);
    setError(null);
    keep(key, next.touched ? JSON.stringify(next) : null);
  }

  function edit(field: "subject" | "message", value: string) {
    put({ ...v, [field]: value, touched: true });
    if (wrong[field]) setWrong({ ...wrong, [field]: undefined });
  }

  function attach(list: typeof files) {
    put({ ...v, docs: list.map((d) => d.id), touched: true });
    if (wrong.docs) setWrong({ ...wrong, docs: undefined });
    document.getElementById("message-files")?.focus();
  }

  function swap(to: string, language: Lang) {
    const { template: from, language: was, subject, message } = v;
    setWrong({});
    put({ ...v, ...written(c, to, language), docs: to === from ? v.docs : attached(c, to), remind: to === from ? v.remind : reminder(c, to), touched: false, old: v.touched ? { template: from, language: was, subject, message } : v.old });
  }

  function check(email: boolean) {
    const text = v.message + (email ? v.subject : "");
    const hole = NAMES.find((n) => text.includes(`[${n}]`));
    const inSubject = hole && !v.message.includes(`[${hole}]`);
    const todo = hole === "compte bancaire" ? "Le compte bancaire n'est pas renseigné (Réglages). Remplacez [compte bancaire] avant d'envoyer, ou enlevez-le." : hole && `Remplacez [${hole}] avant d'envoyer, ou enlevez-le.`;
    const next = {
      subject: email && !v.subject.trim() ? "Écrivez un objet." : inSubject ? todo : undefined,
      docs: v.template === "documents" && !joined.length ? "Aucun document joint." : email && weight > MAX_EMAIL_BYTES ? `Trop lourd pour un email (${sizeText(weight)}). Retirez-en un, ou passez par WhatsApp.` : undefined,
      message: !v.message.trim() || v.message.trim() === HELLO[v.language](contact.first_name).trim() ? "Écrivez un message." : todo && !inSubject ? todo : undefined,
    };
    setWrong(next);
    if (next.docs && !next.subject && !next.message) {
      document.getElementById("message-files")?.focus();
      return null;
    }
    if (next.subject || next.message) {
      document.getElementById(next.subject ? "message-subject" : "message-text")?.focus();
      return null;
    }
    return { uid: v.uid, template: v.template, language: v.language, subject: v.subject, message: v.message, remind_on: thanks ? null : v.remind || null, document_ids: joined.map((d) => d.id) };
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !contact.email) return;
    const out = check(true);
    if (!out) return;
    setBusy(true);
    busyRef.current = true;
    setError(null);
    let failure: string | null = null;
    let trip: TripDetail | undefined;
    try {
      const r = await sendMessage(contactId, subjectOf, { ...out, channel: "email" });
      if (r.ok) trip = r.trip;
      else failure = r.error;
    } catch (err) {
      unstable_rethrow(err);
      failure = NO_ANSWER;
    }
    busyRef.current = false;
    setBusy(false);
    if (failure) return setError(failure);
    keep(key, null);
    onSent(trip);
  }

  function whatsapp() {
    const out = check(false);
    if (!out) return;
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(`${v.message.trim()}\n\n${signature}`)}`, "_blank", "noopener");
    if (joined.length) download(joined.map((d) => fileHref(c.trip_file_id!, d))).catch(() => toast.error("Un fichier n'a pas pu être téléchargé. Ouvrez-le depuis le dossier."));
    keep(key, JSON.stringify({ ...v, touched: true }));
    onWhatsapp({ about: subjectOf, out: { ...out, channel: "whatsapp" }, draft: key });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${v.message.trim()}\n\n${signature}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setError("La copie n'a pas marché. Sélectionnez le texte et copiez-le.");
    }
  }

  const invalid = (f: "subject" | "message") => ({ "aria-invalid": !!wrong[f], "aria-describedby": wrong[f] ? `message-${f}-error` : undefined, disabled: busy });
  const why = (f: "subject" | "message") => wrong[f] && <span id={`message-${f}-error`} role="alert" className="text-[13px] text-destructive">{wrong[f]}</span>;
  const select = cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base");

  return (
    <form noValidate onSubmit={send} aria-busy={busy} className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 p-5 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 break-words">
            {contact.email ?? <><b>Pas d&apos;adresse email.</b> <span className="text-muted-foreground">{wa ? `Envoyez par WhatsApp au ${contact.whatsapp ?? contact.phone}.` : "Copiez le message pour l'envoyer autrement."}</span></>}
          </p>
          <Segmented label="Langue du message" value={v.language} options={LANGS} onChange={(l) => l !== v.language && swap(v.template, l)} />
        </div>

        {c.templates.length > 0 && (
          <Label text="Modèle">
            <select value={v.template} disabled={busy} onChange={(e) => swap(e.target.value, v.language)} className={select}>
              {c.best && <optgroup label="Conseillé maintenant"><option value={c.best}>{c.templates.find((t) => t.key === c.best)?.name}</option></optgroup>}
              <optgroup label="Autres">
                {others.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
                <option value={FREE}>Message libre</option>
              </optgroup>
            </select>
          </Label>
        )}
        {v.old && <p role="status" className={INFO}>Votre texte a été remplacé. <button type="button" className={LINK} onClick={() => put({ ...v, ...v.old!, touched: true, old: null })}>Remettre mon texte</button></p>}
        {v.language !== "fr" && v.template !== FREE && <p className={INFO}>Le nom du voyage est écrit en français dans le CRM : relisez-le avant d&apos;envoyer.</p>}
        {sent && (
          <p className="rounded-lg bg-[var(--color-status-warning-soft)] px-3 py-2 text-[13px] text-[var(--color-status-warning-text)]">
            « {c.templates.find((t) => t.key === v.template)?.name} » a déjà été envoyé {daysUntil(sent) === 0 ? "aujourd'hui" : `le ${frDate(sent)}`}.
          </p>
        )}

        {files.length > 0 && (
          <div role="group" aria-labelledby="message-files" className="grid gap-1.5">
            <p id="message-files" tabIndex={-1} className="text-[13px] font-medium outline-none">{joined.length ? `${count(joined.length, "pièce")} jointe${joined.length > 1 ? "s" : ""} · ${sizeText(weight)}` : "Pièces jointes"}</p>
            {joined.length > 0 && (
              <ul className="divide-y divide-line rounded-md border border-line">
                {joined.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-1 pr-1 pl-3">
                    <span className="min-w-0 flex-1 truncate">{d.name}</span>
                    <span className="text-[13px] text-muted-foreground uppercase tabular-nums">{d.ext}</span>
                    <Button type="button" size="icon-sm" variant="ghost" className="max-lg:min-w-11" disabled={busy} aria-label={`Ne pas joindre ${d.name}`} onClick={() => attach(joined.filter((x) => x !== d))}><X aria-hidden /></Button>
                  </li>
                ))}
              </ul>
            )}
            {wrong.docs && <p role="alert" className="text-[13px] text-destructive">{wrong.docs}</p>}
            {joined.length < files.length && (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                {files.filter((d) => !joined.includes(d)).map((d) => <button key={d.id} type="button" disabled={busy} className={LINK} onClick={() => attach([...joined, d])}>Joindre {d.name}</button>)}
              </p>
            )}
            {joined.length > 0 && wa && <p className={INFO}>WhatsApp : les fichiers se téléchargent et la conversation s&apos;ouvre, vous les joignez vous-même.</p>}
          </div>
        )}
        {contact.email && (
          <Label text="Objet">
            <Input id="message-subject" value={v.subject} maxLength={200} onChange={(e) => edit("subject", e.target.value)} {...invalid("subject")} />
            {why("subject")}
          </Label>
        )}
        <Label text="Message">
          <Textarea id="message-text" ref={area} value={v.message} maxLength={5000} onChange={(e) => edit("message", e.target.value)} className="min-h-44 sm:max-h-80" {...invalid("message")} />
          {why("message")}
          <span className={INFO}>
            Votre signature est ajoutée à la fin : {signature.split("\n").slice(1).join(", ")}.{contact.email && <> La réponse arrivera dans la boîte <span className="inline-block max-w-full break-words">{c.mailbox}</span>.</>}
          </span>
        </Label>

        {!thanks && (
          <label className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-4">
            <span>Sans réponse, me le rappeler</span>
            <select value={v.remind} disabled={busy} onChange={(e) => (v.touched ? put({ ...v, remind: e.target.value }) : setV({ ...v, remind: e.target.value }))} className={cn(select, "w-auto max-sm:w-full")}>
              {c.reminders.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              {c.reminders.optional && <option value="">jamais</option>}
            </select>
          </label>
        )}
        <Problem>{error}</Problem>
      </div>
      <DialogFooter className="mx-0 mb-0 max-sm:rounded-none sticky bottom-0 bg-card max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex gap-2 max-sm:[&>*]:flex-1 sm:mr-auto">
          <Button type="button" variant="ghost" onClick={copy}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}<span aria-live="polite">{copied ? "Copié" : "Copier"}</span></Button>
          {contact.email && wa && <Button type="button" variant="outline" disabled={busy} onClick={whatsapp}><MessageCircle aria-hidden />WhatsApp</Button>}
        </div>
        {contact.email
          ? <Button type="submit" variant="accent" disabled={busy}><Send aria-hidden />{busy ? "Envoi…" : "Envoyer l'email"}</Button>
          : wa ? <Button type="button" variant="accent" onClick={whatsapp}><MessageCircle aria-hidden />Ouvrir WhatsApp</Button>
          : <Button type="button" variant="outline" onClick={onClose}>Fermer</Button>}
      </DialogFooter>
    </form>
  );
}

"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ContactDetail } from "@/lib/crm-types";
import { blockedBy, erasedReply, fullDay, type Situation } from "@/lib/personal-data";
import { forgetDrafts } from "@/lib/session-store";
import { today } from "@/lib/quote";
import { count, money } from "@/lib/trip";
import { erasePerson, eraseLater, loadSituation, refuseOffers } from "@/app/admin/(crm)/crm/personal-data-actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { Problem } from "../quote/quote-parts";
import type { DialogProps } from "./form-dialog";

export type PrivacyStep = "menu" | "copy" | "offers" | "erase";
type Step = PrivacyStep | "preparing" | "ready" | "told";

const FAILED = "Le CRM n'a pas répondu. Réessayez.";
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const slug = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";

function List({ title, items }: { title: string; items: (string | false)[] }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.filter(Boolean).map((i) => <li key={String(i)}>{i}</li>)}</ul>
    </div>
  );
}

/** Nobody gets, or loses, someone else's data. */
function Verified({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-strong px-3 py-2.5">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <span className="text-sm font-medium">
        La demande vient bien de cette personne
        <span className="block text-[13px] font-normal text-muted-foreground">Un message reçu de son adresse ou de son numéro suffit.</span>
      </span>
    </label>
  );
}

/** What a person can ask about their data: a copy, no more offers, or to be forgotten. */
export function PrivacyDialog({ open, onClose, finalFocus, c, start = "menu" }: DialogProps & { c: ContactDetail; start?: PrivacyStep }) {
  const router = useRouter();
  const [person] = useState(c); // erased while this window is open: it still says whom to answer
  const name = [person.first_name, person.last_name].filter(Boolean).join(" ");
  const [step, setStep] = useState<Step>(start);
  const [facts, setFacts] = useState<Situation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [verified, setVerified] = useState(false);
  const [refused, setRefused] = useState(!!c.opted_out);
  const [missing, setMissing] = useState<string[]>([]);
  const [erased, setErased] = useState<{ result: "erased" | "anonymized"; at: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, run] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const loading = useRef<AbortController | null>(null);

  useEffect(() => {
    let here = true;
    loadSituation(person.id).then((r) => here && (r.data ? setFacts(r.data) : setError(r.error)), () => here && setError(FAILED));
    return () => { here = false; };
  }, [person.id, attempt]);

  useEffect(() => () => loading.current?.abort(), []);

  function go(next: Step) {
    setStep(next);
    setError(null);
    setVerified(false);
    setCopied(false);
    requestAnimationFrame(() => title.current?.focus());
  }

  function close() {
    if (pending) return;
    loading.current?.abort();
    onClose();
    if (erased?.result === "erased") router.push("/admin/crm/prospects");
    if (erased) router.refresh();
  }

  const act = (work: () => Promise<string | void>) => run(async () => {
    setError(null);
    try {
      const problem = await work();
      if (problem) setError(problem);
    } catch (e) {
      unstable_rethrow(e);
      setError(FAILED);
    }
  });

  async function prepare() {
    go("preparing");
    const stop = (loading.current = new AbortController());
    try {
      const res = await fetch(`/admin/crm/prospects/${person.id}/donnees`, { method: "POST", signal: stop.signal, redirect: "manual" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? FAILED);
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement("a"), { href: url, download: `donnees-${slug(name)}.zip` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMissing(JSON.parse(decodeURIComponent(res.headers.get("x-missing") ?? "[]")));
      go("ready");
    } catch (e) {
      if (stop.signal.aborted) return;
      go("copy");
      setVerified(true); // already said: a retry does not ask again
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : FAILED);
    }
  }

  const saveOffers = () => act(async () => {
    if (refused !== !!person.opted_out) {
      const res = await refuseOffers(person.id, refused);
      if (res.error) return res.error;
      toast.success(refused ? "C'est noté : plus d'offres." : "Les offres sont de nouveau permises.");
    }
    onClose();
  });

  const later = () => act(async () => {
    const res = await eraseLater(person.id);
    if (!res.data) return res.error;
    toast.success(`Rappel noté pour le ${fullDay(res.data.remind_on)}.`);
    onClose();
  });

  const erase = () => act(async () => {
    const res = await erasePerson(person.id);
    if (!res.data) return res.error;
    forgetDrafts(person.id);
    setErased({ result: res.data.result, at: new Date().toISOString() });
    go("told");
  });

  const back = (
    <button type="button" disabled={pending} onClick={() => go("menu")} className="-mb-2 inline-flex cursor-pointer items-center gap-1 justify-self-start rounded-sm text-[13px] text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11">
      <ChevronLeft aria-hidden className="size-4" />Données personnelles
    </button>
  );
  const heading = (text: string) => <DialogTitle ref={title} tabIndex={-1} className="pr-10 outline-none">{text}</DialogTitle>;
  const shut = <Button type="button" variant="outline" disabled={pending} onClick={close}>Fermer</Button>;
  const wait = error
    ? <p role="alert" className="text-sm">{error} <Button variant="link" className="max-lg:h-11" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Réessayer</Button></p>
    : <p role="status" className="text-sm text-muted-foreground">Lecture de la fiche…</p>;
  const trips = (c.trip_files?.length ?? 0) > 0;
  const keeps = (facts?.kept_trips ?? 0) > 0;

  const screen = {
    menu: () => (
      <>
        {heading(`Que demande ${name} ?`)}
        <ul className="grid gap-2">
          {([
            ["copy", "Une copie de ses données", "Un dossier à lui envoyer : ce que le CRM sait de cette personne."],
            ["offers", "Ne plus recevoir d'offres", person.opted_out ? `Déjà noté${person.opted_out_at ? ` le ${fullDay(person.opted_out_at, "short")}` : ""}.` : "Newsletter et emails commerciaux. Ses voyages continuent."],
            ["erase", "L'effacement de ses données", "Ce qui peut partir, et ce que la loi oblige à garder."],
          ] as const).map(([to, label, detail]) => (
            <li key={to}>
              <button type="button" onClick={() => go(to)} className="flex min-h-15 w-full cursor-pointer items-center gap-3 rounded-lg border border-line-strong px-3.5 py-2.5 text-left outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2">
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{label}</span><span className="block text-[13px] text-muted-foreground">{detail}</span></span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-muted-foreground">Réponse à donner sous un mois. Pour corriger une erreur, modifiez les coordonnées.</p>
        <DialogFooter>{shut}</DialogFooter>
      </>
    ),

    copy: () => (
      <>
        {back}
        {heading("Copie des données")}
        <div className="grid gap-4 sm:grid-cols-2">
          <List title="Dans le dossier" items={["Coordonnées", trips ? "Demandes, devis et voyages" : "Demandes et devis", trips && "Paiements", "Emails et notes de l'équipe", !!facts?.documents && (facts.passport ? "Ses documents et son passeport" : "Ses documents")]} />
          {trips && <List title="Laissé de côté" items={["Passeports des autres voyageurs", "Commissions et factures des prestataires"]} />}
        </div>
        <p className="rounded-lg bg-sunken px-3 py-2 text-sm"><strong className="font-semibold">Relisez les notes avant l&apos;envoi.</strong> La personne a le droit de les lire.</p>
        <Verified checked={verified} onChange={setVerified} />
        <Problem>{error}</Problem>
        <DialogFooter>{shut}<Button type="button" disabled={!verified} onClick={prepare}>Télécharger</Button></DialogFooter>
      </>
    ),

    preparing: () => (
      <>
        {heading("Préparation du dossier")}
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full w-1/3 animate-pulse rounded-full bg-foreground motion-reduce:animate-none" /></div>
        <p role="status">Quelques secondes…</p>
        <DialogFooter><Button type="button" variant="outline" onClick={close}>Annuler</Button></DialogFooter>
      </>
    ),

    ready: () => (
      <>
        {heading("Dossier téléchargé")}
        <p><strong className="font-semibold break-all">donnees-{slug(name)}.zip</strong><span className="block text-[13px] text-muted-foreground">Un PDF à lire, un fichier Excel{facts?.documents ? " et ses documents" : ""}.</span></p>
        {missing.length > 0 && <p role="alert" className="rounded-lg bg-[var(--color-status-warning-soft)] px-3 py-2 text-[var(--color-status-warning-text)]">{count(missing.length, "document n'a", "documents n'ont")} pas pu être ajouté{missing.length > 1 ? "s" : ""} : {missing.join(", ")}. Téléchargez à nouveau, ou ajoutez-{missing.length > 1 ? "les" : "le"} depuis {c.trip_files?.length ? "son dossier de voyage ou " : ""}sa fiche.</p>}
        <p>Rien n&apos;a été envoyé. {person.email ? <>Joignez-le vous-même à un email pour <span className="break-all">{person.email}</span></> : "Remettez-le vous-même à la personne"}, puis supprimez-le de votre ordinateur.</p>
        <DialogFooter>{shut}</DialogFooter>
      </>
    ),

    offers: () => (
      <>
        {back}
        {heading("Offres et newsletter")}
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-strong px-3 py-2.5">
          <Checkbox checked={refused} onCheckedChange={(v) => setRefused(v === true)} className="mt-0.5" />
          <span className="text-sm font-medium">Ne plus envoyer d&apos;offres<span className="block text-[13px] font-normal text-muted-foreground">La désinscrit aussi de la newsletter.</span></span>
        </label>
        <p className="text-sm">Les emails de ses voyages (devis demandé, paiement, documents) partent toujours.</p>
        <Problem>{error}</Problem>
        <DialogFooter>{shut}<Button type="button" disabled={pending} onClick={saveOffers}>{pending ? "Enregistrement…" : "Enregistrer"}</Button></DialogFooter>
      </>
    ),

    erase: () => {
      if (!facts) return <>{back}{heading(`Effacer les données de ${name}`)}{wait}<DialogFooter>{shut}</DialogFooter></>;
      if (facts.blocking.length > 0) {
        const trip = facts.blocking.some((b) => b.code === "ahead" || b.code === "undated");
        return (
          <>
            {back}
            {heading("Pas encore possible")}
            <div className="space-y-1.5 rounded-lg bg-sunken px-3 py-2.5">
              {facts.blocking.map((b, i) => <p key={i}><strong className="font-semibold">{b.name}</strong>{blockedBy(b, today())}.</p>)}
              <p>{trip ? "Ces données servent au voyage : la loi permet de les garder jusque-là." : "Ces données servent à régler ce compte : la loi permet de les garder jusque-là."}</p>
            </div>
            <p>Répondez à {name}, puis effacez {trip ? "après le retour" : "une fois le compte réglé"}.{!person.opted_out && " En attendant, vous pouvez arrêter les offres."}</p>
            {trip && <p className="text-[13px] text-muted-foreground">Le voyage n&apos;aura pas lieu ? Annulez-le d&apos;abord dans son dossier.</p>}
            <Problem>{error}</Problem>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={close} className="sm:hidden">Fermer</Button>
              {!person.opted_out && <Button type="button" variant="outline" disabled={pending} onClick={() => { setRefused(true); go("offers"); }}>Arrêter les offres</Button>}
              <Button type="button" disabled={pending} onClick={later}>Me le rappeler le {shortDay(facts.remind_on!)}</Button>
            </DialogFooter>
          </>
        );
      }
      return (
        <>
          {back}
          {heading(`Effacer les données de ${name}`)}
          <div className="grid gap-4 sm:grid-cols-2">
            <List title="Effacé" items={["Nom, email, téléphone, adresse", keeps ? "Notes et emails" : "Demandes, devis, notes et emails", keeps && "Voyageurs et documents", keeps && "PDF des devis", "Inscription à la newsletter"]} />
            {keeps
              ? <List title="Gardé, sans son nom" items={[`${count(facts.kept_trips, "voyage")} : destination, dates, ${money(facts.kept_cents)}`, "Commissions"]} />
              : <List title="Gardé" items={["Rien : aucun paiement n'est enregistré"]} />}
          </div>
          {facts.papers > 0 && (
            <p className="rounded-lg bg-[var(--color-status-warning-soft)] px-3 py-2 text-[var(--color-status-warning-text)]">
              {count(facts.papers, "justificatif part", "justificatifs partent")} aussi (factures des prestataires, preuves de paiement). Votre comptabilité ne {facts.papers > 1 ? "les a" : "l'a"} pas ? Téléchargez-{facts.papers > 1 ? "les" : "le"} d&apos;abord{" "}
              {c.trip_files?.length === 1 ? <Link href={`/admin/crm/dossiers/${c.trip_files[0].id}`} className="font-medium underline underline-offset-4">dans le dossier de voyage</Link> : "dans ses dossiers de voyage"}.
            </p>
          )}
          {keeps && <p className="text-[13px] text-muted-foreground">Les factures gardent le nom 10 ans : elles sont dans votre comptabilité, pas dans le CRM.</p>}
          <Verified checked={verified} onChange={setVerified} />
          <p><strong className="font-semibold text-destructive">Impossible à annuler.</strong> Les copies de sauvegarde l&apos;oublient sous 30 jours.</p>
          <Problem>{error}</Problem>
          <DialogFooter>{shut}<Button type="button" variant="destructive" disabled={!verified || pending} onClick={erase}>{pending ? "Effacement…" : "Effacer ses données"}</Button></DialogFooter>
        </>
      );
    },

    told: () => {
      const reply = erasedReply(erased!.at, erased!.result === "anonymized");
      return (
        <>
          {heading("Données effacées")}
          <p>Dernière étape : prévenir la personne. {person.email ? "Son adresse" : "Son numéro"} ne s&apos;affichera plus après cette fenêtre.</p>
          <p className="font-semibold break-all select-all">{person.email ?? person.phone}</p>
          <p className="rounded-lg bg-sunken px-3 py-2.5 whitespace-pre-line select-all">{reply}</p>
          <DialogFooter>
            {shut}
            <Button type="button" onClick={() => navigator.clipboard.writeText(reply).then(() => setCopied(true), () => toast.error("Copie refusée par le navigateur : sélectionnez le texte."))}>
              <span aria-live="polite">{copied ? "Réponse copiée" : "Copier la réponse"}</span>
            </Button>
          </DialogFooter>
        </>
      );
    },
  }[step];

  return (
    // Once erased, only its own button closes the window: a click beside it would lose the address to answer.
    <Dialog open={open} onOpenChange={(o) => !o && close()} disablePointerDismissal={step === "told"}>
      <DialogContent finalFocus={finalFocus} initialFocus={title} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>{screen()}</DialogContent>
    </Dialog>
  );
}

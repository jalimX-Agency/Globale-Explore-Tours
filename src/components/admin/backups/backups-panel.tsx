"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { shortDay } from "@/lib/account";
import { contents, copyDay, copyName, fileSize, hour, lower, type Backups, type Copy } from "@/lib/backup";
import { DataTable } from "@/components/admin/data-table";
import { PageHeader } from "@/components/admin/page-header";
import { Chip } from "@/components/admin/ds/chip";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { CopyDialog, FindDialog, KeyDialog, NewKeyDialog, ReturnDialog, downloadHref } from "./backup-dialogs";
import { useJob } from "./use-job";

type Open = { what: "copy" | "back" | "undo"; c: Copy } | { what: "find"; c?: Copy } | { what: "key" | "new-key" };
type Row = Omit<Copy, "id"> & { id: string; key: number };

const CARD = "rounded-xl border border-line bg-card";
const LINK = "inline-flex cursor-pointer items-center text-left text-[13px] font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11";

function State({ c }: { c: Omit<Copy, "id"> }) {
  if (c.state === "en_cours") return <Chip tone="info">En cours</Chip>;
  if (c.state === "echouee") return <Chip tone="problem">Échouée</Chip>;
  if (c.trial === false) return <Chip tone="problem">Essai raté</Chip>;
  if (!c.openable) return <Chip tone="warn">Ancienne clé</Chip>;
  if (c.lost.length) return <Chip tone="warn">{c.lost.length > 1 ? `${c.lost.length} fichiers manquants` : "1 fichier manquant"}</Chip>;
  return c.trial ? <Chip tone="money">Essayée</Chip> : <Chip>{c.kind === "main" ? "À la main" : "Complète"}</Chip>;
}

export function BackupsPanel({ b }: { b: Backups }) {
  const [open, setOpen] = useState<Open | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const job = useJob(b.last_id !== null);

  const show = (next: Open) => {
    // From one window to the next, the way back stays the button of the page.
    if (!open) opener.current = document.activeElement as HTMLElement | null;
    setOpen(next);
  };
  const back = { onClose: () => setOpen(null), finalFocus: () => (opener.current?.isConnected ? opener.current : true) as HTMLElement | true };

  const last = b.copies.find((c) => c.id === b.last_id);
  const before = b.returned && b.copies.find((c) => c.id === b.returned!.before);
  const bad = b.health === "failed" || b.health === "late";
  const newest = b.copies.find((c) => c.state !== "en_cours");
  const checked = b.key_checked_at !== null;

  const save = () => { setOpen(null); void job.copy(() => toast.success("Copie faite et relue. Elle est complète.")); };
  const trial = (copies: Copy[], clear?: () => void) => {
    setOpen(null);
    void job.trial(copies.map((c) => ({ id: c.id, name: copyName(c) })), (failed) => {
      clear?.();
      if (failed.length) toast.error(`${failed.join(" ; ")} : l'essai a échoué. Ne comptez pas sur cette copie, et faites-en une nouvelle.`, { duration: 12_000 });
      else toast.success(copies.length > 1 ? `${copies.length} copies essayées : elles marchent.` : "Essai réussi : cette copie marche.");
    });
  };

  const windows = (
    <>
      {job.window}
      {open?.what === "copy" && <CopyDialog {...back} c={open.c} onRetry={save} go={(what) => (what === "trial" ? trial([open.c]) : show({ what, c: open.c }))} />}
      {open?.what === "find" && <FindDialog {...back} copy={open.c} />}
      {(open?.what === "back" || open?.what === "undo") && (
        <ReturnDialog
          {...back}
          c={open.c}
          undo={open.what === "undo"}
          onFind={() => show({ what: "find", c: open.c })}
          goBack={(password, without) => job.goBack(open.c.id, password, without, () => toast.success(open.what === "undo" ? "Le CRM est comme avant." : "Le CRM est revenu à cette date. L'équipe peut se reconnecter.", { duration: 8000 }))}
        />
      )}
      {open?.what === "key" && <KeyDialog {...back} />}
      {open?.what === "new-key" && <NewKeyDialog {...back} />}
    </>
  );

  if (!last || !b.storage || !b.key) {
    const steps = [
      {
        title: "L'espace de stockage", done: b.storage,
        text: b.storage ? "Relié. Il est séparé de l'hébergeur et des photos du site." : "Un espace privé chez Cloudflare R2, à part, dans l'Union européenne, avec un verrou de 30 jours. Mettez ses accès dans Railway : BACKUPS_BUCKET, BACKUPS_ENDPOINT, BACKUPS_KEY et BACKUPS_SECRET.",
      },
      {
        title: "La clé de secours", done: b.key && checked,
        text: b.key && checked ? "Vous en avez une copie en lieu sûr." : b.key ? "Collez la copie que vous avez gardée : on vérifie que c'est la bonne." : "Elle rend les copies illisibles pour tout le monde, sauf vous. Gardez-la hors de l'hébergeur.",
        action: b.key ? <Button size="sm" className="max-lg:h-11" onClick={() => show({ what: "key" })}>Vérifier ma copie</Button> : <Button size="sm" className="max-lg:h-11" onClick={() => show({ what: "new-key" })}>Créer une clé</Button>,
      },
      {
        title: "La première copie", done: false,
        text: b.storage && b.key && checked ? "Ensuite, le CRM en fait une chaque nuit, vers 3 h." : "Possible dès que les deux premières étapes sont faites.",
        action: b.storage && b.key && checked && <Button size="sm" variant="accent" className="max-lg:h-11" onClick={save}>Sauvegarder maintenant</Button>,
      },
    ];
    return (
      <div className="max-w-3xl space-y-5">
        <PageHeader title="Sauvegardes" description={last ? "Il manque un réglage : plus aucune copie ne se fait." : "Aucune copie pour l'instant. Trois étapes, une seule fois."} />
        <ol className={cn(CARD, "divide-y divide-line")}>
          {steps.map((s, i) => (
            <li key={s.title} className="flex items-center justify-between gap-5 px-5 py-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
              <span className="min-w-0"><span className="block font-semibold">{i + 1}. {s.title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{s.text}</span></span>
              {s.done ? <Chip tone="money" className="shrink-0 self-center max-sm:self-start">Fait</Chip> : s.action && <span className="shrink-0 max-sm:[&>button]:w-full">{s.action}</span>}
            </li>
          ))}
        </ol>
        {windows}
      </div>
    );
  }

  const copyOf = (r: Row): Copy => ({ ...r, id: r.key });
  const holds = (r: Row) => (r.state === "complete" ? contents(r.counts!) : r.state === "en_cours" ? "Copie en cours" : "Rien n'a été copié");
  const facts = [
    { label: "Dernière copie complète", value: copyName(last), note: contents(last.counts!) },
    { label: "Dernier essai de retour", value: b.trial ? `${shortDay(b.trial.at)}, ${b.trial.ok ? "réussi" : "raté"}` : "Pas encore fait", note: "Refait seul chaque mois" },
    { label: "Clé de secours", value: checked ? `Vérifiée le ${shortDay(b.key_checked_at!)}` : "À vérifier", note: <button type="button" className={LINK} onClick={() => show({ what: "key" })}>Vérifier ma copie de la clé</button> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sauvegardes"
        description={`Chaque nuit, vers 3 h, une copie complète du CRM part dans un espace chiffré, hors de l'hébergeur. Elle est gardée ${b.keep_days} jours.`}
        action={!bad && <Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={checked ? save : () => show({ what: "key" })}>Sauvegarder maintenant</Button>}
      />

      {before && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--color-status-warning-soft)] px-4 py-3 text-sm text-[var(--color-status-warning-text)]">
          <p>Le CRM est revenu à la copie : <strong className="font-semibold">{lower(copyDay(b.returned!.to))}, {hour(b.returned!.to)}</strong>. Quelque chose ne va pas ?</p>
          <Button size="sm" variant="outline" className="text-foreground max-lg:h-11 max-sm:w-full" onClick={() => show({ what: "undo", c: before })}>Revenir à avant</Button>
        </div>
      )}

      <section className={cn(CARD, "overflow-clip")}>
        <div className={cn("flex flex-wrap items-center justify-between gap-4 px-5 py-4", bad && "bg-[var(--color-status-danger-soft)] text-[var(--color-status-danger-text)]")}>
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-lg font-semibold">{b.health === "failed" ? "La dernière copie a échoué" : b.health === "late" ? "Aucune copie cette nuit" : last.lost.length ? "Sauvegardé, sauf des fichiers perdus" : "Tout est sauvegardé"}</h2>
            <p className={cn("mt-0.5 text-sm", !bad && "text-muted-foreground")}>
              {bad
                ? `${b.health === "failed" ? newest?.error ?? "" : "Le site n'a pas lancé la copie de la nuit."} La dernière copie complète : ${lower(copyName(last))}. Le travail fait depuis n'est pas protégé.${newest?.kind === "nuit" && b.health === "failed" ? ` Un email est parti à ${b.warned.join(", ")}.` : ""}`
                : `${last.lost.length ? `${last.lost.length > 1 ? `${last.lost.length} documents n'ont` : "1 document n'a"} plus de fichier dans le CRM. Ouvrez la dernière copie pour voir ${last.lost.length > 1 ? "lesquels" : "lequel"}.` : "La dernière copie est complète."} La prochaine part cette nuit, vers 3 h.`}
            </p>
          </div>
          {bad && <Button variant="accent" className="max-lg:h-11 max-sm:w-full" onClick={checked ? save : () => show({ what: "key" })}>Réessayer</Button>}
        </div>
        <dl className="grid border-t border-line max-sm:divide-y max-sm:divide-line sm:grid-cols-3 sm:divide-x sm:divide-line">
          {facts.map((f) => (
            <div key={f.label} className="px-5 py-3.5">
              <dt className="text-[13px] text-muted-foreground">{f.label}</dt>
              <dd className="font-semibold">{f.value}</dd>
              <dd className="text-[13px] text-muted-foreground [&_button]:text-foreground">{f.note}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="copies" className="min-w-0 space-y-3 max-xl:order-last">
          <div>
            <h2 id="copies" className="font-display text-lg font-medium">Les copies</h2>
            <p className="text-[13px] text-muted-foreground">Elles s&apos;effacent seules après {b.keep_days} jours. Personne ne peut les supprimer avant.</p>
          </div>
          <DataTable<Row>
            data={b.copies.map((c) => ({ ...c, id: String(c.id), key: c.id }))}
            columns={[
              { header: "Date", cell: (r) => <><span className="block font-medium">{copyDay(r.at, r.kind)}</span><span className="block text-[13px] text-muted-foreground">{hour(r.at)}{r.kind === "avant" && ", avant un retour"}</span></> },
              { header: "Contenu", cell: holds, className: "whitespace-normal" },
              { header: "Taille", cell: (r) => (r.state === "complete" ? <span className="tabular-nums">{fileSize(r.size)}</span> : ""), className: "whitespace-nowrap" },
              { header: "État", cell: (r) => <State c={r} /> },
            ]}
            card={(r) => ({ title: `${copyName(r)}${r.kind === "avant" ? ", avant un retour" : ""}`, meta: <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">{holds(r)}<State c={r} /></span> })}
            noun={["copie", "copies"]}
            feminine
            noSearch
            getSearchText={(r) => r.at}
            onRowClick={(r) => show({ what: "copy", c: copyOf(r) })}
            selectable={(r) => r.openable}
            bulk={(chosen, clear) => (
              <>
                <Button size="sm" variant="outline" onClick={() => trial(chosen.map(copyOf), clear)}>Essayer</Button>
                {chosen.length === 1 && <a href={downloadHref(chosen[0].key)} download onClick={clear} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "max-lg:min-h-11")}>Télécharger</a>}
              </>
            )}
          />
        </section>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
          <Aside title="Un client effacé par erreur ?" text="Retrouvez-le avec ses devis et ses documents, sans toucher au reste du CRM.">
            <Button variant="outline" className="max-lg:h-11" onClick={() => show({ what: "find" })}>Retrouver un client</Button>
          </Aside>
          <Aside title="Si le CRM ne s'ouvre plus" text="Cette page non plus. Gardez la fiche de secours sur votre ordinateur : elle explique comment tout remettre en route, étape par étape.">
            <a href="/admin/reglages/sauvegardes/fiche" download className={cn(buttonVariants({ variant: "outline" }), "max-lg:min-h-11")}>Télécharger la fiche</a>
          </Aside>
        </div>
      </div>
      {windows}
    </div>
  );
}

function Aside({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className={cn(CARD, "px-5 py-4")}>
      <h2 className="font-display text-lg font-medium">{title}</h2>
      <p className="mt-1.5 mb-3.5 text-sm text-muted-foreground">{text}</p>
      {children}
    </section>
  );
}

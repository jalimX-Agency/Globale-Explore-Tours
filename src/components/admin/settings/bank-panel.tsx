"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { Mail, Pencil } from "lucide-react";
import { euros, frDate, type BankAccount, type BankSettings, type OldAccountHolder } from "@/lib/crm-types";
import { bicProblem, cleanIban, ibanProblem, spacedIban } from "@/lib/iban";
import { markTold, saveBankAccount, type BankForm } from "@/app/admin/(dashboard)/reglages/actions";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { useComposer } from "../crm/compose/compose";
import { Label } from "../crm/inline-editor";
import { FormDialog } from "../crm/record/form-dialog";

const CARD = "overflow-clip rounded-xl border border-line bg-card";
const LINK = "cursor-pointer font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11";
const PHONE = "max-lg:h-11 max-sm:w-full";

const WHY: Record<OldAccountHolder["kind"], (h: OldAccountHolder) => string> = {
  quote: (h) => `Devis envoyé le ${frDate(h.date)}, sans réponse`,
  deposit: (h) => `Acompte de ${euros(h.amount_cents)} attendu`,
  balance: (h) => `Solde de ${euros(h.amount_cents)} attendu`,
};

export function BankPanel({ account, default_holder, holders_of_old, templates_without }: BankSettings) {
  const [editing, setEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const warning = useRef<HTMLHeadingElement>(null);
  const left = holders_of_old.filter((h) => !h.told_at).length;

  // What was clicked is gone once the page is up to date: go on from what changed.
  const shown = useRef({ left, at: account?.updated_at });
  useEffect(() => {
    const before = shown.current;
    shown.current = { left, at: account?.updated_at };
    const changed = before.at !== account?.updated_at;
    if (!changed && before.left === left) return;
    const wait = setTimeout(() => {
      if (changed || document.activeElement === document.body) (warning.current ?? button.current)?.focus();
    }, 150);
    return () => clearTimeout(wait);
  }, [left, account?.updated_at]);

  async function copy(a: BankAccount) {
    const text = [`Titulaire : ${a.holder}`, `IBAN : ${spacedIban(a.iban)}`, a.bic && `BIC : ${a.bic}`, a.bank && `Banque : ${a.bank}`].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Coordonnées copiées.");
    } catch {
      toast.error("La copie n'a pas marché. Sélectionnez l'IBAN et copiez-le.");
    }
  }

  return (
    <div className="space-y-6">
      {holders_of_old.length > 0 && (
        <section aria-labelledby="old-account" className={cn(CARD, "border-line-strong")}>
          <div className="px-4 py-4 sm:px-5">
            <h2 ref={warning} id="old-account" tabIndex={-1} className="text-base font-semibold outline-none">
              {left === 0 ? "Tous vos clients sont prévenus" : `${left} client${left > 1 ? "s ont" : " a"} encore l'ancien compte`}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {left === 0 ? "Plus personne ne doit payer sur l'ancien compte." : "Un ancien IBAN leur a été envoyé et ils doivent encore payer."}
            </p>
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {holders_of_old.map((h) => <Holder key={h.contact_id} h={h} />)}
          </ul>
        </section>
      )}

      {account ? (
        <section aria-label="Compte actuel" className={cn(CARD, "px-4 pt-5 sm:px-5")}>
          <div className="flex items-start justify-between gap-4 max-sm:flex-col">
            <div className="min-w-0">
              <p className="eyebrow">IBAN</p>
              <p className="mt-1 text-lg font-semibold break-words tabular-nums sm:text-xl">{spacedIban(account.iban)}</p>
            </div>
            <Button ref={button} variant="outline" className={PHONE} onClick={() => setEditing(true)}><Pencil aria-hidden />Modifier</Button>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {[["BIC", account.bic ?? "Non renseigné"], ["Titulaire", account.holder], ["Banque", account.bank ?? "Non renseignée"]].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[13px] text-muted-foreground">{k}</dt>
                <dd className="font-medium break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="-mx-4 mt-5 flex flex-wrap items-center justify-between gap-x-4 border-t border-line px-4 py-3 text-sm sm:-mx-5 sm:px-5">
            <span className="text-muted-foreground">{account.updated_at ? `Modifié le ${frDate(account.updated_at)}${account.updated_by ? ` par ${account.updated_by}` : ""}` : "Repris de l'ancienne configuration"}</span>
            <button type="button" className={LINK} onClick={() => copy(account)}>Tout copier pour un client</button>
          </div>
        </section>
      ) : (
        <section className={cn(CARD, "flex flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-5")}>
          <div>
            <h2 className="text-base font-semibold">Aucun compte renseigné</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Vos devis partent sans IBAN. Gardez votre RIB sous la main.</p>
          </div>
          <Button ref={button} variant="accent" className={PHONE} onClick={() => setEditing(true)}>Ajouter le compte</Button>
        </section>
      )}

      <section aria-labelledby="where">
        <h2 id="where" className="eyebrow mb-2">Où il apparaît</h2>
        <ul className={cn(CARD, "divide-y divide-line text-sm")}>
          <Where title="Devis en PDF">En bas de page, à côté de la signature.</Where>
          <Where title="Emails de paiement">
            Avec le montant et la référence à indiquer.
            {templates_without.map((t) => (
              <span key={t.key} className="mt-1 block text-[var(--color-status-warning-text)]">
                Votre modèle « {t.name} » ne l&apos;affiche pas. <Link href={`/admin/crm/modeles/${t.key}`} className={cn(LINK, "inline-flex items-center")}>L&apos;ajouter</Link>
              </span>
            ))}
          </Where>
        </ul>
        <p className="mt-2 text-[13px] text-muted-foreground">Il n&apos;est jamais affiché sur le site public.</p>
      </section>

      {editing && (
        <BankDialog
          account={account}
          holder={default_holder}
          onClose={() => setEditing(false)}
          finalFocus={() => button.current ?? true}
        />
      )}
    </div>
  );
}

function Where({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="gap-4 px-4 py-3 sm:flex sm:px-5">
      <b className="block shrink-0 font-semibold sm:w-44">{title}</b>
      <div className="text-muted-foreground">{children}</div>
    </li>
  );
}

function Holder({ h }: { h: OldAccountHolder }) {
  const [saving, start] = useTransition();
  const about = h.trip_file_id ? { trip_file_id: h.trip_file_id } : { quote_id: h.quote_id ?? undefined };
  const { api, element } = useComposer({ contactId: h.contact_id, name: h.name, about });

  function told() {
    start(async () => {
      try {
        const { error } = await markTold(h.contact_id);
        if (error) toast.error(error);
        else toast.success(`Noté sur la fiche de ${h.name}.`);
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Le CRM n'a pas répondu. Réessayez.");
      }
    });
  }

  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-5">
      <div className="min-w-0">
        <Link href={`/admin/crm/prospects/${h.contact_id}`} className="font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent">{h.name}</Link>
        <p className="text-[13px] text-muted-foreground">{WHY[h.kind](h)}</p>
      </div>
      {h.told_at ? (
        <p className="text-sm font-semibold text-[var(--color-status-success-text)]">Prévenu le {frDate(h.told_at)}</p>
      ) : (
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          <Button variant="ghost" className="max-lg:h-11 max-sm:flex-1" disabled={saving} title="Au téléphone ou autrement" onClick={told}>{saving ? "Un instant…" : "Déjà prévenu"}</Button>
          <Button variant="outline" className="max-lg:h-11 max-sm:flex-1" disabled={saving} onClick={() => api.write(about, "compte")}><Mail aria-hidden />Prévenir</Button>
        </div>
      )}
      {element}
    </li>
  );
}

type Wrong = Partial<Record<keyof BankForm, string>>;

function BankDialog({ account, holder, onClose, finalFocus }: { account: BankAccount | null; holder: string; onClose: () => void; finalFocus: () => HTMLElement | true }) {
  const [first] = useState<BankForm>(() => ({ iban: account ? spacedIban(account.iban) : "", bic: account?.bic ?? "", holder: account?.holder ?? holder, bank: account?.bank ?? "", password: "" }));
  const [v, setV] = useState(first);
  const [wrong, setWrong] = useState<Wrong>({});
  const right = !ibanProblem(v.iban);
  const moved = cleanIban(v.iban) !== cleanIban(first.iban);
  const alerted = useRef<boolean | null>(null);

  const field = (name: keyof BankForm, label: string, more: React.ComponentProps<typeof Input>, hint?: React.ReactNode) => (
    <Label text={label}>
      <Input
        name={name}
        value={v[name]}
        autoComplete="off"
        maxLength={name === "iban" ? 60 : 100}
        aria-invalid={!!wrong[name]}
        aria-describedby={`bank-${name}`}
        onChange={(e) => {
          setV({ ...v, [name]: e.target.value });
          setWrong({ ...wrong, [name]: undefined });
        }}
        {...more}
      />
      <span id={`bank-${name}`} className="text-[13px] text-muted-foreground empty:hidden">
        {wrong[name] ? <span role="alert" className="text-destructive">{wrong[name]}</span> : hint}
      </span>
    </Label>
  );

  return (
    <FormDialog
      open
      onClose={onClose}
      finalFocus={finalFocus}
      title={account ? "Modifier le compte" : "Ajouter le compte"}
      submit="Enregistrer"
      dirty={(Object.keys(first) as (keyof BankForm)[]).some((k) => v[k] !== first[k])}
      check={() => {
        const next: Wrong = {
          iban: ibanProblem(v.iban) ?? undefined,
          bic: bicProblem(v.bic) ?? undefined,
          holder: v.holder.trim() ? undefined : "Indiquez le nom écrit sur le RIB.",
          password: v.password ? undefined : "Tapez votre mot de passe pour confirmer.",
        };
        setWrong(next);
        return !Object.values(next).some(Boolean);
      }}
      save={async () => {
        const r = await saveBankAccount(v);
        if (r.ok) {
          alerted.current = r.alerted;
          return { ok: true };
        }
        if (!r.field) return { error: r.error };
        setWrong({ [r.field]: r.error });
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[role=dialog] [name=${r.field}]`)?.focus());
        return { error: "" }; // said under the field
      }}
      onSaved={() => {
        if (alerted.current === false) toast.warning("Compte enregistré, mais l'email d'alerte à la direction n'est pas parti. Prévenez-la vous-même.", { duration: 8000 });
        else toast.success(alerted.current === null ? "Rien n'a changé." : "Compte enregistré.");
        onClose();
      }}
    >
      {field("iban", "IBAN", {
        placeholder: "FR76 …", spellCheck: false, autoCapitalize: "characters", className: "tabular-nums",
        onBlur: () => {
          // The BIC and the bank belong to an account: a new IBAN never keeps the old ones.
          const follow = (k: "bic" | "bank", now: string) => (moved ? (now === first[k] ? "" : now) : now || first[k]);
          setV((p) => ({ ...p, iban: spacedIban(p.iban), bic: follow("bic", p.bic), bank: follow("bank", p.bank) }));
          if (cleanIban(v.iban)) setWrong((w) => ({ ...w, iban: ibanProblem(v.iban) ?? undefined }));
        },
      }, right ? <span className="font-medium text-[var(--color-status-success-text)]">IBAN valide</span> : "Copiez-le depuis votre RIB, avec ou sans espaces.")}
      {account && moved && right && (
        <p role="status" className="rounded-lg bg-[var(--color-status-warning-soft)] px-3 py-2 text-[13px] text-[var(--color-status-warning-text)]">
          Vos clients ne paieront plus sur le compte qui se termine par {account.iban.slice(-4)}, mais sur celui qui se termine par {cleanIban(v.iban).slice(-4)}.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("bic", "BIC (facultatif)", { spellCheck: false, autoCapitalize: "characters", onBlur: () => setWrong((w) => ({ ...w, bic: bicProblem(v.bic) ?? undefined })) }, moved && first.bic && !v.bic && "Celui de l'ancien compte est retiré.")}
        {field("bank", "Banque (facultatif)", {})}
      </div>
      {field("holder", "Titulaire du compte", {})}
      <div className="border-t border-line pt-4">
        {field("password", "Votre mot de passe", { type: "password", autoComplete: "current-password" }, "Demandé à chaque changement de compte. La direction reçoit un email.")}
      </div>
    </FormDialog>
  );
}

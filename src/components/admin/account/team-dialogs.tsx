"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { EMAIL, ROLES, isAdminRole, when, type CrmRole, type Person } from "@/lib/account";
import { count } from "@/lib/trip";
import { addPerson, editPerson, resetTwoFactor, restartTours, sendLink, setAccess, signOutPeople, type TeamResult } from "@/app/admin/(dashboard)/reglages/equipe/actions";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { points } from "../crm/apporteur/apporteur-dialog";
import { FormDialog } from "../crm/record/form-dialog";
import { ConfirmDelete, listNames } from "../crm/selection";
import { Row } from "../crm/trip/dialogs";
import { PasswordInput } from "./password-input";

type Props = { onClose: () => void; finalFocus: () => HTMLElement | true };
const NOT_SENT = "mais l'email n'est pas parti. Vérifiez l'adresse, puis renvoyez-le depuis son nom.";

/** What is done at once, with a word about it and, where possible, its undo. */
export function useTeam() {
  const [pending, start] = useTransition();
  const run = <R extends TeamResult>(work: () => Promise<R>, then: (res: R) => void) => start(async () => {
    try {
      const res = await work();
      if (res.ok) then(res);
      else toast.error(res.error);
    } catch {
      toast.error("Le CRM n'a pas répondu. Rien n'a été confirmé : réessayez.");
    }
  });
  const who = (people: Person[]) => (people.length > 1 ? `${people.length} personnes` : people[0].name);

  return {
    pending,
    signOut: (people: Person[], done?: () => void) => run(() => signOutPeople(people.map((p) => p.id)), () => { toast.success(`${who(people)} : déconnexion faite partout.`); done?.(); }),
    link: (p: Person, done?: () => void) => run(() => sendLink(p.id), (res) => {
      if (res.mailed) toast.success(p.access === "used" ? `Lien envoyé à ${p.email}.` : `Invitation envoyée à ${p.email}, valable 7 jours.`);
      else toast.error(`Le lien est prêt, ${NOT_SENT}`);
      done?.();
    }),
    tours: (p: Person, done?: () => void) => run(() => restartTours(p.id), () => { toast.success(`${p.name} : les visites s'ouvriront de nouveau, comme au premier jour.`); done?.(); }),
    cut: (people: Person[], to: number | null, done?: () => void) => run(() => setAccess(people.map((p) => p.id), false, to), (res) => {
      const undo = () => run(() => setAccess(people.map((p) => p.id), true, to, res.moved), () => toast.success(`${who(people)} : accès rétabli.`));
      toast.success(`${who(people)} : accès coupé.`, { action: { label: "Défaire", onClick: undo }, duration: 10_000 });
      done?.();
    }),
    restore: (p: Person) => run(() => setAccess([p.id], true, null), () => toast.success(p.last_login_at ? `${p.name} peut de nouveau entrer, avec son ancien mot de passe.` : `${p.name} : accès rétabli. Renvoyez son invitation.`)),
  };
}

function Roles({ value, options, onChange }: { value: CrmRole; options: CrmRole[]; onChange: (role: CrmRole) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">Rôle</legend>
      <div className="space-y-2">
        {options.map((r) => (
          <label key={r} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-checked:border-foreground has-checked:bg-sunken has-focus-visible:ring-2 has-focus-visible:ring-brand-accent">
            <input type="radio" name={name} checked={value === r} onChange={() => onChange(r)} className="mt-0.5 size-4 shrink-0 accent-foreground outline-none" />
            <span className="text-sm font-medium">{ROLES[r].label}<span className="block text-[13px] font-normal text-muted-foreground">{ROLES[r].hint}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function MyPassword({ value, onChange, error, why }: { value: string; onChange: (v: string) => void; error?: string; why: string }) {
  return (
    <div>
      <Row label="Votre mot de passe" error={error}>
        {(p) => <PasswordInput {...p} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="current-password" />}
      </Row>
      <p className="mt-1 text-[13px] text-muted-foreground">{why}</p>
    </div>
  );
}

const emailError = (email: string) => (!email ? "Écrivez son email." : EMAIL.test(email) ? undefined : "Cette adresse semble incomplète.");

export function AddDialog(props: Props) {
  const [v, setV] = useState({ name: "", email: "", rate: "10", password: "" });
  const [role, setRole] = useState<CrmRole>("direction");
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<TeamResult | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => { setV((x) => ({ ...x, [k]: e.target.value })); setRefused(null); };
  const email = v.email.trim();
  const bp = points(v.rate);
  const admin = isAdminRole(role);
  const wrong = {
    name: v.name.trim() ? undefined : "Écrivez son nom.",
    email: emailError(email),
    rate: !admin && bp === null ? "Le taux va de 0 à 50 %." : undefined,
    password: admin && !v.password ? "Écrivez votre mot de passe pour confirmer." : undefined,
  };
  const shown = (k: keyof typeof wrong) => (checked && wrong[k]) || (refused?.field === k ? refused.error : undefined);
  return (
    <FormDialog<TeamResult>
      {...props}
      open
      title="Ajouter une personne"
      submit="Envoyer l'invitation"
      dirty={!!(v.name || v.email || v.password)}
      check={() => { setChecked(true); return !Object.values(wrong).some(Boolean); }}
      save={async () => {
        const res = await addPerson({ name: v.name.trim(), email, role, ...(admin ? { password: v.password } : { commission_rate_bp: bp! }) });
        setRefused(res.ok ? null : res);
        return res;
      }}
      onSaved={(res) => {
        if (res.mailed) toast.success(`Invitation envoyée à ${email}, valable 7 jours.`);
        else toast.error(`${v.name.trim()} est dans la liste, ${NOT_SENT}`);
        props.onClose();
      }}
    >
      <p className="-mt-2 text-muted-foreground">Cette personne reçoit un lien pour choisir son mot de passe.</p>
      <Row label="Nom" error={shown("name")}>{(p) => <Input {...p} value={v.name} onChange={set("name")} maxLength={255} autoComplete="off" autoFocus required />}</Row>
      <Row label="Email" error={checked ? wrong.email : undefined}>{(p) => <Input {...p} aria-invalid={p["aria-invalid"] || refused?.field === "email"} type="email" value={v.email} onChange={set("email")} maxLength={254} autoComplete="off" required />}</Row>
      <Roles value={role} options={["direction", "tech_admin", "apporteur"]} onChange={(r) => { setRole(r); setRefused(null); }} />
      {admin
        ? <MyPassword value={v.password} onChange={(password) => { setV((x) => ({ ...x, password })); setRefused(null); }} error={checked ? wrong.password : undefined} why="Demandé car cette personne verra tout le CRM." />
        : (
          <Row label="Commission, en % du prix de vente" error={shown("rate")}>
            {(p) => (
              <span className="relative w-32">
                <Input {...p} inputMode="decimal" value={v.rate} onChange={set("rate")} maxLength={5} autoComplete="off" className="pr-8 tabular-nums" />
                <span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </span>
            )}
          </Row>
        )}
    </FormDialog>
  );
}

export function EditDialog({ p, ...props }: Props & { p: Person }) {
  const [v, setV] = useState({ name: p.name, email: p.email, password: "" });
  const [role, setRole] = useState(p.role);
  const [checked, setChecked] = useState(false);
  const email = v.email.trim().toLowerCase();
  const sensitive = email !== p.email || role !== p.role;
  const invited = p.access !== "used";
  const moved = invited && email !== p.email;
  const wrong = { name: v.name.trim() ? undefined : "Écrivez son nom.", email: emailError(email), password: sensitive && !v.password ? "Écrivez votre mot de passe pour confirmer." : undefined };
  return (
    <FormDialog<TeamResult>
      {...props}
      open
      title={`Modifier ${p.name}`}
      submit="Enregistrer"
      dirty={v.name.trim() !== p.name || sensitive}
      check={() => { setChecked(true); return !Object.values(wrong).some(Boolean); }}
      save={() => editPerson(p.id, { name: v.name.trim(), email, role, ...(sensitive ? { password: v.password } : {}) })}
      onSaved={(res) => {
        if (moved && res.mailed) toast.success(`Enregistré. Une nouvelle invitation est partie à ${email}.`);
        else if (moved) toast.error(`Enregistré, ${NOT_SENT}`);
        else if (res.mailed === false) toast.warning("Enregistré, mais l'email qui prévient cette personne n'est pas parti. Prévenez-la vous-même.");
        else toast.success(res.mailed ? "Enregistré. Cette personne en est prévenue par email." : "Enregistré.");
        props.onClose();
      }}
    >
      <Row label="Nom" error={checked ? wrong.name : undefined}>{(a) => <Input {...a} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={255} autoComplete="off" autoFocus required />}</Row>
      <div>
        <Row label="Email" error={checked ? wrong.email : undefined}>{(a) => <Input {...a} type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} maxLength={254} autoComplete="off" required />}</Row>
        <p className="mt-1 text-[13px] text-muted-foreground">C&apos;est aussi son identifiant de connexion.</p>
      </div>
      <Roles value={role} options={["direction", "tech_admin"]} onChange={setRole} />
      {sensitive && <MyPassword value={v.password} onChange={(password) => setV({ ...v, password })} error={checked ? wrong.password : undefined} why={`Demandé pour changer l'email ou le rôle.${moved ? " Une nouvelle invitation partira à cette adresse." : invited ? "" : " Cette personne devra se reconnecter."}`} />}
    </FormDialog>
  );
}

export function ResetDialog({ p, ...props }: Props & { p: Person }) {
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  return (
    <FormDialog<TeamResult>
      {...props}
      open
      title="Réinitialiser la double vérification ?"
      submit="Réinitialiser"
      dirty={false}
      check={() => { setChecked(true); return !!password; }}
      save={() => resetTwoFactor(p.id, password)}
      onSaved={(res) => {
        toast.success(`${p.name} fera de nouveau la double vérification à la prochaine connexion.${res.mailed ? "" : " L'email qui l'annonce n'est pas parti."}`);
        props.onClose();
      }}
    >
      <p>Assurez-vous d&apos;abord que la demande vient bien de <strong>{p.name}</strong>, de vive voix ou par téléphone. Un email peut être un piège.</p>
      <p className="text-muted-foreground">Son mot de passe ne change pas. Ses appareils sont déconnectés, et un email lui annonce ce changement.</p>
      <Row label="Votre mot de passe" error={checked && !password ? "Écrivez votre mot de passe pour confirmer." : undefined}>
        {(a) => <PasswordInput {...a} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />}
      </Row>
    </FormDialog>
  );
}

const work = (p: Person) => (p.work ? [p.work.trips && count(p.work.trips, "dossier"), p.work.requests && count(p.work.requests, "demande"), p.work.tasks && count(p.work.tasks, "tâche")].filter(Boolean).join(", ") : "");

export function CutDialog({ people, heirs, onClose, onConfirm }: { people: Person[]; heirs: Person[]; onClose: () => void; onConfirm: (to: number | null) => void }) {
  const id = useId();
  const [to, setTo] = useState(String(heirs.find((h) => h.me)?.id ?? heirs[0]?.id ?? ""));
  const many = people.length > 1;
  const busy = people.filter((p) => work(p));
  return (
    <ConfirmDelete title={many ? `Couper l'accès de ${people.length} personnes ?` : `Couper l'accès de ${people[0].name} ?`} action="Couper l'accès" onClose={onClose} onConfirm={() => onConfirm(busy.length && to ? Number(to) : null)}>
      {many && <p className="font-medium text-foreground">{listNames(people.map((p) => p.name))}</p>}
      <p>{many ? "Ces personnes sont déconnectées" : "Cette personne est déconnectée"} tout de suite et ne {many ? "peuvent" : "peut"} plus entrer. Rien n&apos;est effacé, et vous pouvez rétablir l&apos;accès.</p>
      {people.some((p) => p.role === "apporteur") && <p>Ses clients et ce qui lui est dû ne bougent pas. Les prochains voyages ne donnent plus de commission.</p>}
      {busy.length > 0 && (
        <div className="pt-1">
          <label htmlFor={id} className="mb-1.5 block text-foreground">{busy.map((p) => `${p.name} suit ${work(p)}`).join(". ")}. À confier à :</label>
          <select id={id} value={to} onChange={(e) => setTo(e.target.value)} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
            {heirs.map((h) => <option key={h.id} value={h.id}>{h.name}{h.me ? " (vous)" : ""}</option>)}
            <option value="">Laisser à son nom</option>
          </select>
        </div>
      )}
    </ConfirmDelete>
  );
}

/** What can go wrong for one person, each with the button that solves it. */
export function PersonDialog({ p, team, go, onClose, finalFocus }: Props & { p: Person; team: ReturnType<typeof useTeam>; go: (what: "edit" | "reset" | "cut") => void }) {
  const invited = p.access !== "used";
  const row = (title: string, text: string, label: string, onClick: () => void, danger = false) => (
    <li className="flex items-center justify-between gap-4 py-3">
      <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-[13px] text-muted-foreground">{text}</span></span>
      <Button size="sm" variant={danger ? "destructive" : "outline"} className="shrink-0" disabled={team.pending} onClick={onClick}>{label}</Button>
    </li>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !team.pending && onClose()}>
      <DialogContent finalFocus={finalFocus} className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        <div className="pr-10">
          <DialogTitle>{p.name}</DialogTitle>
          <p className="mt-2 text-[13px] break-all text-muted-foreground">{p.email}</p>
          <p className="text-[13px] text-muted-foreground">{ROLES[p.role].label} · {p.last_login_at ? `connexion : ${when(p.last_login_at).toLowerCase()}` : "jamais connecté"}</p>
        </div>
        <div>
          {isAdminRole(p.role)
            ? <Button size="sm" variant="outline" onClick={() => go("edit")}>Modifier le nom, l&apos;email ou le rôle</Button>
            : p.apporteur_id && <Link href={`/admin/crm/apporteurs/${p.apporteur_id}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "max-lg:min-h-11")}>Ouvrir sa fiche d&apos;apporteur</Link>}
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {invited
            ? row(p.access === "invited" ? "Invitation envoyée" : p.access === "expired" ? "Invitation expirée" : "Pas encore d'invitation", p.access === "invited" ? "Le lien n'a pas encore servi. Il marche 7 jours." : p.access === "expired" ? "Le lien a dépassé 7 jours." : "Aucun lien n'est valable pour l'instant.", p.access === "never" ? "Envoyer" : "Renvoyer", () => team.link(p, onClose))
            : (
              <>
                {row("Mot de passe oublié", "Lui envoyer un lien. L'ancien marche encore jusque-là.", "Envoyer un lien", () => team.link(p, onClose))}
                {p.two_factor && row(p.by_email ? "Ne reçoit plus ses codes" : "Téléphone perdu ou changé", "Efface sa double vérification, à refaire à la prochaine connexion.", "Réinitialiser", () => go("reset"))}
                {row("Appareil perdu ou volé", "Ferme ses sessions partout, tout de suite.", "Déconnecter", () => team.signOut([p], onClose))}
                {row("Visites guidées", "Elles s'ouvriront de nouveau sur chaque page, comme au premier jour.", "Recommencer", () => team.tours(p, onClose))}
              </>
            )}
          {row("Départ de l'équipe", "Coupe l'accès sans rien effacer.", "Couper l'accès", () => go("cut"), true)}
        </ul>
        <DialogFooter className="sticky -bottom-5 z-10 bg-card"><Button variant="outline" disabled={team.pending} onClick={onClose}>Fermer</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

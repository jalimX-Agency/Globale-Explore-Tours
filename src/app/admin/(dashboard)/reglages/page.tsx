import Link from "next/link";
import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { ArrowUpRight, ChevronRight, DatabaseBackup, Fingerprint, History, Landmark, PenLine, ShieldCheck } from "lucide-react";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import { unprotected, type Person } from "@/lib/account";
import { copyDay, hour, lower, type BackupStatus } from "@/lib/backup";
import { crmFetch } from "@/lib/crm";
import { canBackUp, settle } from "@/lib/crm-admin";
import type { BankSettings, EmailTemplateList } from "@/lib/crm-types";
import { db } from "@/lib/db";
import { RETENTION, type RetentionPage } from "@/lib/personal-data";
import { cn } from "@/lib/utils";
import { Chip } from "@/components/admin/ds/chip";
import { PageHeader } from "@/components/admin/page-header";
import { SITE_NAV_ITEMS } from "@/components/admin/settings/nav";

const LIST = "divide-y divide-line overflow-clip rounded-xl border border-line bg-card";

const COUNTS: Record<string, { one: string; many: string; count: () => Promise<number> }> = {
  "/admin/regions": { one: "région", many: "régions", count: () => db.region.count() },
  "/admin/destinations": { one: "destination", many: "destinations", count: () => db.destination.count() },
  "/admin/tours": { one: "voyage", many: "voyages", count: () => db.tour.count() },
  "/admin/experiences": { one: "expérience", many: "expériences", count: () => db.experienceType.count() },
  "/admin/blog": { one: "article", many: "articles", count: () => db.blogPost.count() },
  "/admin/testimonials": { one: "témoignage", many: "témoignages", count: () => db.testimonial.count() },
};

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  const crm = hasCrmAccess(session);
  const keeper = canBackUp(session);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Réglages" description="Ce que vos clients voient et reçoivent, au même endroit." />
      {crm && (
        <section aria-labelledby="agency">
          <h2 id="agency" className="eyebrow mb-2">Agence</h2>
          <ul className={LIST}>
            <Row href="/admin/reglages/banque" icon={Landmark} title="Compte bancaire" detail={<Suspense fallback="…"><Bank /></Suspense>} />
            <Row href="/admin/reglages/equipe" icon={ShieldCheck} title="Équipe et accès" detail={<Suspense fallback="…"><Team /></Suspense>} />
            <Row href="/admin/crm/modeles" icon={PenLine} title="Modèles d'emails" detail={<Suspense fallback="…"><Templates /></Suspense>} />
            <Row href={keeper ? "/admin/reglages/sauvegardes" : undefined} icon={DatabaseBackup} title="Sauvegardes" detail={<Suspense fallback="…"><Backups keeper={keeper} /></Suspense>} />
            <Row href={RETENTION} icon={Fingerprint} title="Données personnelles" detail={<Suspense fallback="…"><Privacy /></Suspense>} />
            <Row href="/admin/reglages/journal" icon={History} title="Journal" detail="Qui a fait quoi, et quand." />
          </ul>
        </section>
      )}
      <section aria-labelledby="site">
        <div className="mb-2 flex items-end justify-between gap-4">
          <h2 id="site" className="eyebrow">Site web public</h2>
          <a href="/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11">
            Voir le site<ArrowUpRight aria-hidden className="size-4" />
          </a>
        </div>
        <ul className={LIST}>
          {SITE_NAV_ITEMS.map((i) => (
            <Row key={i.href} href={i.href} icon={i.icon} title={i.label} detail={<Suspense fallback="…"><Count of={i.href} /></Suspense>} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Without a link: something to know, that someone else looks after. */
function Row({ href, icon: Icon, title, detail }: { href?: string; icon: typeof Landmark; title: string; detail: React.ReactNode }) {
  const line = "flex min-h-15 items-center gap-3.5 px-4 py-2.5 sm:px-5";
  const body = (
    <>
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold max-lg:text-base">{title}</span>
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] text-muted-foreground">{detail}</span>
        </span>
        {href && <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  return (
    <li>
      {href ? <Link href={href} className={cn(line, "outline-none hover:bg-sunken/60 focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-inset")}>{body}</Link> : <div className={line}>{body}</div>}
    </li>
  );
}

const todo = <Chip tone="warn">À compléter</Chip>;

async function Bank() {
  const { data, error } = await settle(crmFetch<BankSettings>("/bank-account"));
  if (error) return "Le CRM ne répond pas.";
  const { account, holders_of_old } = data!;
  if (!account) return <>Sans lui, vos clients ne savent pas où payer.{todo}</>;
  const left = holders_of_old.filter((h) => !h.told_at).length;
  return (
    <>
      {account.bank ?? account.holder}, se termine par {account.iban.slice(-4)}
      {left > 0 && <Chip tone="warn">{left} client{left > 1 ? "s" : ""} à prévenir</Chip>}
    </>
  );
}

async function Team() {
  const { data, error } = await settle(crmFetch<{ data: Person[] }>("/team"));
  if (error) return "Le CRM ne répond pas.";
  const people = data!.data.filter((p) => p.active);
  const open = people.filter(unprotected).length;
  return <>{people.length} personne{people.length > 1 ? "s" : ""}{open > 0 && <Chip tone="warn">{open} double vérification à activer</Chip>}</>;
}

async function Backups({ keeper }: { keeper: boolean }) {
  const { data, error } = await settle(crmFetch<BackupStatus>("/backups/status"));
  if (error) return "Le CRM ne répond pas.";
  const { health, last_at, keepers } = data!;
  const last = last_at ? `Dernière copie : ${lower(copyDay(last_at))} à ${hour(last_at)}.` : "Aucune copie pour l'instant.";
  const who = keeper ? "" : keepers.length ? ` ${keepers.join(", ")} s'en occupe${keepers.length > 1 ? "nt" : ""}.` : " Personne n'a le rôle d'administrateur technique : donnez-le dans Équipe et accès.";
  return (
    <>
      <span>{last}{who}</span>
      {health === "ok" ? <Chip tone="money">Tout va bien</Chip> : health === "setup" ? <Chip tone="warn">À préparer</Chip> : <Chip tone="problem">{health === "failed" ? "Échec" : "En retard"}</Chip>}
    </>
  );
}

async function Privacy() {
  const { data, error } = await settle(crmFetch<RetentionPage>("/personal-data"));
  if (error) return "Le CRM ne répond pas.";
  const n = data!.meta.total;
  return <>Demandes RGPD et durées de conservation.{n > 0 && <Chip tone="warn">{n} fiche{n > 1 ? "s" : ""} à décider</Chip>}</>;
}

async function Templates() {
  const { data, error } = await settle(crmFetch<EmailTemplateList>("/email-templates"));
  if (error) return "Le CRM ne répond pas.";
  return data!.review_link ? `${data!.data.length} modèles` : <>Il manque le lien de vos avis Google.{todo}</>;
}

/** A decoration: without the database, the list still leads everywhere. */
async function Count({ of }: { of: string }) {
  const { one, many, count } = COUNTS[of];
  const n = await count().catch(() => null);
  return n === null ? "Nombre indisponible" : `${n} ${n > 1 ? many : one}`;
}

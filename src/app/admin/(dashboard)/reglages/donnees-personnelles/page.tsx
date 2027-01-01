import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import { REGISTER, type RetentionPage } from "@/lib/personal-data";
import { cn } from "@/lib/utils";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { PageHeader } from "@/components/admin/page-header";
import { buttonVariants } from "@/components/admin/ui/button";
import { Retention } from "@/components/admin/privacy/retention";

export default async function PersonalDataPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!hasCrmAccess(session)) notFound();
  const { page } = await searchParams;
  const { data, error } = await settle(crmFetch<RetentionPage>("/personal-data", { query: { page: Number(page) || undefined } }));

  return (
    <div className="max-w-5xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Données personnelles" }]} />
      <PageHeader title="Données personnelles" description="Une personne demande ses données ou leur effacement ? Ouvrez sa fiche, puis « ••• » et « Données personnelles »." action={<Link href={REGISTER} className={cn(buttonVariants({ variant: "outline" }), "max-lg:h-11")}>Registre</Link>} />
      {error ? <p role="alert" className="rounded-xl border border-line bg-card p-5">Le CRM ne répond pas. Rechargez la page dans un moment.</p> : <Retention page={data!} />}
    </div>
  );
}

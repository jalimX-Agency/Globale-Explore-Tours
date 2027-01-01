import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, hasCrmAccess } from "@/lib/auth";
import { crmFetch } from "@/lib/crm";
import { settle } from "@/lib/crm-admin";
import { REGISTER, RETENTION, type RegisterPage } from "@/lib/personal-data";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { PageHeader } from "@/components/admin/page-header";
import { Register } from "@/components/admin/privacy/register";
import { DownloadButton } from "@/components/admin/privacy/download-register";

export default async function RegisterRoute() {
  if (!hasCrmAccess(await getServerSession(authOptions))) notFound();
  const { data, error } = await settle(crmFetch<RegisterPage>("/personal-data/register"));

  return (
    <div className="max-w-5xl space-y-5">
      <AdminBreadcrumb items={[{ label: "Réglages", href: "/admin/reglages" }, { label: "Données personnelles", href: RETENTION }, { label: "Registre" }]} />
      <PageHeader title="Registre" description="Le registre demandé par la loi : quelles données, pourquoi, et qui les garde. À montrer à la CNIL si elle le demande." action={data && <DownloadButton href={`${REGISTER}/fichier`} />} />
      {error ? <p role="alert" className="rounded-xl border border-line bg-card p-5">Le CRM ne répond pas. Rechargez la page dans un moment.</p> : <Register page={data!} />}
    </div>
  );
}

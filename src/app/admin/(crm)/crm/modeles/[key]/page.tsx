import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { clientSender } from "@/lib/client-email";
import { crmFetch } from "@/lib/crm";
import type { EmailTemplateList } from "@/lib/crm-types";
import { TemplateEditor } from "@/components/admin/crm/compose/template-editor";

export default async function TemplatePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const session = await getServerSession(authOptions);
  if (isCrmOnly(session)) notFound();
  const { data, variables, review_link } = await crmFetch<EmailTemplateList>("/email-templates");
  const template = data.find((t) => t.key === key);
  if (!template) notFound();
  // The automatic one leaves without anyone behind it: the team signs.
  const { signatures } = clientSender(template.automatic ? null : session?.user?.email);
  return <TemplateEditor key={key} initial={template} variables={variables} reviewLink={review_link} signatures={signatures} />;
}

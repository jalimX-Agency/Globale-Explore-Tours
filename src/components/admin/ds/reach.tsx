import { Mail, MessageCircle, Phone } from "lucide-react";
import { buttonVariants } from "@/components/admin/ui/button";
import { whatsappNumber } from "@/lib/crm-types";
import { cn } from "@/lib/utils";

/** Call / WhatsApp / email: the three things done with a contact, one tap each. */
export function Reach({ name, phone, whatsapp, email, labels = false, className }: {
  name: string; phone: string | null; whatsapp?: string | null; email: string | null; labels?: boolean; className?: string;
}) {
  const wa = whatsappNumber(whatsapp) ?? whatsappNumber(phone);
  const look = buttonVariants(labels ? { variant: "outline" } : { variant: "ghost", size: "icon-sm" }) + " max-lg:min-h-10 max-lg:min-w-10";
  const items = [
    phone && { href: `tel:${phone}`, label: "Appeler", Icon: Phone },
    wa && { href: `https://wa.me/${wa}`, label: "WhatsApp", Icon: MessageCircle, external: true },
    email && { href: `mailto:${email}`, label: "Email", Icon: Mail },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof Mail; external?: boolean }[];

  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {items.map(({ href, label, Icon, external }) => (
        <a key={label} href={href} className={look} title={`${label} ${name}`} aria-label={labels ? undefined : `${label} ${name}`}
          {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
          <Icon className="size-4" strokeWidth={1.6} aria-hidden />
          {labels && label}
        </a>
      ))}
    </div>
  );
}

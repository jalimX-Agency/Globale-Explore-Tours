import Link from "next/link";
import { X } from "lucide-react";

/** Says that a list only shows what one person brought, and how to see the rest. */
export function OnlyFrom({ person, clearHref }: { person: { id: number; name: string } | null | undefined; clearHref: string }) {
  if (!person) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-sm">
      <span>Apporté par <Link href={`/admin/crm/apporteurs/${person.id}`} className="font-medium underline underline-offset-4">{person.name}</Link></span>
      <Link href={clearHref} aria-label="Voir ce que tout le monde a apporté" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-sunken hover:text-foreground max-lg:size-11"><X className="size-3.5" aria-hidden /></Link>
    </p>
  );
}

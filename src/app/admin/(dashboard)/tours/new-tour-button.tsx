"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus, Search } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// A tour always belongs to a destination (tours/new 404s without one): press the button first,
// then pick the destination, which opens the form straight away.
export function NewTourButton({ destinations }: { destinations: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const found = destinations.filter((d) => plain(d.name).includes(plain(query.trim())));

  return (
    <>
      <Button
        type="button"
        variant="accent"
        className="max-md:h-11 max-sm:w-full"
        aria-haspopup="dialog"
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
      >
        <Plus className="size-3.5" aria-hidden />
        Nouveau voyage
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* A fixed height: the box must not jump while the list shrinks under the search. */}
        <DialogContent className={cn("h-[min(32rem,85dvh)] grid-rows-[auto_auto_minmax(0,1fr)]", phoneSheet)}>
          <div className="space-y-1.5 pr-8">
            <DialogTitle>Nouveau voyage</DialogTitle>
            <DialogDescription>Dans quelle destination ?</DialogDescription>
          </div>
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              // Enter opens the first match, like clicking it.
              if (query.trim()) e.currentTarget.parentElement?.querySelector<HTMLAnchorElement>("ul a")?.click();
            }}
          >
            <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Chercher une destination"
              aria-label="Chercher une destination"
              autoComplete="off"
              className="pl-8 max-md:h-11 max-md:text-base"
            />
          </form>
          {found.length > 0 ? (
            <ul className="-mx-2 divide-y divide-line overflow-y-auto overscroll-contain px-2">
              {found.map((d) => (
                <li key={d.id}>
                  <Link
                    href={`/admin/tours/new?destinationId=${d.id}`}
                    prefetch={false}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 text-[15px] hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                  >
                    {d.name}
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-muted-foreground">
              {destinations.length ? "Aucune destination à ce nom." : "Aucune destination pour l'instant."}{" "}
              <Link href="/admin/destinations/new" className="font-medium text-foreground underline underline-offset-4">Créer une destination</Link>
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { X } from "lucide-react";
import { findQuoteClients } from "@/app/admin/(crm)/crm/devis/actions";
import { fieldBase } from "@/components/admin/ui/field";
import { cn } from "@/lib/utils";

export type Picked = { id: number; name: string } | null;

type Found = { id: number; name: string; reach: string | null };

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** One client out of those the person can see, found while typing. `text` without `picked` is a name nobody chose. */
export function ClientInput({ text, picked, onChange, ...props }: Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange"> & {
  text: string;
  picked: Picked;
  onChange: (text: string, picked: Picked) => void;
}) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; rows: Found[] } | "failed" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const q = picked ? "" : text.trim();

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = setTimeout(() => {
      findQuoteClients(q).then((r) => { if (!stale) setFound({ q, rows: r.data }); }, () => { if (!stale) setFound("failed"); });
    }, q ? 200 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [q, open]);

  const rows = found && found !== "failed" ? found.rows.filter((c) => found.q === q || plain(`${c.name} ${c.reach ?? ""}`).includes(plain(q))) : [];
  const note = found === "failed" ? "La liste n'a pas répondu. Laissez vide, ou réessayez." : !found || (found.q !== q && !rows.length) ? "Recherche…" : rows.length === 0 ? "Aucun client à ce nom." : null;

  return (
    <Autocomplete.Root
      items={rows}
      itemToStringValue={(c: Found) => c.name}
      mode="none"
      autoHighlight
      openOnInputClick
      open={open}
      onOpenChange={setOpen}
      value={text}
      onValueChange={(v, { reason }) => { if (reason === "input-change") onChange(v, null); }}
    >
      <span className="relative block">
        <Autocomplete.Input
          ref={input}
          maxLength={100}
          placeholder="Nom, email ou téléphone"
          {...props}
          autoComplete="off"
          className={cn(fieldBase, "h-9 pr-9")}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventBaseUIHandler();
            if (!open) return;
            e.preventDefault(); // closes the list only, not the window around it
            e.stopPropagation();
            setOpen(false);
          }}
        />
        {text && (
          <button type="button" aria-label="Retirer le client" onClick={() => { onChange("", null); setOpen(false); input.current?.focus(); }} className="absolute inset-y-0 right-0 grid w-9 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:w-11">
            <X aria-hidden className="size-4" />
          </button>
        )}
      </span>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Autocomplete.Popup className="w-(--anchor-width) rounded-md border border-line-strong bg-popover text-sm text-popover-foreground shadow-[var(--elevation-shadow-light-3)]">
            <Autocomplete.Status>{note && <span className="block px-3 py-2.5 text-[13px] text-muted-foreground">{note}</span>}</Autocomplete.Status>
            <Autocomplete.List className="max-h-[min(15rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(c: Found) => (
                <Autocomplete.Item key={c.id} value={c} onClick={() => onChange(c.name, { id: c.id, name: c.name })} className="grid min-h-11 cursor-pointer content-center rounded-sm px-2 py-1 outline-none select-none data-highlighted:bg-sunken max-lg:text-base">
                  <span className="truncate">{c.name}</span>
                  {c.reach && <span className="truncate text-[13px] text-muted-foreground">{c.reach}</span>}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown, Plus } from "lucide-react";
import type { Option } from "@/app/admin/(crm)/crm/agences/actions";
import { fieldBase } from "@/components/admin/ui/field";
import { cn } from "@/lib/utils";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** One thing to choose in a list that filters while typing. The list is asked for when the field appears. */
export function PickInput({ load, value, onChange, onCreate, none, className, ...props }: {
  load: () => Promise<Option[]>; value: Option | null; onChange: (o: Option | null) => void;
  /** Offered in the list itself when nothing has the name that was typed. */
  onCreate?: (name: string) => void;
  /** What to say when the list is empty before anything is typed. */
  none: string;
} & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [items, setItems] = useState<Option[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [typed, setTyped] = useState("");
  const name = typed.trim();

  useEffect(() => {
    let here = true;
    load().then((all) => here && setItems(all), () => here && setFailed(true));
    return () => { here = false; };
    // The list belongs to the window that shows it: asked once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const words = plain(typed).split(/\s+/);
  const filter = (o: Option) => words.every((w) => plain(`${o.label} ${o.hint ?? ""}`).includes(w));
  const note = failed ? "La liste n'a pas répondu. Fermez la fenêtre et réessayez."
    : !items ? "Chargement…"
    : items.length === 0 ? none
    : (!value || typed !== value.label) && !items.some(filter) ? "Aucun résultat." : null;

  return (
    <Combobox.Root
      items={items ?? []}
      value={value}
      onValueChange={onChange}
      itemToStringLabel={(o: Option) => o.label}
      isItemEqualToValue={(a: Option, b: Option) => a.value === b.value}
      filter={value && typed === value.label ? null : (o: Option) => filter(o)}
      onInputValueChange={setTyped}
      autoHighlight
    >
      <span className="relative block">
        <Combobox.Input {...props} autoComplete="off" className={cn(fieldBase, "h-9 pr-9", className)} />
        <ChevronDown aria-hidden className="pointer-events-none absolute inset-y-0 right-3 my-auto size-4 text-muted-foreground" />
      </span>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Combobox.Popup className="w-(--anchor-width) overflow-hidden rounded-md border border-line-strong bg-popover text-sm text-popover-foreground shadow-[var(--elevation-shadow-light-3)]">
            <Combobox.Status>{note && <span className="block px-3 py-2.5 text-[13px] text-muted-foreground">{note}</span>}</Combobox.Status>
            <Combobox.List className="max-h-[min(17rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(o: Option) => (
                <Combobox.Item key={o.value} value={o} className="flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-sm px-2 py-1 outline-none select-none data-highlighted:bg-sunken data-selected:font-semibold max-lg:min-h-11 max-lg:text-base">
                  <span className="min-w-0 break-words">{o.label}</span>
                  {o.hint && <span className="shrink-0 text-[13px] font-normal text-muted-foreground">{o.hint}</span>}
                </Combobox.Item>
              )}
            </Combobox.List>
            {onCreate && items && name && name !== value?.label && (
              <button type="button" className="flex min-h-10 w-full cursor-pointer items-center gap-2 border-t border-line px-3 py-1.5 text-left font-medium outline-none hover:bg-sunken focus-visible:bg-sunken max-lg:min-h-12" onClick={() => onCreate(name)}>
                <Plus aria-hidden className="size-4 shrink-0" /><span className="min-w-0 break-words">Créer « {name} »</span>
              </button>
            )}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

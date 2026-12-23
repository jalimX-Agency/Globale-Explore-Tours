"use client";

import { useEffect, useRef, useState } from "react";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { Check, ChevronDown } from "lucide-react";
import { fieldBase } from "@/components/admin/ui/field";
import { cn } from "@/lib/utils";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

// One list for every field of the visit. A failure is forgotten, so the next field asks again.
let list: Promise<string[]> | null = null;
const loadList = () =>
  (list ??= fetch("/admin/crm/destinations")
    .then((r) => (r.ok ? (r.json() as Promise<string[]>) : Promise.reject(new Error(String(r.status)))))
    .catch((e) => { list = null; throw e; }));

/** Names that start with what is typed come first, then those that contain it. */
function matching(names: string[], typed: string): string[] {
  const q = plain(typed);
  if (!q) return names;
  const found = names.filter((n) => plain(n).includes(q));
  return [...found.filter((n) => plain(n).startsWith(q)), ...found.filter((n) => !plain(n).startsWith(q))];
}

type Props = Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange"> & {
  /** Leave both out inside a plain form: the field then keeps its own text and sends it under `name`. */
  value?: string;
  onValueChange?: (value: string) => void;
};

/**
 * The site's destinations in a list that filters while typing. What is not in it can still be written:
 * a tailor-made trip may go somewhere the site does not sell, or to two countries.
 */
export function DestinationInput({ value, onValueChange, className, ...props }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [own, setOwn] = useState("");
  const [names, setNames] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false); // opened on a filled field, the list is whole until something is typed
  const text = value ?? own;
  const set = (v: string) => { setOwn(v); onValueChange?.(v); };

  useEffect(() => {
    const form = input.current?.form;
    const clear = () => setOwn("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  function load() {
    if (names) return;
    setFailed(false);
    loadList().then(setNames, () => setFailed(true));
  }

  const shown = names ? matching(names, typing ? text : "") : [];
  const note = failed ? "La liste n'a pas répondu. Écrivez la destination."
    : !names ? "Chargement…"
    : shown.length === 0 ? "Pas sur le site : gardée telle que vous l'écrivez."
    : null;

  return (
    <Autocomplete.Root
      items={shown}
      mode="none"
      autoHighlight
      openOnInputClick
      open={open}
      onOpenChange={(o) => { setOpen(o); if (o) load(); else setTyping(false); }}
      value={text}
      onValueChange={(v, { reason }) => {
        setTyping(reason === "input-change");
        set(v);
      }}
    >
      <span className="relative block">
        <Autocomplete.Input
          maxLength={255}
          {...props}
          ref={input}
          autoComplete="off"
          className={cn(fieldBase, "h-9 pr-9", className)}
          onFocus={load}
          onBlur={() => {
            // "maroc" becomes "Maroc", even when the list arrives after the person has moved on.
            if (text.trim()) loadList().then((all) => {
              const same = all.find((n) => plain(n) === plain(text));
              if (same && same !== text && document.activeElement !== input.current) set(same);
            }, () => {});
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventBaseUIHandler(); // it would erase the text
            if (!open) return;
            // The first Escape closes the list only, not the window or the form around it.
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            setTyping(false);
          }}
        />
        <ChevronDown aria-hidden className="pointer-events-none absolute inset-y-0 right-3 my-auto size-4 text-muted-foreground" />
      </span>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Autocomplete.Popup className="w-(--anchor-width) rounded-md border border-line-strong bg-popover text-sm text-popover-foreground shadow-[var(--elevation-shadow-light-3)]">
            <Autocomplete.Status>{note && <span className="block px-3 py-2.5 text-[13px] text-muted-foreground">{note}</span>}</Autocomplete.Status>
            <Autocomplete.List className="max-h-[min(17rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(name: string) => (
                <Autocomplete.Item key={name} value={name} className="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-sm px-2 outline-none select-none data-highlighted:bg-sunken max-lg:min-h-11 max-lg:text-base">
                  {name}
                  {plain(name) === plain(text) && <Check aria-hidden className="size-4 shrink-0" />}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}

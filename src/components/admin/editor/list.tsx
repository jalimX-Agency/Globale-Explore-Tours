"use client";

// The list-and-panel kit of the admin editors: a list of rows on the left, the fields of the
// selected row on the right.
import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { TRANSLATIONS, type Translation } from "./fields";

// A small set of mutually exclusive choices: translation language, programme type, page block.
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:outline-none",
            value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function moved<T>(list: T[], from: number, to: number) {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function replaced<T>(list: T[], index: number, item: T) {
  return list.map((v, i) => (i === index ? item : v));
}

// Which translations a row is missing: a French text with nothing opposite it.
function missing(row: object, keys: string[]) {
  const values = row as Record<string, string>;
  const lacks = (suffix: string) => keys.some((k) => values[k]?.trim() && !values[k + suffix]?.trim());
  return { en: lacks("En"), es: lacks("Es"), empty: keys.every((k) => !values[k]?.trim()) };
}

export function Chips({ row, keys }: { row: object; keys: string[] }) {
  const state = missing(row, keys);
  if (state.empty) return <span className="text-xs text-muted-foreground">Vide</span>;
  return (
    <span className="inline-flex shrink-0 gap-1">
      {(Object.keys(TRANSLATIONS) as Translation[]).map((lang) => (
        <span
          key={lang}
          className={cn(
            "rounded-md px-1.5 py-0.5 text-[11px] font-medium uppercase",
            state[lang] ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"
          )}
        >
          {lang} <span aria-hidden="true">{state[lang] ? "✗" : "✓"}</span>
          <span className="sr-only">{state[lang] ? "à traduire" : "traduit"}</span>
        </span>
      ))}
    </span>
  );
}

// One selectable row. The name is the button, stretched over the row, so it is reachable
// with the keyboard and clickable anywhere.
export function Row({
  number,
  name,
  detail,
  selected,
  onSelect,
  chips,
}: {
  number: React.ReactNode;
  name: string;
  detail: string;
  selected: boolean;
  onSelect: () => void;
  chips: React.ReactNode;
}) {
  return (
    <li className={cn("relative flex items-center gap-4 border-t border-line px-4 py-3", selected && "bg-sunken")}>
      <span className="w-8 shrink-0 text-sm text-muted-foreground tabular-nums">{number}</span>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected || undefined}
        className="min-w-0 flex-1 cursor-pointer text-left after:absolute after:inset-0 focus-visible:underline focus-visible:outline-none"
      >
        <span className="block truncate text-sm font-semibold">{name}</span>
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
      </button>
      {chips}
    </li>
  );
}

export function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      <Plus />
      {children}
    </Button>
  );
}

export function Panel({
  title,
  index,
  count,
  onMove,
  onRemove,
  removeLabel,
  children,
}: {
  title: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  removeLabel: string;
  children: React.ReactNode;
}) {
  return (
    <aside
      aria-label={title}
      className="min-w-0 space-y-4 border-t border-line bg-sunken/50 p-5 lg:w-[390px] lg:shrink-0 lg:border-t-0 lg:border-l"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-base font-medium uppercase">{title}</h2>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Monter" disabled={index === 0} onClick={() => onMove(index - 1)}>
            <ChevronUp />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Descendre" disabled={index === count - 1} onClick={() => onMove(index + 1)}>
            <ChevronDown />
          </Button>
        </div>
      </div>
      {children}
      <Button type="button" variant="link" className="text-destructive" onClick={onRemove}>
        <Trash2 />
        {removeLabel}
      </Button>
    </aside>
  );
}

export function Split({ list, panel }: { list: React.ReactNode; panel: React.ReactNode }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-line lg:flex-row lg:items-stretch">
      <div className="min-w-0 flex-1">{list}</div>
      {panel}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

// Removing or reordering changes what each field path points at, so the panel is remounted
// (see `revision` in its key) instead of keeping its inputs' local state.
export function useRevision() {
  const [revision, setRevision] = useState(0);
  return [revision, () => setRevision((r) => r + 1)] as const;
}

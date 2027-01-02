"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { DAYS, journalHref, KINDS, PERIODS, type JournalFilters } from "@/lib/journal";
import { SelectField } from "@/components/admin/crm/fields";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";

/** Every choice applies at once, and starts again from the first page. */
export function JournalFilterBar({ filters: f, people }: { filters: JournalFilters; people: { id: number; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState(f.q ?? "");
  const [applied, setApplied] = useState(f.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // "Tout afficher", or Back: the box says what the list shows. What is being typed stays.
  if ((f.q ?? "") !== applied) {
    setApplied(f.q ?? "");
    if (typed.trim() === applied || !f.q) setTyped(f.q ?? "");
  }

  const go = (next: Partial<JournalFilters>) => {
    clearTimeout(timer.current);
    start(() => router.replace(journalHref({ ...f, q: typed.trim() || undefined, ...next }), { scroll: false }));
  };
  const changed = f.q || f.person || f.kind || f.days !== DAYS;
  const pill = (active: boolean) => cn(
    "inline-flex h-8 items-center rounded-full border border-line px-3 text-[13px] whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:h-11",
    active ? "border-foreground bg-foreground font-medium text-background" : "bg-card text-muted-foreground hover:bg-sunken hover:text-foreground",
  );

  return (
    <div data-tour="filtres" className="space-y-4" aria-busy={pending}>
      <nav aria-label="Type d'action" className="flex flex-wrap gap-1.5">
        {[{ value: undefined, label: "Tout" }, ...KINDS].map((k) => (
          <Link key={k.label} href={journalHref({ ...f, kind: k.value })} scroll={false} aria-current={f.kind === k.value ? "page" : undefined} className={pill(f.kind === k.value)}>{k.label}</Link>
        ))}
      </nav>
      <form
        role="search"
        className="grid items-end gap-3 max-sm:grid-cols-2 sm:grid-cols-[minmax(0,1fr)_12rem_12rem_auto]"
        onSubmit={(e) => { e.preventDefault(); go({}); }}
      >
        <label className="flex flex-col gap-1.5 max-sm:col-span-2">
          <span className="text-[13px] font-medium">Chercher</span>
          <Input
            type="search"
            value={typed}
            maxLength={100}
            placeholder="Client, référence, action"
            autoComplete="off"
            enterKeyHint="search"
            className="max-lg:h-11 max-lg:text-base"
            onChange={(e) => {
              const q = e.target.value;
              setTyped(q);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => go({ q: q.trim() || undefined }), 400);
            }}
          />
        </label>
        <SelectField
          label="Personne"
          value={f.person ?? ""}
          onChange={(e) => go({ person: e.target.value || undefined })}
          options={[{ value: "", label: "Tout le monde" }, ...people.map((p) => ({ value: String(p.id), label: p.name })), { value: "site", label: "Le site" }, { value: "auto", label: "Automatique" }]}
          className="max-lg:[&_select]:h-11"
        />
        <SelectField
          label="Période"
          value={String(f.days)}
          onChange={(e) => go({ days: Number(e.target.value) })}
          options={PERIODS.map((p) => ({ value: String(p.value), label: p.label }))}
          className="max-lg:[&_select]:h-11"
        />
        {changed && <Link href={journalHref({})} scroll={false} onClick={() => { clearTimeout(timer.current); setTyped(""); }} className="flex h-9 items-center text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:h-11">Tout afficher</Link>}
      </form>
    </div>
  );
}

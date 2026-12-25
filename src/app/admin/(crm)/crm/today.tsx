"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Check, ChevronDown, Mail, MessageCircle, Phone, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { followUpLabel, whatsappNumber } from "@/lib/crm-types";
import { Chip } from "@/components/admin/ds/chip";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Fold } from "@/components/admin/crm/fold";
import { Label } from "@/components/admin/crm/inline-editor";
import { cn } from "@/lib/utils";
import { addTask, setFollowUp, setTaskDone, type FormState } from "./actions";

export type TodoItem = {
  key: string;
  kind: "follow" | "task";
  id: number;
  title: string;
  detail: string;
  href?: string;
  due: string | null;
  phone?: string | null;
  email?: string | null;
};

type OnDone = (item: TodoItem, days?: number) => void;

const NEXT = [
  { days: 1, label: "Demain", said: "demain" },
  { days: 3, label: "3 jours", said: "dans 3 jours" },
  { days: 7, label: "1 semaine", said: "dans 1 semaine" },
  { days: 30, label: "1 mois", said: "dans 1 mois" },
];

/** The quickest way to reach the person: WhatsApp, else a call, else an email. */
function reach(item: TodoItem) {
  const wa = whatsappNumber(item.phone);
  if (wa) return { href: `https://wa.me/${wa}`, label: "WhatsApp", Icon: MessageCircle };
  if (item.phone) return { href: `tel:${item.phone}`, label: "Appeler", Icon: Phone };
  if (item.email) return { href: item.href ? `${item.href}?ecrire=1` : `mailto:${item.email}`, label: "Écrire", Icon: Mail };
  return null;
}

function Row({ item, onDone }: { item: TodoItem; onDone: OnDone }) {
  const [asking, setAsking] = useState(false);
  const done = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const due = item.due ? followUpLabel(item.due) : null;
  const contact = reach(item);

  function ask() {
    setAsking(true);
    requestAnimationFrame(() => choices.current?.querySelector("button")?.focus());
  }

  function cancel() {
    setAsking(false);
    done.current?.focus();
  }

  return (
    <li className="py-2.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_8.5rem_auto]">
        <div className="min-w-0">
          {item.href ? (
            <Link href={item.href} className="block truncate text-sm font-medium hover:underline max-lg:-my-1 max-lg:py-2 max-lg:text-base">{item.title}</Link>
          ) : (
            <p className="text-sm font-medium break-words max-lg:text-base">{item.title}</p>
          )}
          <p className="truncate text-xs text-muted-foreground max-lg:text-[13px]">{item.detail}</p>
        </div>
        <span className="justify-self-end sm:justify-self-start">{due && <Chip tone={due.tone}>{due.text}</Chip>}</span>
        <div className="col-span-full flex items-center justify-end gap-1.5 sm:col-span-1">
          {contact && (
            <Link
              href={contact.href}
              aria-label={`${contact.label} : ${item.title}`}
              {...(contact.label === "WhatsApp" ? { target: "_blank", rel: "noreferrer" } : {})}
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "max-lg:h-11")}
            >
              <contact.Icon aria-hidden />
              {contact.label}
            </Link>
          )}
          <Button
            ref={done}
            data-done
            type="button"
            size="sm"
            variant="outline"
            className="max-lg:h-11"
            aria-label={`Fait : ${item.title}`}
            aria-expanded={item.kind === "follow" ? asking : undefined}
            onClick={() => (item.kind === "task" ? onDone(item) : asking ? cancel() : ask())}
          >
            <Check aria-hidden />
            Fait
          </Button>
        </div>
      </div>
      {item.kind === "follow" && (
        <Fold open={asking}>
          <div
            ref={choices}
            role="group"
            aria-label={`Prochaine relance de ${item.title}`}
            onKeyDown={(e) => e.key === "Escape" && cancel()}
            className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-lg bg-sunken p-2.5"
          >
            <span className="mr-1 text-[13px] font-medium max-sm:basis-full">Prochaine relance ?</span>
            {NEXT.map((n) => (
              <button
                key={n.days}
                type="button"
                onClick={() => onDone(item, n.days)}
                className="h-11 cursor-pointer rounded-full border border-line-strong bg-card px-3 text-[13px] outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-brand-accent lg:h-8"
              >
                {n.label}
              </button>
            ))}
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Annuler" title="Annuler (Échap)" className="ml-auto" onClick={cancel}>
              <X aria-hidden />
            </Button>
          </div>
        </Fold>
      )}
    </li>
  );
}

/** A list folded behind its title and count. */
function Later({ label, items, onDone }: { label: string; items: TodoItem[]; onDone: OnDone }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const follow = items.filter((i) => i.kind === "follow").length;
  const tasks = items.length - follow;
  return (
    <div className="border-t border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
      >
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">
          {[follow > 0 && `${follow} relance${follow > 1 ? "s" : ""}`, tasks > 0 && `${tasks} tâche${tasks > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
        </span>
        <ChevronDown className={cn("ml-auto size-4 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      <Fold open={open}>
        <ul className="divide-y divide-line">
          {items.map((i) => <Row key={i.key} item={i} onDone={onDone} />)}
        </ul>
      </Fold>
    </div>
  );
}

async function attempt(work: () => Promise<FormState>): Promise<string | null> {
  try {
    const r = await work();
    return r.ok ? null : (r.error ?? "L'action n'a pas abouti.");
  } catch (e) {
    unstable_rethrow(e);
    return "Le CRM ne répond pas. Réessayez dans un moment.";
  }
}

/** The working list of the day: people to call back and tasks, in one order, each finished where it stands. */
export function Today({ today, tomorrow, later, unplanned, todayDate }: {
  today: TodoItem[];
  tomorrow: TodoItem[];
  later: TodoItem[];
  /** Open requests nobody planned to call back. */
  unplanned: number;
  todayDate: string;
}) {
  // Hidden at once when finished; the page data confirms it a moment later.
  const [gone, setGone] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(todayDate);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [, startTransition] = useTransition();
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  // The date is part of the mark: the same request comes back with its new follow-up date.
  const mark = (i: TodoItem) => `${i.key} ${i.due}`;
  const keep = (items: TodoItem[]) => items.filter((i) => !gone.includes(mark(i)));

  function done(item: TodoItem, days?: number) {
    const show = () => setGone((g) => g.filter((k) => k !== mark(item)));
    // The keyboard lands on the next item, not at the top of the page.
    const buttons = [...(root.current?.querySelectorAll<HTMLButtonElement>("[data-done]") ?? [])];
    const at = buttons.findIndex((b) => b.closest("li")?.contains(document.activeElement));
    (buttons[at + 1] ?? buttons[at - 1] ?? toggle.current)?.focus({ preventScroll: true });
    setGone((g) => [...g, mark(item)]);

    startTransition(async () => {
      const failure = await attempt(() => (item.kind === "task" ? setTaskDone(item.id, true) : setFollowUp(item.id, days ?? 1)));
      if (failure) {
        show();
        toast.error(failure);
        return;
      }
      toast.success(item.kind === "task" ? "Tâche terminée" : `${item.title} : relance ${NEXT.find((n) => n.days === days)?.said}`, {
        action: {
          label: "Annuler",
          onClick: () =>
            startTransition(async () => {
              const failed = await attempt(() => (item.kind === "task" ? setTaskDone(item.id, false) : setFollowUp(item.id, item.due!)));
              if (failed) toast.error(failed);
              else show();
            }),
        },
      });
    });
  }

  function openForm() {
    setAdding(true);
    setError(null);
    requestAnimationFrame(() => field.current?.focus());
  }

  /** What was typed stays in the folded form: closing never loses it. */
  function closeForm() {
    setAdding(false);
    toggle.current?.focus();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setError("Écrivez ce qu'il y a à faire.");
      field.current?.focus();
      return;
    }
    const fd = new FormData();
    fd.set("title", title);
    fd.set("due_at", due);
    startSaving(async () => {
      const failure = await attempt(() => addTask(fd));
      setError(failure);
      if (failure) return;
      setTitle("");
      setDue(todayDate);
      closeForm();
      toast.success("Tâche ajoutée");
    });
  }

  const now = keep(today);

  return (
    <section ref={root} className="rounded-xl border border-line bg-card p-4">
      <header className="flex items-center justify-between gap-3 border-b border-line pb-2.5">
        <h2 className="eyebrow !text-foreground">
          À faire aujourd&apos;hui
          {now.length > 0 && <span className="tabular-nums"> · {now.length}</span>}
        </h2>
        <Button ref={toggle} type="button" size="sm" variant="ghost" aria-expanded={adding} onClick={adding ? closeForm : openForm}>
          {adding ? <X aria-hidden /> : <Plus aria-hidden />}
          {adding ? "Fermer" : "Tâche"}
        </Button>
      </header>

      <Fold open={adding}>
        <form
          onSubmit={submit}
          onKeyDown={(e) => e.key === "Escape" && closeForm()}
          noValidate
          aria-label="Nouvelle tâche"
          className="mt-3 flex flex-wrap items-end gap-3 rounded-lg bg-sunken p-3"
        >
          <Label text="Tâche" className="flex-1 basis-56">
            <Input
              ref={field}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              maxLength={255}
              placeholder="Ex. Envoyer le devis Japon"
              aria-invalid={!!error}
              aria-describedby={error ? "task-error" : undefined}
            />
          </Label>
          <Label text="Pour le" className="max-sm:basis-full">
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="sm:w-40" />
          </Label>
          <Button type="submit" disabled={saving}>{saving ? "Ajout…" : "Ajouter"}</Button>
          {error && <p id="task-error" role="alert" className="basis-full text-[13px] text-destructive">{error}</p>}
        </form>
      </Fold>

      {now.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">Rien à faire aujourd&apos;hui.</p>
      ) : (
        <ul className="divide-y divide-line">
          {now.map((i) => <Row key={i.key} item={i} onDone={done} />)}
        </ul>
      )}

      {unplanned > 0 && (
        <Link
          href="/admin/crm/prospects?filter=sans_relance"
          className="flex min-h-11 items-center justify-between gap-3 border-t border-line text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent"
        >
          <span className="text-destructive">{unplanned} demande{unplanned > 1 ? "s" : ""} sans relance prévue</span>
          <span className="font-medium">Planifier</span>
        </Link>
      )}
      <Later label="Demain" items={keep(tomorrow)} onDone={done} />
      <Later label="Plus tard" items={keep(later)} onDone={done} />
    </section>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Check, ChevronDown, Mail, MessageCircle, Phone, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { followUpLabel, whatsappNumber, type CrmTask, type TeamMember } from "@/lib/crm-types";
import { Chip } from "@/components/admin/ds/chip";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { fieldBase } from "@/components/admin/ui/field";
import { Fold } from "@/components/admin/crm/fold";
import { TaskDialog } from "@/components/admin/crm/task/task-dialog";
import { cn } from "@/lib/utils";
import { setFollowUp, setTaskDone, type FormState } from "./actions";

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
  task?: CrmTask;
};

type OnOpen = (task: CrmTask) => void;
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

const TITLE = "block text-left text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:-my-1 max-lg:py-2 max-lg:text-base";

function Row({ item, onDone, onOpen }: { item: TodoItem; onDone: OnDone; onOpen: OnOpen }) {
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
          {item.task?.editable ? (
            <button type="button" onClick={() => onOpen(item.task!)} className={cn(TITLE, "max-w-full cursor-pointer rounded-sm break-words")}>{item.title}</button>
          ) : item.href ? (
            <Link href={item.href} className={cn(TITLE, "truncate")}>{item.title}</Link>
          ) : (
            <p className="text-sm font-medium break-words max-lg:text-base">{item.title}</p>
          )}
          <p className="truncate text-xs text-muted-foreground max-lg:text-[13px]">
            {item.task?.contact && <Link href={`/admin/crm/prospects/${item.task.contact.id}`} className="underline underline-offset-4 hover:text-foreground max-lg:inline-block max-lg:py-2">{item.task.contact.name}</Link>}
            {item.task?.contact && item.detail ? ", " : ""}
            {item.task?.contact ? item.detail.charAt(0).toLowerCase() + item.detail.slice(1) : item.detail}
          </p>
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
function Later({ label, items, onDone, onOpen }: { label: string; items: TodoItem[]; onDone: OnDone; onOpen: OnOpen }) {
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
          {items.map((i) => <Row key={i.key} item={i} onDone={onDone} onOpen={onOpen} />)}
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
export function Today({ today, tomorrow, later, unplanned, team, view, othersLate }: {
  today: TodoItem[];
  tomorrow: TodoItem[];
  later: TodoItem[];
  /** Open requests nobody planned to call back. */
  unplanned: number;
  /** For administrators only: whose work can be looked at. */
  team?: TeamMember[];
  /** "" one's own, "equipe", or a colleague's number. */
  view: string;
  othersLate: number;
}) {
  const router = useRouter();
  const [changing, startChanging] = useTransition();
  const [dialog, setDialog] = useState<{ task?: CrmTask; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  // Hidden at once when finished; the page data confirms it a moment later.
  const [gone, setGone] = useState<string[]>([]);
  const [, startTransition] = useTransition();
  const root = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const whose = useRef<HTMLSelectElement>(null);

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

  function ask(task?: CrmTask) {
    back.current = document.activeElement as HTMLElement | null;
    setDialog((d) => ({ task, n: (d?.n ?? 0) + 1 }));
    setOpen(true);
  }

  const look = (whose: string) => startChanging(() => router.push(whose ? `/admin/crm?voir=${whose}` : "/admin/crm", { scroll: false }));
  const person = team?.find((p) => String(p.id) === view);

  const now = keep(today);

  return (
    <section ref={root} aria-busy={changing} className="rounded-xl border border-line bg-card p-4">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line pb-2.5">
        <h2 className="eyebrow !text-foreground">
          À faire aujourd&apos;hui
          {now.length > 0 && <span className="tabular-nums"> · {now.length}</span>}
        </h2>
        <div className={cn("flex items-center gap-2", team && "max-sm:w-full")}>
          {team && (
            <label className="flex items-center gap-2 text-[13px] max-sm:flex-1">
              <span className="max-sm:sr-only">Voir</span>
              <select
                ref={whose}
                aria-label="Voir le travail de"
                value={view}
                onChange={(e) => look(e.target.value)}
                className={cn(fieldBase, "h-8 cursor-pointer pr-1 sm:w-auto sm:max-w-44 max-lg:h-11 max-lg:text-base")}
              >
                <option value="">Mon travail</option>
                {team.filter((p) => !p.me).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value="equipe">Toute l&apos;équipe</option>
              </select>
            </label>
          )}
          <Button ref={toggle} type="button" size="sm" variant="outline" className="max-lg:h-11" aria-label="Ajouter une tâche" onClick={() => ask()}><Plus aria-hidden />Tâche</Button>
        </div>
      </header>

      {now.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">{view === "equipe" ? "Rien pour l'équipe aujourd'hui." : person ? `Rien pour ${person.name} aujourd'hui.` : "Rien à faire aujourd'hui."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {now.map((i) => <Row key={i.key} item={i} onDone={done} onOpen={(t) => ask(t)} />)}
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
      <Later label="Demain" items={keep(tomorrow)} onDone={done} onOpen={(t) => ask(t)} />
      <Later label="Plus tard" items={keep(later)} onDone={done} onOpen={(t) => ask(t)} />
      {othersLate > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line pt-3 text-sm max-lg:pt-1">
          <span><span className="text-destructive">{othersLate} tâche{othersLate > 1 ? "s" : ""} en retard</span> chez les autres</span>
          <button type="button" onClick={() => { look("equipe"); whose.current?.focus(); }} className="cursor-pointer rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11">Voir toute l&apos;équipe</button>
        </div>
      )}
      {dialog && (
        <TaskDialog
          key={dialog.n}
          open={open}
          onClose={() => setOpen(false)}
          finalFocus={() => (back.current?.isConnected ? back.current : (toggle.current ?? true))}
          task={dialog.task}
          team={team}
          forWhom={person?.id}
        />
      )}
    </section>
  );
}

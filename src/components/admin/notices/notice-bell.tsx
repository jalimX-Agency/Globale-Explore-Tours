"use client";

import Link from "next/link";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Bell } from "lucide-react";
import { daysUntil, noticeHref, type Notice, type NoticeList } from "@/lib/crm-types";
import { fetchNotices, readNotices } from "@/app/admin/(crm)/crm/messages-actions";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { EmailChoicesForm } from "./email-choices";

type Props = { notices: Promise<NoticeList | null>; mailbox: string | null; admin: boolean; compact?: boolean; className?: string };

const FRESH = 60_000;

const group = (n: Notice) => {
  const days = daysUntil(n.at);
  return days >= 0 ? "Aujourd'hui" : days === -1 ? "Hier" : "Plus tôt";
};
const time = (n: Notice) => {
  const shown = new Date(n.at).toLocaleString("fr-FR", { timeZone: "Europe/Paris", ...(daysUntil(n.at) >= -1 ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "long" }) });
  return shown === "00:00" ? "Dans la journée" : shown; // a task has a day, not an hour
};

function Face({ unread, ...props }: { unread: number } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={unread ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"}
      {...props}
      className={cn("relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-white/75 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white aria-expanded:bg-white/10 aria-expanded:text-white lg:size-9", props.className)}
    >
      <Bell className="size-5" strokeWidth={1.5} aria-hidden />
      {unread > 0 && (
        <span aria-hidden className="absolute top-0.5 right-0 min-w-[18px] rounded-full bg-brand-accent-dark px-1 text-center text-[11px] leading-[18px] font-semibold text-white tabular-nums lg:-top-0.5 lg:-right-1">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

/** The bell. Its list arrives after the page, and is asked for again when it is opened or when the tab comes back. */
export function NoticeBell(props: Props) {
  return <Suspense fallback={<Face unread={0} disabled className={props.className} />}><Live {...props} /></Suspense>;
}

function Live({ notices, mailbox, admin, compact, className }: Props) {
  const sent = use(notices);
  const [local, setLocal] = useState<{ of: typeof notices; list: NoticeList } | null>(null);
  // A page refreshed after a change brings a newer list than the one asked for here.
  const list = local?.of === notices ? local.list : sent;
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const face = useRef<HTMLButtonElement>(null);
  const asked = useRef(0);

  const ask = useRef<(work: () => Promise<NoticeList | null>) => Promise<void>>(async () => {});
  useEffect(() => {
    ask.current = async (work) => {
      asked.current = Date.now();
      let next: NoticeList | null = null;
      try {
        next = await work();
      } catch (e) {
        unstable_rethrow(e);
      }
      setFailed(!next);
      if (next) setLocal({ of: notices, list: next });
    };
  }, [notices]);

  useEffect(() => {
    asked.current = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible" || !face.current?.offsetParent || Date.now() - asked.current < FRESH) return;
      void ask.current(fetchNotices);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  const items = list?.data ?? [];
  const groups = [...new Set(items.map(group))];
  const unread = list?.unread ?? 0;

  function show() {
    setOpen(true);
    void ask.current(fetchNotices);
  }

  /** Read at once on screen; the CRM keeps it. */
  function read(keys?: string[]) {
    if (!list) return;
    const hit = (n: Notice) => !n.read && (!keys || keys.includes(n.key));
    const n = keys ? items.filter(hit).length : unread;
    if (n === 0) return;
    setLocal({ of: notices, list: { ...list, unread: unread - n, data: items.map((i) => (hit(i) ? { ...i, read: true } : i)) } });
    void ask.current(() => readNotices(keys));
  }

  function follow(n: Notice) {
    setOpen(false);
    read([n.key]);
  }

  return (
    <>
      <Face ref={face} unread={unread} aria-expanded={open} onClick={show} className={className} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          finalFocus={face}
          className={cn(
            "flex flex-col gap-0 p-0 max-lg:inset-0 max-lg:h-dvh max-lg:max-w-none max-lg:translate-0 max-lg:rounded-none max-lg:border-0",
            "lg:top-2 lg:max-h-[calc(100dvh-1rem)] lg:max-w-md lg:translate-0",
            compact ? "lg:left-[4.5rem]" : "lg:left-[15.5rem]",
          )}
        >
          <div className="flex min-h-14 items-center gap-3 border-b border-line py-2 pr-14 pl-4">
            <DialogTitle>Notifications</DialogTitle>
            {unread > 0 && <Button variant="ghost" size="sm" className="ml-auto max-lg:h-11" onClick={() => read()}>Tout marquer lu</Button>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {failed && <p role="alert" className="border-b border-line px-4 py-3 text-[13px] text-destructive">Le CRM ne répond pas : cette liste n&apos;est peut-être plus à jour.</p>}
            {items.length === 0 && !failed && <p className="px-4 py-10 text-center text-muted-foreground">{list ? "Rien de nouveau, et rien en retard." : "Chargement…"}</p>}
            {groups.map((g) => (
              <section key={g} aria-label={g}>
                <h3 className="eyebrow bg-sunken px-4 py-1.5">{g}</h3>
                <ul className="divide-y divide-line">
                  {items.filter((n) => group(n) === g).map((n) => {
                    const text = (
                      <>
                        <span className={cn("block leading-snug", n.read ? "font-medium" : "font-semibold")}>{n.title}{!n.read && <span className="sr-only"> (non lue)</span>}</span>
                        <span className="mt-0.5 block text-[13px] break-words text-muted-foreground">{n.detail}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">{time(n)}</span>
                      </>
                    );
                    return (
                      <li key={n.key} className="relative flex items-center gap-3 py-2.5 pr-4 pl-7 has-[a[data-row]:hover]:bg-sunken/60">
                        {!n.read && <span aria-hidden className="absolute top-4 left-3 size-2 rounded-full bg-brand-accent" />}
                        {n.target
                          ? <Link data-row href={noticeHref(n.target)} onClick={() => follow(n)} className="min-w-0 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">{text}</Link>
                          : <div className="min-w-0 flex-1">{text}</div>}
                        {n.action && n.target && (
                          <Link href={noticeHref(n.target, true)} onClick={() => follow(n)} aria-label={`${n.action} : ${n.detail.split(" · ")[0]}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-lg:h-11")}>
                            {n.action}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="border-t border-line p-2 max-lg:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <Button variant="ghost" className="w-full max-lg:h-11" disabled={!list} onClick={() => { setOpen(false); setChoosing(true); }}>Ce que je reçois par email</Button>
          </div>
        </DialogContent>
      </Dialog>
      {list && (
        <Dialog open={choosing} onOpenChange={setChoosing}>
          <DialogContent finalFocus={face} className={cn(phoneSheet, "sm:max-w-md")}>
            <DialogTitle className="pr-10">Ce que je reçois par email</DialogTitle>
            <EmailChoicesForm initial={list.choices} mailbox={mailbox} admin={admin} onChange={(choices) => setLocal({ of: notices, list: { ...list, choices } })} />
            <DialogFooter><Button onClick={() => setChoosing(false)}>Terminé</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

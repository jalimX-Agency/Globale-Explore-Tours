"use client";

import Link from "next/link";
import { Banknote, Check, FileText, FolderOpen, Mail, Pencil, Phone, Plus, Send } from "lucide-react";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { cn } from "@/lib/utils";
import { useRecord } from "./context";
import { LATER, type Action, type Voyage } from "./steps";

const ICON = { call: Phone, write: Send, open: FolderOpen, quote: FileText, version: FileText, accept: Check, note: Pencil };

export function ActButton({ action: { label, act }, variant = "outline", className }: { action: Action; variant?: "accent" | "outline"; className?: string }) {
  const { c, perform, preparing } = useRecord();
  const Icon = act.do === "write" && act.template === "libre" ? Mail : act.do === "open" && act.href.includes("/devis/") ? Pencil : act.do === "open" && act.href.includes("paiement") ? Banknote : ICON[act.do];
  const look = cn("max-lg:h-11 max-sm:px-3 max-sm:tracking-[0.05em]", className);
  if (act.do === "open") return <Link href={act.href} className={cn(buttonVariants({ variant }), look)}><Icon aria-hidden />{label}</Link>;
  if (act.do === "call") return <a href={`tel:${c.phone}`} onClick={() => perform(act)} className={cn(buttonVariants({ variant }), look)}><Icon aria-hidden />{label}</a>;
  const busy = act.do === "quote" && preparing === act.request;
  return <Button variant={variant} className={look} disabled={busy} onClick={() => perform(act)}><Icon aria-hidden />{busy ? "Préparation…" : label}</Button>;
}

/** The first thing on the record: what to do now, why, and the button that does it. */
export function NowCard({ active, empty, headingRef, onGo }: {
  active: Voyage[];
  /** No trip at all, not even an old one. */
  empty: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onGo: (key: string) => void;
}) {
  const { ask } = useRecord();
  const [first, ...rest] = active;
  const step = first?.step;
  const today = !!step && step.rank < LATER;
  const also = rest.filter((v) => v.step && v.step.rank < 1000);

  return (
    <section aria-labelledby="a-faire" className="rounded-xl border border-line-strong bg-card p-4 sm:p-5">
      <div className="grid items-center gap-x-6 gap-y-3.5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="eyebrow">{today ? "À faire maintenant" : "Prochaine étape"}</p>
          <h2 id="a-faire" ref={headingRef} tabIndex={-1} className={cn("mt-1 text-[19px] leading-tight font-semibold text-balance outline-none sm:text-[21px]", step?.late && "text-destructive")}>
            {step ? step.title : empty ? "Quel voyage veut ce client ?" : "Aucun voyage en cours"}
          </h2>
          <p className="mt-1 text-sm text-pretty text-muted-foreground tabular-nums">
            {step ? step.detail : empty ? "Ajoutez sa destination, ou préparez directement un devis." : "Un nouveau projet ? Ajoutez-le ici."}
          </p>
        </div>
        {step ? (
          <div className={cn("flex flex-wrap gap-2 max-lg:[&>*]:flex-1", today && !step.other && "max-lg:hidden")}>
            {step.other && <ActButton action={step.other} />}
            {/* On a phone the main button is at the bottom of the screen, within reach of the thumb. */}
            {step.main && <ActButton action={step.main} variant={today ? "accent" : "outline"} className={today ? "max-lg:hidden" : undefined} />}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 max-sm:[&>*]:w-full">
            <Button variant="outline" className="max-lg:h-11" onClick={() => ask({ kind: "quote" })}><FileText aria-hidden />Préparer un devis</Button>
            <Button variant="accent" className="max-lg:h-11" onClick={() => ask({ kind: "voyage" })}><Plus aria-hidden />Nouveau voyage</Button>
          </div>
        )}
      </div>
      {also.length > 0 && (
        <ul className="mt-3.5 border-t border-line pt-2 text-[13px]">
          {also.map((v) => (
            <li key={v.key}>
              <button type="button" onClick={() => onGo(v.key)} className="group flex w-full cursor-pointer flex-wrap items-baseline gap-x-2.5 rounded-sm py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:min-h-11 max-lg:content-center">
                <span className={cn("font-semibold underline-offset-4 group-hover:underline", v.step!.late && "text-destructive")}>{v.step!.title}</span>
                <span className="text-muted-foreground">{v.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

"use client";

import { useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { advanceCopy, beginReturn, continueReturn, startCopy, tryCopy, type Answer } from "@/app/admin/(dashboard)/reglages/sauvegardes/actions";
import type { Copy } from "@/lib/backup";
import { Problem } from "../crm/quote/quote-parts";

type Job = { title: string; text: string; steps: string[]; at: number; error?: string; note?: string };
type Progress = (at: number, note?: string) => void;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function need<T>(answer: Answer<T>): T {
  if (!answer.ok) throw new Error(answer.error ?? "Le CRM a refusé.");
  return answer.data as T;
}

const COPY_STEPS = ["Données du CRM", "Documents des clients", "Relecture de la copie"];
const AT = { donnees: 0, documents: 1, relecture: 2 };

async function copy(progress: Progress, hasCopies: boolean) {
  let c: Copy = need(await startCopy());
  let tries = 0;
  while (c.state === "en_cours") {
    if (c.attempts > tries) await wait(3000); // it failed once: leave the storage a moment
    tries = c.attempts;
    c = need(await advanceCopy(c.id));
    progress(AT[c.step], tries < c.attempts ? "L'espace de stockage tarde. Nouvel essai." : undefined);
    if (c.state === "en_cours") await wait(300);
  }
  if (c.state === "echouee") throw new Error(`${c.error ?? "La copie n'a pas abouti."}${hasCopies ? " Vos anciennes copies sont intactes." : ""} Réessayez dans un moment.`);
}

/** Long jobs: the window says where they are, and closes by itself or with what went wrong. */
export function useJob(hasCopies: boolean) {
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const busy = useRef(false);

  async function run(what: Omit<Job, "at">, work: (progress: Progress) => Promise<void>, done: () => void) {
    if (busy.current) return;
    busy.current = true;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", leave);
    setJob({ ...what, at: 0 });
    try {
      await work((at, note) => setJob((j) => j && { ...j, at, note }));
      setJob(null);
      done();
    } catch (e) {
      unstable_rethrow(e);
      const mine = e instanceof Error && !("digest" in e) && !(e instanceof TypeError);
      setJob((j) => j && { ...j, error: mine ? e.message : "La connexion s'est coupée. Rechargez la page pour voir où en est le CRM." });
    } finally {
      busy.current = false;
      window.removeEventListener("beforeunload", leave);
      router.refresh();
    }
  }

  const window_ = job && (
    <Dialog open onOpenChange={(o) => !o && job.error && setJob(null)}>
      <DialogContent showCloseButton={false} className={cn(phoneSheet, TOUCH, "sm:max-w-md")}>
        <div>
          <DialogTitle>{job.error ? "Ce n'est pas passé" : job.title}</DialogTitle>
          {!job.error && <p className="mt-1.5 text-[13px] text-muted-foreground">{job.text}</p>}
        </div>
        {job.error ? <Problem>{job.error}</Problem> : (
          <ul role="status" className="space-y-3 pb-1">
            {job.steps.map((s, i) => (
              <li key={i} aria-current={i === job.at ? "step" : undefined} className={cn("flex items-center gap-3", i > job.at && "text-muted-foreground", i === job.at && "font-medium")}>
                {i < job.at
                  ? <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--color-status-success-soft)] text-[var(--color-status-success-text)]"><Check className="size-3" aria-hidden /></span>
                  : <span aria-hidden className={cn("size-5 shrink-0 rounded-full border-2 border-line-strong", i === job.at && "animate-spin border-foreground border-t-transparent motion-reduce:animate-none")} />}
                <span>{s}{i === job.at && job.note && <span className="block text-[13px] font-normal text-muted-foreground">{job.note}</span>}</span>
              </li>
            ))}
          </ul>
        )}
        {job.error && <DialogFooter><Button autoFocus variant="outline" onClick={() => setJob(null)}>Fermer</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
  );

  return {
    window: window_,
    copy: (done: () => void) => run({ title: "Copie en cours", text: "Le CRM reste ouvert à toute l'équipe.", steps: COPY_STEPS }, (progress) => copy(progress, hasCopies), done),
    trial: (copies: { id: number; name: string }[], done: (failed: string[]) => void) => {
      const failed: string[] = [];
      return run({ title: "Essai en cours", text: "Chaque copie est remise en place à part, puis comparée. Le CRM ne bouge pas.", steps: copies.map((c) => c.name) }, async (progress) => {
        for (const [i, c] of copies.entries()) {
          progress(i);
          if (!need(await tryCopy(c.id)).ok) failed.push(c.name);
        }
      }, () => done(failed));
    },
    /** Resolves with what stops it before anything starts, such as a wrong password. */
    goBack: async (id: number, password: string, without: number[], done: () => void): Promise<Answer<unknown>> => {
      const begun = await beginReturn(id, password, without);
      if (!begun.ok) return begun;
      // Not awaited: the form closes, and this window takes over.
      void run({ title: "Retour en cours", text: "Ne fermez pas cette page. Les demandes du site attendent et arriveront ensuite.", steps: ["Équipe déconnectée", "Copie de maintenant", "Documents remis en place", "Données remises en place et vérifiées"] }, async (progress) => {
        progress(1);
        for (;;) {
          const { step, left } = need(await continueReturn());
          if (step === "done") return;
          if (step === "documents") progress(2, left ? `Encore ${left}` : undefined);
          await wait(300);
        }
      }, done);
      return { ok: true };
    },
  };
}

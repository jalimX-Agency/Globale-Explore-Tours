"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import type { Report, ReportSheet } from "@/lib/crm-types";
import { periodLabel, type Period } from "@/lib/report";
import { count } from "@/lib/trip";
import { TOUCH } from "@/components/admin/editor/touch";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { cn } from "@/lib/utils";
import { Problem } from "../quote/quote-parts";
import { Choice } from "../record/form-dialog";

const FORMATS = [{ value: "xlsx", label: "Excel" }, { value: "csv", label: "CSV" }] as const;
type Format = (typeof FORMATS)[number]["value"];

const HOLDS: Record<ReportSheet, string> = {
  ventes: "Un voyage par ligne : client, destination, prix, payé, reste, apporteur, agence",
  paiements: "Date, client, dossier, montant, moyen de paiement ; les remboursements en négatif",
  commissions: "Apporteur, dossier, montant dû et déjà versé",
  demandes: "Date, client, destination, source, étape, motif de perte",
};

/** Excel takes several subjects, a CSV only one. The window stays open until the file is really there. */
export function ExportDialog({ report, period, onClose }: { report: Report; period: Period; onClose: () => void }) {
  const full = report.exports.filter((s) => s.count > 0).map((s) => s.key);
  const only = report.exports.length === 1;
  const [format, setFormat] = useState<Format>("xlsx");
  const [many, setMany] = useState<ReportSheet[]>(full);
  const [one, setOne] = useState<ReportSheet | undefined>(full[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const csv = format === "csv";
  const chosen = csv ? (one ? [one] : []) : report.exports.map((s) => s.key).filter((k) => many.includes(k));

  function close() {
    stop.current?.abort();
    onClose();
  }

  async function download(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (chosen.length === 0) return setError("Choisissez au moins un sujet.");
    setError(null);
    setBusy(true);
    stop.current = new AbortController();
    try {
      const q = new URLSearchParams({ from: period.from, to: period.to, ...(period.month ? { month: period.month } : {}), format, sheets: chosen.join(",") });
      const res = await fetch(`/admin/crm/rapports/export?${q}`, { signal: stop.current.signal });
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      // An expired session answers with the login page: that is not the file.
      if (!res.ok || !name) throw new Error(!res.ok && res.headers.get("content-type")?.startsWith("text/plain") ? await res.text() : "");
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success(`${name} téléchargé`);
      onClose();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setBusy(false);
      setError((err instanceof Error && !(err instanceof TypeError) && err.message) || "Le fichier n'est pas arrivé. Réessayez, ou rechargez la page.");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className={cn(phoneSheet, TOUCH, "max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-lg")}>
        <form noValidate onSubmit={download} className="grid gap-4">
          <div className="space-y-1.5 pr-10">
            <DialogTitle>Exporter</DialogTitle>
            <DialogDescription>Période : {periodLabel(period)}</DialogDescription>
          </div>
          {full.length === 0 ? <p className="py-3">Rien à exporter sur cette période. Fermez, puis choisissez d&apos;autres dates.</p> : (
            <>
              <Choice legend="Format" name="format" options={FORMATS} value={format} onChange={(f) => { setFormat(f); setError(null); }}
                hint={only ? undefined : csv ? "Un seul sujet par fichier, pour un logiciel comptable par exemple." : "Un seul fichier, une feuille par sujet."} />
              <fieldset>
                <legend className="mb-1 text-[13px] font-medium">{only ? "Contenu" : "Que faut-il y mettre ?"}</legend>
                <ul>
                  {report.exports.map((s) => (
                    <li key={s.key} className="border-line not-first:border-t">
                      <label className={cn("flex items-start gap-3 py-2.5", s.count ? !only && "cursor-pointer" : "text-muted-foreground")}>
                        {!only && (
                          <input
                            type={csv ? "radio" : "checkbox"}
                            name="sheet"
                            disabled={!s.count}
                            checked={csv ? one === s.key : many.includes(s.key)}
                            onChange={() => { setError(null); if (csv) setOne(s.key); else setMany(many.includes(s.key) ? many.filter((k) => k !== s.key) : [...many, s.key]); }}
                            className="mt-0.5 size-[18px] shrink-0 accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2"
                          />
                        )}
                        <span className="min-w-0">
                          <b className="font-semibold">{s.name}</b> · {s.count ? count(s.count, "ligne") : "rien sur cette période"}
                          <span className="block text-[13px] text-muted-foreground">{only ? "Date, client, destination, source, étape. Sans montants." : HOLDS[s.key]}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
              <p className="text-[13px] text-pretty text-muted-foreground">L&apos;export est noté dans l&apos;historique avec votre nom : il contient des données de clients.</p>
            </>
          )}
          <Problem>{error}</Problem>
          <DialogFooter className="max-sm:flex-row max-sm:[&>button]:flex-1">
            <Button type="button" variant="outline" onClick={close}>{full.length ? "Annuler" : "Fermer"}</Button>
            {full.length > 0 && <Button type="submit" disabled={busy}>{busy ? "Préparation…" : "Télécharger"}</Button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

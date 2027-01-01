"use client";

import { useId, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { CrmTask, TeamMember } from "@/lib/crm-types";
import { setTaskDone } from "@/app/admin/(crm)/crm/actions";
import { deleteTask, saveTask } from "@/app/admin/(crm)/crm/work-actions";
import { Button } from "@/components/admin/ui/button";
import { fieldBase } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { FormDialog, type DialogProps } from "../record/form-dialog";
import { ClientInput, type Picked } from "./client-input";

export const todayInParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }) : "");

type Key = "title" | "contact_id";

/** A task to add or to correct. `team` is only given to administrators: nobody else hands out work. */
export function TaskDialog({ task, client, team, forWhom, ...props }: DialogProps & {
  task?: CrmTask;
  /** The record it is opened from. */
  client?: Picked;
  team?: TeamMember[];
  /** Whose work is on screen: the likely person for a new task. */
  forWhom?: number;
}) {
  const id = useId();
  const me = team?.find((p) => p.me)?.id;
  const [first] = useState(() => {
    const picked = task ? (task.contact ?? null) : (client ?? null);
    return { title: task?.title ?? "", due: task ? dayOf(task.due_at) : todayInParis(), owner: task?.owner_id ?? forWhom ?? me ?? 0, text: picked?.name ?? "", picked: picked as Picked };
  });
  const [v, setV] = useState(first);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [removing, setRemoving] = useState(false);
  const other = team?.find((p) => p.id === v.owner && !p.me);

  const wrong = (k: Key) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${id}-${k}` : undefined });
  const said = (k: Key) => errors[k] && <span id={`${id}-${k}`} role="alert" className="text-[13px] text-destructive">{errors[k]}</span>;

  function check() {
    const e: typeof errors = {};
    if (!v.title.trim()) e.title = "Écrivez ce qu'il y a à faire.";
    if (v.text.trim() && !v.picked) e.contact_id = "Choisissez un client de la liste, ou laissez vide.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function save() {
    const res = await saveTask(task?.id ?? null, { title: v.title.trim(), due_at: v.due || null, ...(team ? { owner_id: v.owner } : {}), contact_id: v.picked?.id ?? null });
    if (res.field === "title" || res.field === "contact_id") {
      setErrors({ [res.field]: res.error });
      return { error: "" };
    }
    return res;
  }

  async function remove() {
    if (!task || removing) return;
    setRemoving(true);
    try {
      const res = await deleteTask(task.id);
      if (!res.ok) return void toast.error(res.error ?? "La tâche n'a pas été supprimée.");
      props.onClose();
      toast.success("Tâche supprimée.", {
        action: { label: "Annuler", onClick: () => void setTaskDone(task.id, false).then((r) => { if (!r.ok) toast.error(r.error ?? "La tâche n'est pas revenue."); }, () => toast.error("Le CRM n'a pas répondu. Réessayez.")) },
      });
    } catch (e) {
      unstable_rethrow(e);
      toast.error("Le CRM n'a pas répondu. Réessayez.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <FormDialog
      {...props}
      title={task ? "Modifier la tâche" : "Nouvelle tâche"}
      submit={task ? "Enregistrer" : "Ajouter"}
      dirty={v.title.trim() !== first.title || v.due !== first.due || v.owner !== first.owner || v.text.trim() !== first.text}
      check={check}
      save={save}
      onSaved={() => {
        toast.success(other && other.id !== task?.owner_id ? `C'est noté. ${other.name} le verra dans sa cloche.` : task ? "Tâche modifiée." : "Tâche ajoutée.");
        props.onClose();
      }}
      aside={task?.deletable && <Button type="button" variant="outline" className="text-destructive sm:mr-auto" disabled={removing} onClick={remove}>{removing ? "Suppression…" : "Supprimer"}</Button>}
    >
      <Label text="À faire">
        <Input autoFocus={!task} value={v.title} maxLength={255} autoComplete="off" placeholder="Ex. Envoyer les horaires de vol" onChange={(e) => { setV({ ...v, title: e.target.value }); setErrors({ ...errors, title: undefined }); }} {...wrong("title")} />
        {said("title")}
      </Label>
      <div className={cn("grid items-start gap-3", team && "grid-cols-2")}>
        <Label text="Pour le">
          <Input type="date" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} />
        </Label>
        {team && (
          <Label text="Pour qui">
            <select value={v.owner} onChange={(e) => { setV({ ...v, owner: Number(e.target.value) }); setErrors({ ...errors, contact_id: undefined }); }} className={cn(fieldBase, "h-9 max-lg:h-11 max-lg:text-base")}>
              {!team.some((p) => p.id === v.owner) && <option value={v.owner}>{task?.owner ?? "Choisir"}</option>}
              {team.map((p) => <option key={p.id} value={p.id}>{p.me ? "Moi" : p.name}</option>)}
            </select>
          </Label>
        )}
      </div>
      <Label text="Client, si besoin">
        <ClientInput text={v.text} picked={v.picked} onChange={(text, picked) => { setV((x) => ({ ...x, text, picked })); setErrors((e) => ({ ...e, contact_id: undefined })); }} {...wrong("contact_id")} />
        {said("contact_id")}
      </Label>
      {task?.by && <p className="text-[13px] text-muted-foreground">Demandé par {task.by}.</p>}
    </FormDialog>
  );
}

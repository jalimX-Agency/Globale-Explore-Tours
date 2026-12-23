"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { DeleteDialog, useBulk } from "./delete-contacts";

/** Delete (or bring back) the record being looked at. Administrators only. */
export function RecordActions({ id, name, archived }: { id: number; name: string; archived: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // A removed record sends you back to the list; a restored one stays where you are.
  const { run, pending } = useBulk((action) => {
    if (action !== "restore") router.push("/admin/crm/prospects");
  });
  const act = (action: "archive" | "delete" | "restore") => run([id], action);

  return (
    <div className="flex flex-wrap gap-2">
      {archived && <Button size="sm" variant="outline" disabled={pending} onClick={() => act("restore")}>Restaurer</Button>}
      <Button size="sm" variant="ghost" disabled={pending} className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setOpen(true)}>
        <Trash2 className="size-3.5" aria-hidden />
        {archived ? "Supprimer définitivement" : "Supprimer"}
      </Button>
      <DeleteDialog open={open} onOpenChange={setOpen} people={[{ id, name }]} archived={archived} onConfirm={act} />
    </div>
  );
}

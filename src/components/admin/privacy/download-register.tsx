"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { download } from "@/lib/upload";
import { Button } from "@/components/admin/ui/button";

export function DownloadButton({ href }: { href: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="outline" className="max-lg:h-11" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        await download([href]);
        toast.success("Registre téléchargé (PDF).");
      } catch {
        toast.error("Le registre n'a pas pu être préparé. Réessayez.");
      } finally {
        setBusy(false);
      }
    }}>
      <Download aria-hidden />{busy ? "Préparation…" : "Télécharger le registre"}
    </Button>
  );
}

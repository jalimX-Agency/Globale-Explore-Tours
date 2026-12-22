"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { phoneSheet } from "@/components/admin/ui/sheet-class";
import { DiscardDialog } from "@/components/admin/confirm-dialog";
import { PageHeader } from "@/components/admin/page-header";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { TestimonialsTable, type TestimonialRow } from "./testimonials-table";
import { TestimonialForm } from "./testimonial-form";
import type { TestimonialFormValues } from "./schema";
import { cn } from "@/lib/utils";

const emptyValues: TestimonialFormValues = {
  quote: "",
  author: "",
  location: "",
  rating: 5,
  source: "website",
  order: 0,
};

export function TestimonialsPageClient({ data }: { data: TestimonialRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<TestimonialRow | "new" | null>(null);

  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);

  function close() {
    setEditing(null);
    setDirty(false);
    setLeaving(false);
  }

  function onSaved() {
    close();
    router.refresh();
  }

  const defaultValues: TestimonialFormValues =
    editing && editing !== "new"
      ? {
          quote: editing.quote,
          author: editing.author,
          location: editing.location,
          rating: editing.rating,
          source: editing.source === "tripadvisor" || editing.source === "google" ? editing.source : "website",
          order: editing.order,
        }
      : emptyValues;

  return (
    <div className="space-y-6">
      <AdminBreadcrumb items={[{ label: "Site web public", href: "/admin/site" }, { label: "Témoignages" }]} />
      <PageHeader
        title="Témoignages"
        description={`${data.length} témoignage${data.length > 1 ? "s" : ""}`}
        action={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-3.5" />
            Nouveau témoignage
          </Button>
        }
      />
      <TestimonialsTable data={data} onRowClick={(row) => setEditing(row)} />

      <Dialog open={editing !== null} onOpenChange={(open) => !open && (dirty ? setLeaving(true) : close())}>
        <DialogContent className={cn(phoneSheet, "max-h-dvh overflow-y-auto sm:max-w-lg")}>
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Nouveau témoignage" : "Modifier le témoignage"}</DialogTitle>
          </DialogHeader>
          {editing !== null && (
            <TestimonialForm
              key={editing === "new" ? "new" : editing.id}
              testimonialId={editing === "new" ? undefined : editing.id}
              defaultValues={defaultValues}
              onDirtyChange={setDirty}
              onSuccess={onSaved}
              onDeleted={onSaved}
            />
          )}
        </DialogContent>
      </Dialog>
      <DiscardDialog open={leaving} onStay={() => setLeaving(false)} onDiscard={close} />
    </div>
  );
}

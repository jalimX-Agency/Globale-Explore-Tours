"use client";

import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";
import { DialogFooter } from "@/components/admin/ui/dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { TOUCH } from "@/components/admin/editor/touch";
import { UnsavedGuard } from "@/components/admin/editor/unsaved-guard";
import { cn } from "@/lib/utils";

import { testimonialFormSchema, TESTIMONIAL_SOURCES, type TestimonialFormValues } from "./schema";
import { createTestimonial, updateTestimonial, deleteTestimonial } from "./actions";

const SOURCE_LABEL: Record<string, string> = {
  website: "Site web",
  tripadvisor: "TripAdvisor",
  google: "Google",
};

// Rendered inside a <Dialog> on the list page (see TestimonialsPageClient) — no page
// navigation happens here, so success/delete are reported back via callbacks instead of
// router.push/redirect.
export function TestimonialForm({
  testimonialId,
  defaultValues,
  onDirtyChange,
  onSuccess,
  onDeleted,
}: {
  testimonialId?: string;
  defaultValues: TestimonialFormValues;
  /** Lets the dialog ask before it closes on unsaved text. */
  onDirtyChange: (dirty: boolean) => void;
  onSuccess: () => void;
  onDeleted: () => void;
}) {
  const [pending, startTransition] = useTransition();

  const form = useForm<TestimonialFormValues>({
    resolver: zodResolver(testimonialFormSchema),
    defaultValues,
  });
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isDirty } = form.formState;
  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  function onSubmit(values: TestimonialFormValues) {
    setError(null);
    startTransition(async () => {
      try {
        if (testimonialId) {
          await updateTestimonial(testimonialId, values);
          toast.success("Modifications enregistrées");
        } else {
          await createTestimonial(values);
          toast.success("Témoignage ajouté");
        }
        onSuccess();
      } catch {
        setError("L'enregistrement n'a pas abouti. Votre texte est toujours là : réessayez.");
      }
    });
  }

  function onDelete() {
    if (!testimonialId) return;
    startTransition(async () => {
      try {
        await deleteTestimonial(testimonialId);
        toast.success("Témoignage supprimé");
        onDeleted();
      } catch {
        setRemoving(false);
        setError("La suppression n'a pas abouti. Réessayez.");
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className={cn("space-y-5", TOUCH)}>
        <FormField
          control={form.control}
          name="quote"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Témoignage <span className="text-brand-accent">*</span>
              </FormLabel>
              <FormControl>
                <Textarea {...field} rows={4} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="author"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Auteur <span className="text-brand-accent">*</span>
                </FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="location"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Lieu</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="Paris, France" />
                </FormControl>
              </FormItem>
            )}
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormField
            control={form.control}
            name="rating"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Note (1-5)</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    {...field}
                    onChange={(e) => field.onChange(e.target.valueAsNumber || 1)}
                  />
                </FormControl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="source"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Source</FormLabel>
                <Select value={field.value} onValueChange={(v) => v && field.onChange(v)} items={SOURCE_LABEL}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {TESTIMONIAL_SOURCES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {SOURCE_LABEL[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="order"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Ordre</FormLabel>
                <FormControl>
                  <Input type="number" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber || 0)} />
                </FormControl>
              </FormItem>
            )}
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[var(--color-status-danger-soft)] px-3 py-2 text-sm text-[var(--color-status-danger-text)]">
            {error}
          </p>
        )}
        <DialogFooter className="sm:justify-between">
          {testimonialId ? (
            <Button type="button" variant="destructive" disabled={pending} onClick={() => setRemoving(true)}>
              <Trash2 />
              Supprimer
            </Button>
          ) : (
            <span className="max-sm:hidden" />
          )}
          <Button type="submit" disabled={pending}>
            {pending ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </DialogFooter>
      </form>
      <UnsavedGuard dirty={isDirty} />
      <ConfirmDialog
        open={removing}
        onCancel={() => setRemoving(false)}
        onConfirm={onDelete}
        title="Supprimer définitivement ce témoignage ?"
        description="Cette action est irréversible."
        confirmLabel="Supprimer définitivement"
        pending={pending}
      />
    </Form>
  );
}

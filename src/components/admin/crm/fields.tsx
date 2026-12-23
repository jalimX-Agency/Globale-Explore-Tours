import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { fieldBase } from "@/components/admin/ui/field";
import { cn } from "@/lib/utils";

// Form pieces shared by the new-prospect form and the edit forms of the record.

export function Field({ label, name, hint, className, ...props }: { label: string; name: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium">
        {label}
        {props.required && <span className="text-destructive" aria-hidden> *</span>}
      </span>
      <Input name={name} {...props} />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function SelectField({ label, name, options, className, ...props }: { label: string; options: readonly { value: string; label: string }[] } & React.ComponentProps<"select">) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium">{label}</span>
      <select name={name} className={cn(fieldBase, "h-9 w-full")} {...props}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function NotesField({ defaultValue, className }: { defaultValue?: string; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium">Notes</span>
      <Textarea name="notes" rows={3} maxLength={5000} defaultValue={defaultValue} placeholder="Envies, contraintes, ce qui a été dit au téléphone…" />
    </label>
  );
}

/** Single choice shown as pills: fewer clicks than a dropdown for 2 to 4 options. */
export function Pills({ legend, name, options, defaultValue, className }: { legend: string; name: string; options: { value: string; label: string }[]; defaultValue?: string; className?: string }) {
  return (
    <fieldset className={className}>
      <legend className="mb-1.5 text-[13px] font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} className="peer sr-only" />
            <span className="inline-flex h-9 items-center rounded-full border border-line-strong px-3.5 text-[13px] transition-colors peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 hover:border-foreground">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export const CIVILITIES = [
  { value: "", label: "—" },
  { value: "Mme", label: "Mme" },
  { value: "M.", label: "M." },
] as const;

export const LANGUAGES = [
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
] as const;

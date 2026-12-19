"use client";

// Small building blocks of the admin editors: French and its translation side by side.
import { FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/admin/ui/form";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";

export type Translation = "en" | "es";

export const TRANSLATIONS: Record<Translation, { suffix: "En" | "Es"; label: string; name: string }> = {
  en: { suffix: "En", label: "Anglais", name: "anglais" },
  es: { suffix: "Es", label: "Espagnol", name: "espagnol" },
};

export function TextField({
  control,
  name,
  label,
  multiline = false,
  placeholder,
  required = false,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  control: any;
  name: string;
  label: string;
  multiline?: boolean;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="content-start">
          <FormLabel>
            {label}
            {required && <span className="text-brand-accent"> *</span>}
          </FormLabel>
          <FormControl>
            {multiline ? (
              <Textarea {...field} rows={4} placeholder={placeholder} />
            ) : (
              <Input {...field} placeholder={placeholder} />
            )}
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function BiField({
  control,
  name,
  label,
  lang,
  multiline = false,
  required = false,
  stacked = false,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  control: any;
  name: string;
  label: string;
  lang: Translation;
  multiline?: boolean;
  required?: boolean;
  /** One column, for the narrow edit panel. */
  stacked?: boolean;
}) {
  const t = TRANSLATIONS[lang];
  return (
    <div className={cn("grid gap-4", !stacked && "md:grid-cols-2")}>
      <TextField control={control} name={name} label={`${label} (français)`} multiline={multiline} required={required} />
      <TextField
        key={lang}
        control={control}
        name={`${name}${t.suffix}`}
        label={`${label} (${t.name})`}
        multiline={multiline}
        placeholder="À traduire"
      />
    </div>
  );
}

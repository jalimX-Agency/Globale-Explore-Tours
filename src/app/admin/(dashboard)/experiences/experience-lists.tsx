"use client";

// The repeatable parts of an experience page: best destinations, reassurance blocks, FAQ.
import { useFormContext } from "react-hook-form";
import { BiField, type Translation } from "@/components/admin/editor/fields";
import { ListEditor } from "@/components/admin/editor/list-editor";
import { MediaUploadField } from "@/components/admin/media-upload-field";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/admin/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";

export function BestDestinationsEditor({
  lang,
  hrefOptions,
}: {
  lang: Translation;
  hrefOptions: { value: string; label: string }[];
}) {
  const { control } = useFormContext();
  return (
    <ListEditor
      name="bestDestinations"
      noun="Destination"
      emptyText="Aucune destination mise en avant. Ajoutez la première."
      addLabel="Ajouter une destination"
      newItem={() => ({
        title: "",
        titleEn: "",
        titleEs: "",
        description: "",
        descriptionEn: "",
        descriptionEs: "",
        image: "",
        ctaHref: "",
      })}
      describe={(d) => ({ name: d.title.trim() || "Nom à renseigner", detail: d.description, keys: ["title", "description"] })}
    >
      {(path) => (
        <>
          <BiField control={control} name={`${path}.title`} label="Nom de la destination" lang={lang} stacked />
          <BiField control={control} name={`${path}.description`} label="Description" lang={lang} multiline stacked />
          <MediaUploadField control={control} name={`${path}.image`} label="Image" folder="experience-types" />
          <FormField
            control={control}
            name={`${path}.ctaHref`}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Destination liée</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v ?? "")}
                  items={Object.fromEntries(hrefOptions.map((o) => [o.value, o.label]))}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choisir une destination..." />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {hrefOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
        </>
      )}
    </ListEditor>
  );
}

export function ReassuranceEditor({ lang }: { lang: Translation }) {
  const { control } = useFormContext();
  return (
    <ListEditor
      name="reassurance"
      noun="Bloc"
      emptyText="Aucun bloc de réassurance. Ajoutez le premier."
      addLabel="Ajouter un bloc"
      newItem={() => ({ title: "", titleEn: "", titleEs: "", description: "", descriptionEn: "", descriptionEs: "" })}
      describe={(r) => ({ name: r.title.trim() || "Titre à renseigner", detail: r.description, keys: ["title", "description"] })}
    >
      {(path) => (
        <>
          <BiField control={control} name={`${path}.title`} label="Titre" lang={lang} stacked />
          <BiField control={control} name={`${path}.description`} label="Texte" lang={lang} multiline stacked />
        </>
      )}
    </ListEditor>
  );
}

export function ExperienceFaqEditor({ lang }: { lang: Translation }) {
  const { control } = useFormContext();
  return (
    <ListEditor
      name="faqs"
      noun="Question"
      emptyText="Aucune question. Ajoutez la première."
      addLabel="Ajouter une question"
      newItem={() => ({ question: "", questionEn: "", questionEs: "", answer: "", answerEn: "", answerEs: "" })}
      describe={(f) => ({ name: f.question.trim() || "Question à renseigner", detail: f.answer, keys: ["question", "answer"] })}
    >
      {(path) => (
        <>
          <BiField control={control} name={`${path}.question`} label="Question" lang={lang} stacked />
          <BiField control={control} name={`${path}.answer`} label="Réponse" lang={lang} multiline stacked />
        </>
      )}
    </ListEditor>
  );
}

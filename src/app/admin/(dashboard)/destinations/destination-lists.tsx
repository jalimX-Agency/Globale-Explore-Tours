"use client";

// The repeatable parts of a destination page (content blocks, team, FAQ), each edited as a
// list with the selected item's fields beside it.
import { useFormContext } from "react-hook-form";
import { BiField, TextField, type Translation } from "@/components/admin/editor/fields";
import { ListEditor } from "@/components/admin/editor/list-editor";
import { MediaUploadField } from "@/components/admin/media-upload-field";
import type { DestinationFormValues } from "./schema";

export type BlockName = "seeAndDoBlocks" | "bestOfBlocks" | "clientLovedBlocks";

const SECTION: Record<BlockName, "seeAndDo" | "bestOf" | "clientLoved"> = {
  seeAndDoBlocks: "seeAndDo",
  bestOfBlocks: "bestOf",
  clientLovedBlocks: "clientLoved",
};

export function BlocksEditor({ name, lang }: { name: BlockName; lang: Translation }) {
  const { control } = useFormContext<DestinationFormValues>();
  return (
    <ListEditor
      key={name}
      name={name}
      noun="Élément"
      emptyText="Aucun élément dans ce bloc. Ajoutez le premier pour l'afficher sur la page."
      addLabel="Ajouter un élément"
      newItem={() => ({
        section: SECTION[name],
        title: "",
        titleEn: "",
        titleEs: "",
        description: "",
        descriptionEn: "",
        descriptionEs: "",
        image: "",
        ctaLabel: "",
        ctaLabelEn: "",
        ctaLabelEs: "",
        ctaHref: "",
      })}
      describe={(item) => ({
        name: item.title.trim() || "Titre à renseigner",
        detail: item.description,
        keys: ["title", "description"],
      })}
    >
      {(path) => (
        <>
          <BiField control={control} name={`${path}.title`} label="Titre" lang={lang} stacked />
          <BiField control={control} name={`${path}.description`} label="Description" lang={lang} multiline stacked />
          <MediaUploadField control={control} name={`${path}.image`} label="Image" folder="content-blocks" />
        </>
      )}
    </ListEditor>
  );
}

export function TeamEditor({ lang }: { lang: Translation }) {
  const { control } = useFormContext<DestinationFormValues>();
  return (
    <ListEditor
      name="teamMembers"
      noun="Membre"
      emptyText="Aucun membre dans l'équipe. Ajoutez le premier."
      addLabel="Ajouter un membre"
      newItem={() => ({ name: "", role: "", roleEn: "", roleEs: "", photo: "" })}
      describe={(m) => ({ name: m.name.trim() || "Nom à renseigner", detail: m.role, keys: ["role"] })}
    >
      {(path) => (
        <>
          <TextField control={control} name={`${path}.name`} label="Nom" required />
          <BiField control={control} name={`${path}.role`} label="Poste" lang={lang} stacked />
          <MediaUploadField control={control} name={`${path}.photo`} label="Photo" folder="team" />
        </>
      )}
    </ListEditor>
  );
}

export function FaqEditor({ lang }: { lang: Translation }) {
  const { control } = useFormContext<DestinationFormValues>();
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

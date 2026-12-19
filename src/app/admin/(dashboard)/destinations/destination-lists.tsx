"use client";

// The repeatable parts of a destination page (content blocks, team, FAQ), each edited as a
// list with the selected item's fields beside it.
import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { BiField, TextField, type Translation } from "@/components/admin/editor/fields";
import { AddButton, Chips, Empty, Panel, Row, Split, moved, useRevision } from "@/components/admin/editor/list";
import { MediaUploadField } from "@/components/admin/media-upload-field";
import type { DestinationFormValues } from "./schema";

export type BlockName = "seeAndDoBlocks" | "bestOfBlocks" | "clientLovedBlocks";
type ListName = BlockName | "teamMembers" | "faqs";

function ListEditor<N extends ListName>({
  name,
  noun,
  emptyText,
  addLabel,
  newItem,
  describe,
  children,
}: {
  name: N;
  noun: string;
  emptyText: string;
  addLabel: string;
  newItem: () => DestinationFormValues[N][number];
  describe: (item: DestinationFormValues[N][number]) => { name: string; detail: string; keys: string[] };
  children: (path: `${N}.${number}`) => React.ReactNode;
}) {
  const { control, setValue } = useFormContext<DestinationFormValues>();
  const items = useWatch({ control, name }) as DestinationFormValues[N][number][];
  const [selected, setSelected] = useState(0);
  const [revision, bump] = useRevision();

  const commit = (next: DestinationFormValues[N][number][], select: number) => {
    setValue(name, next as never, { shouldDirty: true });
    setSelected(select);
    bump();
  };

  return (
    <Split
      list={
        <>
          {items.length === 0 && <Empty>{emptyText}</Empty>}
          <ul>
            {items.map((item, i) => {
              const row = describe(item);
              return (
                <Row
                  key={i}
                  number={i + 1}
                  name={row.name}
                  detail={row.detail}
                  selected={selected === i}
                  onSelect={() => setSelected(i)}
                  chips={<Chips row={item} keys={row.keys} />}
                />
              );
            })}
          </ul>
          <div className="border-t border-line p-4">
            <AddButton onClick={() => commit([...items, newItem()], items.length)}>{addLabel}</AddButton>
          </div>
        </>
      }
      panel={
        items[selected] && (
          <Panel
            key={`${selected}-${revision}`}
            title={`${noun} ${selected + 1}`}
            index={selected}
            count={items.length}
            onMove={(to) => commit(moved(items, selected, to), to)}
            onRemove={() => commit(items.filter((_, i) => i !== selected), Math.max(0, selected - 1))}
            removeLabel="Retirer"
          >
            {children(`${name}.${selected}`)}
          </Panel>
        )
      }
    />
  );
}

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

"use client";

// The list-and-panel editor behind the "Programme" and "Hôtels" tabs: a list of rows on the
// left, the fields of the selected row on the right. Rows are edited straight in the form, so
// "Enregistrer" saves them with everything else.
import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { MediaUploadField } from "@/components/admin/media-upload-field";
import { MediaUploadListField } from "@/components/admin/media-upload-list-field";
import { BiField, TextField, type Translation } from "@/components/admin/editor/fields";
import { AddButton, Chips, Empty, Panel, Row, Split, moved, replaced, useRevision, useUndoableRemove } from "@/components/admin/editor/list";
import type { TourFormValues } from "./schema";

type Chapter = TourFormValues["chapters"][number];
type Day = Chapter["days"][number];

const newDay = (): Day => ({
  dayNumber: 1,
  location: "",
  locationEn: "",
  locationEs: "",
  hotel: "",
  title: "",
  titleEn: "",
  titleEs: "",
  description: "",
  descriptionEn: "",
  descriptionEs: "",
  image: "",
  images: "",
});

const newChapter = (): Chapter => ({
  title: "",
  titleEn: "",
  titleEs: "",
  intro: "",
  introEn: "",
  introEs: "",
  galleryImages: "",
  mapMarkerX: 50,
  mapMarkerY: 50,
  days: [],
});

const newSection = () => ({ heading: "", headingEn: "", headingEs: "", body: "", bodyEn: "", bodyEs: "" });

const newHotel = () => ({
  name: "",
  nameEn: "",
  nameEs: "",
  description: "",
  descriptionEn: "",
  descriptionEs: "",
  image: "",
});

export function ChaptersEditor({ lang }: { lang: Translation }) {
  const { control, setValue } = useFormContext<TourFormValues>();
  const chapters = useWatch({ control, name: "chapters" });
  const [selected, setSelected] = useState<{ chapter: number; day: number | null }>({ chapter: 0, day: null });
  const [revision, bump] = useRevision();
  const remove = useUndoableRemove();

  const [confirming, setConfirming] = useState(false);

  const commit = (next: Chapter[]) => {
    setValue("chapters", next, { shouldDirty: true });
    bump();
  };
  const setDays = (c: number, days: Day[]) => commit(replaced(chapters, c, { ...chapters[c], days }));
  const offsets = chapters.map((_, i) => chapters.slice(0, i).reduce((sum, c) => sum + c.days.length, 0));

  const c = Math.max(0, Math.min(selected.chapter, chapters.length - 1));
  const chapter = chapters[c];
  const d = selected.day !== null && chapter?.days[selected.day] ? selected.day : null;
  const path = `chapters.${c}` as const;

  const removeChapter = () =>
    remove("chapters", c, () => {
      setSelected({ chapter: Math.max(0, c - 1), day: null });
      bump();
    });

  return (
    <>
      <Split
        list={
          <>
            {chapters.length === 0 && <Empty>Aucune étape. Ajoutez la première pour construire le programme.</Empty>}
            {chapters.map((item, i) => (
              <div key={i}>
                <ul>
                  <Row
                    number={<span className="font-heading uppercase">É{i + 1}</span>}
                    name={item.title.trim() || `Étape ${i + 1}`}
                    detail={`${item.days.length} jour${item.days.length > 1 ? "s" : ""} · ${
                      item.mapMarkerX === 50 && item.mapMarkerY === 50 ? "non placée sur la carte" : "placée sur la carte"
                    }`}
                    selected={c === i && d === null}
                    onSelect={() => setSelected({ chapter: i, day: null })}
                    chips={<Chips row={item} keys={["title", "intro"]} />}
                  />
                </ul>
                <ul className="pl-6">
                  {item.days.map((day, j) => (
                    <Row
                      key={j}
                      number={offsets[i] + j + 1}
                      name={day.location.trim() || "Lieu à renseigner"}
                      detail={day.title}
                      selected={c === i && d === j}
                      onSelect={() => setSelected({ chapter: i, day: j })}
                      chips={<Chips row={day} keys={["location", "title", "description"]} />}
                    />
                  ))}
                </ul>
                <div className="border-t border-line py-2 pl-10">
                  <Button
                    type="button"
                    variant="link"
                    className="max-lg:min-h-11"
                    data-reveal="add"
                    onClick={() => {
                      setDays(i, [...item.days, newDay()]);
                      setSelected({ chapter: i, day: item.days.length });
                    }}
                  >
                    <Plus />
                    Ajouter un jour
                  </Button>
                </div>
              </div>
            ))}
            <div className="border-t border-line p-4">
              <AddButton
                onClick={() => {
                  commit([...chapters, newChapter()]);
                  setSelected({ chapter: chapters.length, day: null });
                }}
              >
                Ajouter une étape
              </AddButton>
            </div>
        </>
      }
      panel={
        !chapter ? null : d === null ? (
          <Panel
            key={`c-${c}-${revision}`}
            title={`Étape ${c + 1}`}
            index={c}
            count={chapters.length}
            onMove={(to) => {
              commit(moved(chapters, c, to));
              setSelected({ chapter: to, day: null });
            }}
            onRemove={() => (chapter.days.length > 0 ? setConfirming(true) : removeChapter())}
            removeLabel="Retirer cette étape"
          >
            <BiField control={control} name={`${path}.title`} label="Titre" lang={lang} stacked />
            <BiField control={control} name={`${path}.intro`} label="Introduction" lang={lang} multiline stacked />
            <MediaUploadListField control={control} name={`${path}.galleryImages`} label="Images de la galerie" folder="tours" />
          </Panel>
        ) : (
          <Panel
            key={`d-${c}-${d}-${revision}`}
            title={`Jour ${offsets[c] + d + 1}`}
            index={d}
            count={chapter.days.length}
            onMove={(to) => {
              setDays(c, moved(chapter.days, d, to));
              setSelected({ chapter: c, day: to });
            }}
            onRemove={() => {
              remove(`chapters.${c}.days`, d, () => {
                setSelected({ chapter: c, day: null });
                bump();
              });
            }}
            removeLabel="Retirer ce jour"
          >
            <BiField control={control} name={`${path}.days.${d}.location`} label="Lieu" lang={lang} stacked />
            <TextField control={control} name={`${path}.days.${d}.hotel`} label="Hôtel" />
            <BiField control={control} name={`${path}.days.${d}.title`} label="Titre" lang={lang} stacked />
            <BiField control={control} name={`${path}.days.${d}.description`} label="Texte" lang={lang} multiline stacked />
            <MediaUploadField control={control} name={`${path}.days.${d}.image`} label="Média principal" folder="tours" allowVideo />
            <MediaUploadListField control={control} name={`${path}.days.${d}.images`} label="Carrousel du jour" folder="tours" />
          </Panel>
        )
      }
    />
    <ConfirmDialog
      open={confirming}
      onCancel={() => setConfirming(false)}
      onConfirm={() => {
        setConfirming(false);
        removeChapter();
      }}
      title={`Retirer l'étape ${c + 1} ?`}
      description={`Ses ${chapter?.days.length ?? 0} jour${(chapter?.days.length ?? 0) > 1 ? "s seront retirés" : " sera retiré"} avec elle. Rien n'est définitif avant l'enregistrement du voyage.`}
      confirmLabel="Retirer l'étape"
    />
    </>
  );
}

export function SectionsEditor({ lang }: { lang: Translation }) {
  const { control, setValue } = useFormContext<TourFormValues>();
  const sections = useWatch({ control, name: "sections" });
  const [selected, setSelected] = useState(0);
  const [revision, bump] = useRevision();
  const remove = useUndoableRemove();
  const commit = (next: TourFormValues["sections"], select: number) => {
    setValue("sections", next, { shouldDirty: true });
    setSelected(select);
    bump();
  };
  const index = Math.max(0, Math.min(selected, sections.length - 1));
  const current = sections[index];

  return (
    <Split
      list={
        <>
          {sections.length === 0 && <Empty>Aucune section. Ajoutez la première pour décrire le circuit.</Empty>}
          <ul>
            {sections.map((section, i) => (
              <Row
                key={i}
                number={i + 1}
                name={section.heading.trim() || "Titre à renseigner"}
                detail={section.body}
                selected={index === i}
                onSelect={() => setSelected(i)}
                chips={<Chips row={section} keys={["heading", "body"]} />}
              />
            ))}
          </ul>
          <div className="border-t border-line p-4">
            <AddButton onClick={() => commit([...sections, newSection()], sections.length)}>Ajouter une section</AddButton>
          </div>
        </>
      }
      panel={
        current && (
          <Panel
            key={`${index}-${revision}`}
            title={`Section ${index + 1}`}
            index={index}
            count={sections.length}
            onMove={(to) => commit(moved(sections, index, to), to)}
            onRemove={() =>
              remove("sections", index, () => {
                setSelected(Math.max(0, index - 1));
                bump();
              })
            }
            removeLabel="Retirer cette section"
          >
            <BiField control={control} name={`sections.${index}.heading`} label="Titre" lang={lang} stacked />
            <BiField control={control} name={`sections.${index}.body`} label="Texte" lang={lang} multiline stacked />
          </Panel>
        )
      }
    />
  );
}

export function HotelsEditor({ lang }: { lang: Translation }) {
  const { control, setValue } = useFormContext<TourFormValues>();
  const hotels = useWatch({ control, name: "hotels" });
  const [selected, setSelected] = useState(0);
  const [revision, bump] = useRevision();
  const remove = useUndoableRemove();
  const commit = (next: TourFormValues["hotels"], select: number) => {
    setValue("hotels", next, { shouldDirty: true });
    setSelected(select);
    bump();
  };
  const index = Math.max(0, Math.min(selected, hotels.length - 1));
  const current = hotels[index];

  return (
    <Split
      list={
        <>
          {hotels.length === 0 && <Empty>Aucun hôtel. Ajoutez le premier.</Empty>}
          <ul>
            {hotels.map((hotel, i) => (
              <Row
                key={i}
                number={i + 1}
                name={hotel.name.trim() || "Nom à renseigner"}
                detail={hotel.description}
                selected={index === i}
                onSelect={() => setSelected(i)}
                chips={<Chips row={hotel} keys={["name", "description"]} />}
              />
            ))}
          </ul>
          <div className="border-t border-line p-4">
            <AddButton onClick={() => commit([...hotels, newHotel()], hotels.length)}>Ajouter un hôtel</AddButton>
          </div>
        </>
      }
      panel={
        current && (
          <Panel
            key={`${index}-${revision}`}
            title={`Hôtel ${index + 1}`}
            index={index}
            count={hotels.length}
            onMove={(to) => commit(moved(hotels, index, to), to)}
            onRemove={() =>
              remove("hotels", index, () => {
                setSelected(Math.max(0, index - 1));
                bump();
              })
            }
            removeLabel="Retirer cet hôtel"
          >
            <BiField control={control} name={`hotels.${index}.name`} label="Nom" lang={lang} stacked />
            <BiField control={control} name={`hotels.${index}.description`} label="Description" lang={lang} multiline stacked />
            <MediaUploadField control={control} name={`hotels.${index}.image`} label="Image" folder="tours" />
          </Panel>
        )
      }
    />
  );
}

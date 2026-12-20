"use client";

// One repeatable part of a page: the rows on the left, the selected item's fields on the right.
import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { AddButton, Chips, Empty, Panel, Row, Split, moved, useRevision, useUndoableRemove } from "./list";

export function ListEditor<T extends object>({
  name,
  noun,
  emptyText,
  addLabel,
  newItem,
  describe,
  children,
}: {
  name: string;
  noun: string;
  emptyText: string;
  addLabel: string;
  newItem: () => T;
  describe: (item: T) => { name: string; detail: string; keys: string[] };
  children: (path: string) => React.ReactNode;
}) {
  const { control, setValue } = useFormContext();
  const items = (useWatch({ control, name }) ?? []) as T[];
  const [selected, setSelected] = useState(0);
  const [revision, bump] = useRevision();
  const remove = useUndoableRemove();
  // The list can shrink under the selection (empty rows are dropped on save).
  const current = Math.max(0, Math.min(selected, items.length - 1));

  const commit = (next: T[], select: number) => {
    setValue(name, next, { shouldDirty: true });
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
                  selected={current === i}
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
        items[current] && (
          <Panel
            key={`${current}-${revision}`}
            title={`${noun} ${current + 1}`}
            index={current}
            count={items.length}
            onMove={(to) => commit(moved(items, current, to), to)}
            onRemove={() =>
              remove(name, current, () => {
                setSelected(Math.max(0, current - 1));
                bump();
              })
            }
            removeLabel="Retirer"
          >
            {children(`${name}.${current}`)}
          </Panel>
        )
      }
    />
  );
}

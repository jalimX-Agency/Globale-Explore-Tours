import type { Answers, Field } from "./columns";

export type ImportCounts = { trips: number; total_cents: number; created: number; known: number; already: number; left: number };
export type PastImport = { id: number; file_name: string; counts: ImportCounts; at: string; by: string | null; cancelled: boolean };
export type SavedImport = PastImport & { columns: { title: string; field: Field }[]; answers: Answers | null };
/** What cancelling takes away, and who stays because they were used since. */
export type Undoing = { trips: number; contacts: number; kept: string[] };

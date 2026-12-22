/** Returned by a save, not thrown: production hides the message of a thrown error from the browser. */
export type SaveResult = { error: string; field?: string } | void;

export const SLUG_TAKEN = { error: "Ce lien (slug) est déjà utilisé par une autre page. Choisissez-en un autre.", field: "slug" };

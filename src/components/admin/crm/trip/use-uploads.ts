"use client";

import { useRef, useState } from "react";
import type { DocumentType, TripDetail } from "@/lib/crm-types";
import { DOCUMENT_TYPES, guess, MAX_BYTES } from "@/lib/documents";
import { isPdf, isPhoto, lighten, REFUSED, upload, UploadError } from "@/lib/upload";

export type Entry = {
  uid: string;
  file: File;
  type: DocumentType | "";
  /** Null: everyone, or not said yet for a passport. */
  traveler: number | null;
  /** 0 to 1. */
  progress: number;
  error?: string;
  retry?: boolean;
};

export const typesFor = (admin: boolean) => (Object.keys(DOCUMENT_TYPES) as DocumentType[]).filter((t) => admin || t !== "facture");

/** Checks a file, makes a heavy photo lighter, and sends it. */
export async function sendFile(path: string, uid: string, file: File, onProgress: (share: number) => void, signal: AbortSignal): Promise<File> {
  if (!isPdf(file) && !isPhoto(file)) throw new UploadError(REFUSED, false);
  if (file.size === 0) throw new UploadError("Ce fichier est vide.", false);
  const ready = await lighten(file);
  if (ready.size > MAX_BYTES) throw new UploadError(`Trop lourd : 15 Mo au plus.${isPdf(file) ? " Envoyez-le en plusieurs parties." : ""}`, false);
  await upload(path, uid, ready, onProgress, signal);
  return ready;
}

/** The files being put away: they leave as soon as they are chosen, while the person says what they are. */
export function useUploads({ path, travelers, types }: { path: string; travelers: TripDetail["travelers"]; types: DocumentType[] }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const latest = useRef<Entry[]>([]);
  const work = useRef(new Map<string, { stop: AbortController; done: Promise<void> }>());

  function put(next: Entry[]) {
    latest.current = next;
    setEntries(next);
  }
  const set = (uid: string, patch: Partial<Entry>) => put(latest.current.map((e) => (e.uid === uid ? { ...e, ...patch } : e)));

  function start(uid: string, file: File) {
    const stop = new AbortController();
    set(uid, { progress: 0, error: undefined, retry: undefined });
    const done = sendFile(path, uid, file, (progress) => set(uid, { progress: Math.min(progress, 0.99) }), stop.signal).then(
      (sent) => set(uid, { progress: 1, file: sent }),
      (e) => {
        if (!stop.signal.aborted) set(uid, e instanceof UploadError ? { error: e.message, retry: e.retry } : { error: "L'envoi a échoué.", retry: true });
      },
    );
    work.current.set(uid, { stop, done });
  }

  return {
    entries,
    /** The entries as they are now, even in the middle of an await. */
    now: () => latest.current,
    add(files: File[]) {
      const fresh = files.slice(0, 30 - latest.current.length).map((file): Entry => {
        const seen = guess(file.name, travelers, types);
        const alone = seen.type === "passeport" && travelers.length === 1 ? travelers[0].id : null;
        return { uid: crypto.randomUUID(), file, type: seen.type, traveler: seen.traveler ?? alone, progress: 0 };
      });
      put([...latest.current, ...fresh]);
      fresh.forEach((e) => start(e.uid, e.file));
    },
    set,
    retry(uid: string) {
      const e = latest.current.find((x) => x.uid === uid);
      if (e) start(uid, e.file);
    },
    remove(uid: string) {
      work.current.get(uid)?.stop.abort();
      put(latest.current.filter((e) => e.uid !== uid));
    },
    clear() {
      latest.current.forEach((e) => e.progress < 1 && work.current.get(e.uid)?.stop.abort());
      put([]);
    },
    /** Once every file has arrived, or failed. */
    settled: () => Promise.all(latest.current.map((e) => work.current.get(e.uid)?.done)),
  };
}

export type Uploads = ReturnType<typeof useUploads>;

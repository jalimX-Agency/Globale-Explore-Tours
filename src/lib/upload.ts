"use client";

const PART = 3 * 1024 * 1024;
const PHOTO = /^image\/(jpeg|png|webp|heic|heif)$|\.(jpe?g|png|webp|heic|heif)$/i;

export class UploadError extends Error {
  constructor(message: string, public retry: boolean) {
    super(message);
  }
}

export const REFUSED = "Format refusé. Ajoutez un PDF ou une photo.";

export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
export const isPhoto = (f: File) => PHOTO.test(f.type) || PHOTO.test(f.name);

/** A heavy photo is made lighter before it leaves, still sharp enough to read; an iPhone's HEIC becomes a JPG. */
export async function lighten(file: File): Promise<File> {
  const heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
  if (!isPhoto(file) || (!heic && file.size < 2_500_000)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!blob || (!heic && blob.size >= file.size)) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    if (heic) throw new UploadError("Cette photo d'iPhone (HEIC) ne s'ouvre pas ici. Envoyez-la en JPG.", false);
    return file;
  }
}

// Three files travel at a time: the others wait their turn.
let running = 0;
const queue: (() => void)[] = [];
async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((go) => queue.push(go));
  else running++;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

function send(url: string, body: Blob, onProgress: (sent: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    const cut = () => fail(new UploadError("La connexion a coupé.", true));
    x.open("POST", url);
    x.setRequestHeader("content-type", "application/octet-stream");
    x.timeout = 120_000;
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onerror = cut;
    x.ontimeout = cut;
    x.onabort = cut;
    x.onload = () => {
      if (x.status === 204) return done();
      // A redirection to the login page ends on a page, never on a 204.
      if (x.responseURL.includes("/admin/login")) return fail(new UploadError("Votre session est terminée. Reconnectez-vous dans un autre onglet, puis réessayez.", true));
      let error = "L'envoi a échoué.";
      try {
        error = (JSON.parse(x.responseText) as { error?: string }).error ?? error;
      } catch {}
      fail(new UploadError(error, x.status !== 422));
    };
    signal.addEventListener("abort", () => x.abort(), { once: true });
    if (signal.aborted) return cut();
    x.send(body);
  });
}

/** Sends a file to the CRM in parts, to the trip or the client at `path`. The same `uid` after a cut goes on without doubling anything. */
export function upload(path: string, uid: string, file: File, onProgress: (share: number) => void, signal: AbortSignal): Promise<void> {
  return turn(async () => {
    for (let part = 0; part * PART < file.size; part++) {
      const from = part * PART;
      await send(`${path}/envoi/${uid}/${part}`, file.slice(from, from + PART), (n) => onProgress(Math.min(1, (from + n) / file.size)), signal);
    }
  });
}

/** Saves files on the computer, one after the other. Throws when one cannot be read. */
export async function download(links: string[]) {
  for (const link of links) {
    const res = await fetch(`${link}?telecharger`);
    if (!res.ok || res.redirected) throw new Error("download");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = decodeURIComponent(res.headers.get("content-disposition")?.split("filename*=UTF-8''")[1] ?? "document");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }
}

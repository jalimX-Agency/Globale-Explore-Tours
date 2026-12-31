import { passCrmFile } from "@/lib/backup-file";

export const maxDuration = 300;

/** One copy as a file, streamed from the CRM, which decides who may take it and logs it. Unreadable without the key. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return new Response("Copie introuvable.", { status: 404 });
  return passCrmFile(`/backups/${id}/file`);
}

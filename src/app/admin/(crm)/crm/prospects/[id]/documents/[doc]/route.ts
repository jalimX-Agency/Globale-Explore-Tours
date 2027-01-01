import { passFile } from "@/lib/crm-files";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; doc: string }> }) {
  return passFile(request, "contacts", await params);
}

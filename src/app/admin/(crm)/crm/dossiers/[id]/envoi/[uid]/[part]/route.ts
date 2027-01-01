import { passPart } from "@/lib/crm-files";

export async function POST(request: Request, { params }: { params: Promise<{ id: string; uid: string; part: string }> }) {
  return passPart(request, "trip-files", await params);
}

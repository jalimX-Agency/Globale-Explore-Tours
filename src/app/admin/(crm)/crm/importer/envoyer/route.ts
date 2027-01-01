import { revalidatePath } from "next/cache";
import { passOn } from "../pass-on";

// Thousands of lines take a while, and the import goes on when the page is closed.
export const maxDuration = 300;

export async function POST(request: Request) {
  const res = await passOn(request, "/imports");
  if (res.ok) revalidatePath("/admin/crm", "layout");
  return res;
}

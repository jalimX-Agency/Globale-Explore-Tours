import { redirect } from "next/navigation";

// Moved to the CRM; old links and bookmarks still land in the right place.
export default function Page() {
  redirect("/admin/crm/messages");
}

import { redirect } from "next/navigation";

// The website's overview is now part of the settings; bookmarks keep working.
export default function SiteOverview() {
  redirect("/admin/reglages");
}

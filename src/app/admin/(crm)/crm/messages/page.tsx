import { crmFetch } from "@/lib/crm";
import { redirectApporteurs, settle } from "@/lib/crm-admin";
import { countWaiting } from "@/lib/crm-intake";
import type { SiteMessageList } from "@/lib/crm-types";
import { PageHeader } from "@/components/admin/page-header";
import { CrmUnavailable, WaitingNotice } from "@/components/admin/crm/site-inbox-notice";
import { MessagesTable } from "./messages-table";

export default async function MessagesPage() {
  await redirectApporteurs();
  const [list, waiting] = await Promise.all([settle(crmFetch<SiteMessageList>("/messages")), countWaiting()]);
  const shown = list.data?.data.length ?? 0;
  const total = list.data?.meta.total ?? 0;
  const unread = list.data?.meta.unread ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description={
          list.data &&
          ((total > shown ? `${shown} plus récents sur ${total} messages` : `${total} message${total > 1 ? "s" : ""}`) +
          (unread > 0 ? ` — ${unread} non lu${unread > 1 ? "s" : ""}` : ""))
        }
      />
      <WaitingNotice waiting={waiting} />
      {list.data ? (
        <MessagesTable key={list.data.data.map((m) => m.id).join()} data={list.data.data} />
      ) : (
        <CrmUnavailable />
      )}
    </div>
  );
}

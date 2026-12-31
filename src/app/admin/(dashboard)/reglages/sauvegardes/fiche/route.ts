import { passCrmFile } from "@/lib/backup-file";

/** What to do when the CRM no longer opens, to keep on one's own computer. */
export const GET = () => passCrmFile("/backups/sheet");

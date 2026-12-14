import { PageSkeleton } from "@/components/admin/ds/skeleton";

export default function Loading() {
  return <PageSkeleton kpis={3} rows={8} />;
}

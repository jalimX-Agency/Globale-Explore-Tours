import Image from "next/image";
import { AccessForm } from "./access-form";

/** Opened from an email: the person chooses their password. No account is needed to see this page. */
export default function AccessPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-[24rem] space-y-6">
        <Image src="/logo.png" alt="Globale Explore Tours" width={48} height={48} priority className="size-12 object-contain" />
        <AccessForm />
      </div>
    </main>
  );
}

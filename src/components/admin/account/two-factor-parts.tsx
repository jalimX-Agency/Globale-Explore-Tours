"use client";

import { useEffect, useId, useState } from "react";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { CODE_PAUSE, type CodeSent, type TwoFactorSetup } from "@/lib/account";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Checkbox } from "@/components/admin/ui/checkbox";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";

// Turning the two-factor check on, the same way at the login page and in "Mon profil".

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("La copie n'a pas marché. Sélectionnez le texte et copiez-le.");
  }
}

const digits = (s: string) => s.replace(/\D/g, "").slice(0, 6);

/** Six digits, shown as "123 456". */
export function CodeInput({ value, onChange, onComplete, error, autoFocus, disabled }: {
  value: string; onChange: (code: string) => void; onComplete?: (code: string) => void; error?: boolean; autoFocus?: boolean; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">Code à 6 chiffres</label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={error}
        value={value.length > 3 ? `${value.slice(0, 3)} ${value.slice(3)}` : value}
        onChange={(e) => {
          const code = digits(e.target.value);
          onChange(code);
          if (code.length === 6 && code !== value) onComplete?.(code);
        }}
        className="h-12 text-center text-xl tracking-[0.2em] tabular-nums"
      />
    </div>
  );
}

export type Way = "app" | "email";

/** The two ways to confirm a login. The application is the safer one, so it comes first and is ticked. */
export function WayChoice({ value, onChange, to, disabled }: { value: Way; onChange: (way: Way) => void; to: string; disabled?: boolean }) {
  const name = useId();
  const way = (v: Way, title: string, text: React.ReactNode) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-checked:border-foreground has-checked:bg-sunken has-focus-visible:ring-2 has-focus-visible:ring-brand-accent">
      <input type="radio" name={name} checked={value === v} disabled={disabled} onChange={() => onChange(v)} className="mt-0.5 size-4 shrink-0 accent-foreground outline-none" />
      <span className="min-w-0 text-sm font-medium">{title}<span className="block text-[13px] font-normal break-words text-muted-foreground">{text}</span></span>
    </label>
  );
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">Comment confirmer vos connexions</legend>
      {way("app", "Une application sur mon téléphone", "Le plus sûr. Marche aussi sans réseau.")}
      {way("email", "Un code reçu par email", <>Rien à installer. Envoyé à {to}</>)}
    </fieldset>
  );
}

/** Another code, after a short wait. The wait also follows an email that did not leave: the CRM counts from the code it made. */
export function ResendCode({ send, onResult, disabled }: { send: () => Promise<CodeSent>; onResult: (res: CodeSent) => void; disabled?: boolean }) {
  const [until, setUntil] = useState<number | null>(null);
  const [left, setLeft] = useState(CODE_PAUSE);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  // Counted from the clock: a phone that slept while the email was read must not wait again.
  useEffect(() => {
    if (left <= 0) return;
    const end = until ?? Date.now() + left * 1000;
    const t = window.setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 500);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until, left > 0]);

  async function again() {
    if (busy || left > 0) return;
    setBusy(true);
    setSaid("");
    const res = await send().catch((): CodeSent => ({ error: "Le CRM ne répond pas. Réessayez dans un instant." }));
    setBusy(false);
    onResult(res);
    if (!res.error) setSaid("Un nouveau code est parti. L'ancien ne marche plus.");
    setLeft(CODE_PAUSE);
    setUntil(Date.now() + CODE_PAUSE * 1000);
  }

  return (
    <div className="text-sm">
      <p role="status" className="text-muted-foreground empty:hidden">{said}</p>
      {left > 0
        ? <p className="flex min-h-11 items-center text-muted-foreground tabular-nums">Rien reçu ? Nouveau code dans {left} s</p>
        : <button type="button" className="min-h-11 cursor-pointer underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50" disabled={busy || disabled} onClick={again}>{busy ? "Envoi…" : "Envoyer un nouveau code"}</button>}
    </div>
  );
}

function Qr({ qr }: { qr: TwoFactorSetup["qr"] }) {
  return (
    <svg viewBox={`-3 -3 ${qr.size + 6} ${qr.size + 6}`} role="img" aria-label="QR code à scanner avec votre application de codes" shapeRendering="crispEdges" className="size-44 rounded-lg border border-line bg-white">
      <path d={qr.d} fill="#000" />
    </svg>
  );
}

export function SetupSteps({ setup }: { setup: TwoFactorSetup }) {
  return (
    <div className="space-y-4 text-sm">
      <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground marker:text-foreground">
        <li>Installez une application de codes : Google Authenticator, Microsoft Authenticator, ou celle de votre téléphone.</li>
        <li className="max-lg:hidden">Scannez ce QR code avec elle.</li>
        <li className="lg:hidden">Ouvrez-la avec le bouton, ou copiez la clé.</li>
        <li>Écrivez le code qu&apos;elle affiche.</li>
      </ol>
      <div className="max-lg:hidden"><Qr qr={setup.qr} /></div>
      <a href={setup.uri} className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full lg:hidden")}>Ouvrir mon application</a>
      <details className="lg:hidden">
        <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4">L&apos;application est sur un autre téléphone</summary>
        <p className="mb-2 text-muted-foreground">Scannez ce QR code avec cet autre téléphone.</p>
        <Qr qr={setup.qr} />
      </details>
      <div>
        <p className="text-[13px] text-muted-foreground"><span className="max-lg:hidden">Impossible de scanner ?</span><span className="lg:hidden">Rien ne s&apos;ouvre ?</span> Écrivez cette clé dans l&apos;application :</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <code className="rounded-md bg-sunken px-2 py-1 font-mono text-[13px] break-all">{setup.secret.match(/.{1,4}/g)!.join(" ")}</code>
          <Button type="button" variant="link" size="sm" className="px-0 max-lg:h-11" onClick={() => copy(setup.secret, "Clé copiée")}>Copier</Button>
        </div>
      </div>
    </div>
  );
}

/** Shown once. `onKept` opens the way out. */
export function RecoveryCodes({ codes, kept, onKept, invalid }: { codes: string[]; kept: boolean; onKept: (kept: boolean) => void; invalid?: boolean }) {
  const text = codes.join("\n");
  const [file, setFile] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([`Globale Explore Tours, codes de secours du CRM\r\nChacun sert une seule fois.\r\n\r\n${codes.join("\r\n")}\r\n`], { type: "text/plain" }));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFile(url);
    return () => URL.revokeObjectURL(url);
  }, [codes]);
  useEffect(() => {
    if (kept) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [kept]);

  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">Si vous perdez votre téléphone, un de ces codes vous fait entrer. Chacun sert une seule fois. Ils ne seront plus affichés.</p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-line bg-sunken p-4 text-center font-mono text-[15px] tabular-nums">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex gap-2 max-lg:[&>*]:h-11 max-lg:[&>*]:flex-1">
        <Button type="button" variant="outline" onClick={() => copy(text, "Codes copiés")}><Copy aria-hidden />Copier</Button>
        <a href={file || undefined} download="codes-de-secours-crm.txt" className={buttonVariants({ variant: "outline" })}><Download aria-hidden />Télécharger</a>
      </div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
        <Checkbox checked={kept} onCheckedChange={(on) => onKept(on === true)} aria-invalid={invalid} className="mt-0.5" />
        <span>Je les ai gardés dans un endroit sûr, ailleurs que sur mon téléphone</span>
      </label>
    </div>
  );
}

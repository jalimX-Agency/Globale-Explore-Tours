"use client";

import { useRef, useState, useTransition } from "react";
import { subscribe } from "@/app/[locale]/newsletter/actions";
import { LocaleLink } from "@/components/get/LocaleLink";
import { useLanguage } from "@/lib/i18n/context";

const COPY = {
  fr: {
    label: "Votre adresse email",
    placeholder: "votremail@exemple.com",
    sending: "Envoi…",
    empty: "Écrivez votre adresse email.",
    invalid: "Cette adresse semble incomplète. Exemple : nom@exemple.com",
    busy: "Trop d'essais pour le moment. Réessayez un peu plus tard.",
    failed: "L'inscription n'est pas passée. Réessayez dans un instant.",
    note: "Un email de temps en temps, désinscription en un clic.",
    privacy: "Politique de confidentialité",
    sentTitle: "Encore un clic : ouvrez votre boîte mail",
    sent: (email: string) => `Nous avons écrit à ${email}. Cliquez sur le lien pour confirmer. Rien reçu\u00a0? Regardez dans les spams.`,
    fix: "Corriger l'adresse",
  },
  en: {
    label: "Your email address",
    placeholder: "youremail@example.com",
    sending: "Sending…",
    empty: "Enter your email address.",
    invalid: "This address looks incomplete. Example: name@example.com",
    busy: "Too many tries for now. Please try again a little later.",
    failed: "Your sign-up did not go through. Please try again in a moment.",
    note: "An email now and then, unsubscribe in one click.",
    privacy: "Privacy policy",
    sentTitle: "One more click: open your inbox",
    sent: (email: string) => `We have written to ${email}. Click the link to confirm. Nothing there? Check your spam folder.`,
    fix: "Correct the address",
  },
  es: {
    label: "Su correo electrónico",
    placeholder: "sucorreo@ejemplo.com",
    sending: "Enviando…",
    empty: "Escriba su correo electrónico.",
    invalid: "Esta dirección parece incompleta. Ejemplo: nombre@ejemplo.com",
    busy: "Demasiados intentos por ahora. Inténtelo un poco más tarde.",
    failed: "La suscripción no se ha enviado. Inténtelo de nuevo en un momento.",
    note: "Un correo de vez en cuando, baja en un clic.",
    privacy: "Política de privacidad",
    sentTitle: "Un clic más: abra su correo",
    sent: (email: string) => `Hemos escrito a ${email}. Haga clic en el enlace para confirmar. ¿No ha recibido nada? Mire en el spam.`,
    fix: "Corregir la dirección",
  },
} as const;

type Problem = "empty" | "invalid" | "busy" | "failed";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white";

export function NewsletterForm() {
  const { t, language } = useLanguage();
  const copy = COPY[language];
  const input = useRef<HTMLInputElement>(null);
  const trap = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [pending, start] = useTransition();

  const refuse = (p: Problem) => {
    setProblem(p);
    input.current?.focus();
  };

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const address = email.trim();
    if (!address) return refuse("empty");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) return refuse("invalid");
    setProblem(null);
    start(async () => {
      const result = await subscribe({ email: address, language, consent: `${t("footer.newsletter")} — ${copy.note}` }, trap.current?.value ?? "").catch(() => "failed" as const);
      if (result === "sent") setSentTo(address);
      else refuse(result);
    });
  }

  if (sentTo) {
    return (
      <div className="mt-4 max-w-lg font-body">
        {/* Takes the focus the button had, so the answer is read out and Tab goes on from here. */}
        <div role="status" tabIndex={-1} ref={focusOnce} className="outline-none">
          <p className="text-base font-semibold text-white">{copy.sentTitle}</p>
          <p className="mt-1 text-sm leading-relaxed break-words text-white/75">{copy.sent(sentTo)}</p>
        </div>
        <button
          type="button"
          className={`mt-1 min-h-11 cursor-pointer text-sm text-white underline underline-offset-4 ${FOCUS}`}
          onClick={() => {
            setCorrecting(true);
            setSentTo(null);
          }}
        >
          {copy.fix}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-3 max-w-lg font-body">
      <div className="flex flex-col gap-3 sm:flex-row sm:gap-2">
        <input
          ref={input}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={correcting}
          aria-label={copy.label}
          aria-invalid={problem === "empty" || problem === "invalid" || undefined}
          aria-describedby={problem ? "newsletter-problem" : undefined}
          readOnly={pending}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setProblem(null);
          }}
          placeholder={copy.placeholder}
          className="h-11 min-w-0 rounded-none border-b border-white/40 bg-transparent px-1 text-base text-white placeholder:text-white/50 focus:border-white focus:shadow-[0_1px_0_white] focus:outline-none aria-invalid:border-[#ff9d92] sm:flex-1 sm:text-sm"
        />
        {/* For robots only: a person never sees nor reaches it. */}
        <input ref={trap} name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <button type="submit" aria-disabled={pending} className={`btn-outline min-h-11 justify-center text-white hover:border-white aria-disabled:opacity-60 ${FOCUS}`}>
          {pending ? copy.sending : t("footer.newsletterCta")}
        </button>
      </div>
      {problem && <p id="newsletter-problem" role="alert" className="mt-2 text-sm text-[#ff9d92]">{copy[problem]}</p>}
      <p className="mt-3 text-[13px] leading-relaxed text-white/60">
        {copy.note}{" "}
        <LocaleLink href="/politique-de-confidentialite" className="underline underline-offset-2 hover:text-white">{copy.privacy}</LocaleLink>
      </p>
    </form>
  );
}

function focusOnce(el: HTMLElement | null) {
  el?.focus({ preventScroll: true });
}

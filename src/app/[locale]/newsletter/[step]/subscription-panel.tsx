"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LocaleLink } from "@/components/get/LocaleLink";
import { useLanguage } from "@/lib/i18n/context";
import { subscription, type SubscriptionResult } from "../actions";

const COPY = {
  fr: {
    loading: "Un instant…",
    confirm: { title: "Confirmer votre inscription", body: (e: string) => `${e} recevra nos meilleures adresses de voyage.`, cta: "Confirmer" },
    confirmed: { title: "C'est confirmé", body: (e: string) => `Merci, et à bientôt dans votre boîte mail : ${e}.`, cta: "Trouver mon voyage" },
    leave: { title: "Se désinscrire", body: (e: string) => `${e} ne recevra plus nos adresses de voyage. Les emails sur un voyage en cours continuent.`, cta: "Me désinscrire" },
    left: { title: "C'est fait", body: (e: string) => `${e} ne recevra plus nos adresses de voyage.`, cta: "C'était une erreur, me réinscrire" },
    back: { title: "Vous revoilà sur la liste" },
    gone: { title: "Ce lien n'est plus valable", body: "Il a plus de 30 jours, ou il est incomplet. Inscrivez-vous de nouveau en bas de cette page : cela prend un instant." },
    goneLeaving: { title: "Vous n'êtes plus sur notre liste", body: "Cette adresse est déjà effacée, ou le lien est incomplet. Si vous recevez encore nos emails, écrivez-nous à contact@globaleexploretours.com." },
    failed: { title: "La page n'a pas répondu", body: "Rien n'a changé. Réessayez dans un instant.", cta: "Réessayer" },
    working: "Envoi…",
  },
  en: {
    loading: "One moment…",
    confirm: { title: "Confirm your sign-up", body: (e: string) => `${e} will receive our best travel addresses.`, cta: "Confirm" },
    confirmed: { title: "You're on the list", body: (e: string) => `Thank you, and see you soon in your inbox: ${e}.`, cta: "Find my trip" },
    leave: { title: "Unsubscribe", body: (e: string) => `${e} will no longer receive our travel addresses. Emails about a current trip continue.`, cta: "Unsubscribe me" },
    left: { title: "All done", body: (e: string) => `${e} will no longer receive our travel addresses.`, cta: "That was a mistake, sign me up again" },
    back: { title: "You're back on the list" },
    gone: { title: "This link is no longer valid", body: "It is over 30 days old, or incomplete. Sign up again at the bottom of this page: it takes a moment." },
    goneLeaving: { title: "You are no longer on our list", body: "This address is already erased, or the link is incomplete. If you still receive our emails, write to contact@globaleexploretours.com." },
    failed: { title: "The page did not answer", body: "Nothing has changed. Please try again in a moment.", cta: "Try again" },
    working: "Sending…",
  },
  es: {
    loading: "Un momento…",
    confirm: { title: "Confirmar su suscripción", body: (e: string) => `${e} recibirá nuestras mejores direcciones de viaje.`, cta: "Confirmar" },
    confirmed: { title: "Suscripción confirmada", body: (e: string) => `Gracias, y hasta pronto en su correo: ${e}.`, cta: "Encontrar mi viaje" },
    leave: { title: "Darse de baja", body: (e: string) => `${e} ya no recibirá nuestras direcciones de viaje. Los correos sobre un viaje en curso continúan.`, cta: "Darme de baja" },
    left: { title: "Hecho", body: (e: string) => `${e} ya no recibirá nuestras direcciones de viaje.`, cta: "Ha sido un error, volver a suscribirme" },
    back: { title: "Vuelve a estar en la lista" },
    gone: { title: "Este enlace ya no es válido", body: "Tiene más de 30 días o está incompleto. Suscríbase de nuevo al final de esta página: es un momento." },
    goneLeaving: { title: "Ya no está en nuestra lista", body: "Esta dirección ya está borrada, o el enlace está incompleto. Si aún recibe nuestros correos, escríbanos a contact@globaleexploretours.com." },
    failed: { title: "La página no ha respondido", body: "No ha cambiado nada. Inténtelo de nuevo en un momento.", cta: "Reintentar" },
    working: "Enviando…",
  },
} as const;

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

export function SubscriptionPanel({ leaving }: { leaving: boolean }) {
  const copy = COPY[useLanguage().language];
  const token = useSyncExternalStore(onHash, () => window.location.hash.slice(1), () => null);
  const [answer, setAnswer] = useState<SubscriptionResult | null>(null);
  const [working, setWorking] = useState(false);
  const [acted, setActed] = useState<"confirm" | "unsubscribe" | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // Opening the link only looks: some mailboxes open every link by themselves, so a button decides.
  useEffect(() => {
    if (token === null) return;
    let current = true;
    subscription(token, "find").catch(() => "failed" as const).then((a) => current && setAnswer(a));
    return () => {
      current = false;
    };
  }, [token]);

  async function act(action: "find" | "confirm" | "unsubscribe") {
    if (working) return;
    setWorking(true);
    const a = await subscription(token ?? "", action).catch(() => "failed" as const);
    setAnswer(a);
    if (action !== "find" && typeof a === "object") setActed(action);
    setWorking(false);
    title.current?.focus();
  }

  if (answer === null) return <p role="status" className="font-body text-neutral-600">{copy.loading}</p>;

  const heading = (text: string) => <h1 ref={title} tabIndex={-1} className="font-display text-3xl text-balance outline-none sm:text-4xl">{text}</h1>;
  const body = (text: string) => <p className="mt-4 max-w-lg font-body text-base leading-relaxed text-pretty [overflow-wrap:anywhere] text-neutral-600">{text}</p>;
  const button = (label: string, action: "find" | "confirm" | "unsubscribe") => (
    <button type="button" aria-disabled={working} onClick={() => void act(action)} className="btn-primary mt-8 min-h-12 aria-disabled:opacity-60">
      {working ? copy.working : label}
    </button>
  );

  if (answer === "failed") return <>{heading(copy.failed.title)}{body(copy.failed.body)}{button(copy.failed.cta, "find")}</>;
  if (answer === "unknown") {
    const c = leaving ? copy.goneLeaving : copy.gone;
    return <>{heading(c.title)}{body(c.body)}</>;
  }

  const { email, status } = answer;
  if (leaving) {
    if (status === "unsubscribed") {
      return (
        <>
          {heading(copy.left.title)}
          {body(copy.left.body(email))}
          <button type="button" aria-disabled={working} onClick={() => void act("confirm")} className="mt-6 min-h-11 cursor-pointer font-body text-sm underline underline-offset-4 aria-disabled:opacity-60">
            {working ? copy.working : copy.left.cta}
          </button>
        </>
      );
    }
    if (acted !== "confirm") return <>{heading(copy.leave.title)}{body(copy.leave.body(email))}{button(copy.leave.cta, "unsubscribe")}</>;
  }
  if (status === "confirmed") {
    return (
      <>
        {heading(leaving ? copy.back.title : copy.confirmed.title)}
        {body(copy.confirmed.body(email))}
        <LocaleLink href="/trouver-mon-voyage" className="btn-primary mt-8 min-h-12">{copy.confirmed.cta}</LocaleLink>
      </>
    );
  }
  return <>{heading(copy.confirm.title)}{body(copy.confirm.body(email))}{button(copy.confirm.cta, "confirm")}</>;
}

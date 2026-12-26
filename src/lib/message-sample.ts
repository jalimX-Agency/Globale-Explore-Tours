// The made-up client used to show what a template will look like.
import type { Lang } from "./crm-types";

type Values = Record<string, string>;

const SAMPLE: Record<Lang, Values> = {
  fr: { "compte bancaire": "Titulaire : Globale Explore Tours\nIBAN : FR76 XXXX XXXX XXXX XXXX XXXX XXX", départ: "22/01/2027", retour: "31/01/2027", montant: "6\u202f592,80\u00a0€", "date limite": "13/12/2026", "ce qui manque": "- Voyageur 2 : nom et prénom comme sur le passeport, date de naissance" },
  en: { "compte bancaire": "Account holder: Globale Explore Tours\nIBAN: FR76 XXXX XXXX XXXX XXXX XXXX XXX", départ: "22 January 2027", retour: "31 January 2027", montant: "€6,592.80", "date limite": "13 December 2026", "ce qui manque": "- Traveller 2: full name as on the passport, date of birth" },
  es: { "compte bancaire": "Titular: Globale Explore Tours\nIBAN: FR76 XXXX XXXX XXXX XXXX XXXX XXX", départ: "22 de enero de 2027", retour: "31 de enero de 2027", montant: "6.592,80\u00a0€", "date limite": "13 de diciembre de 2026", "ce qui manque": "- Viajero 2: nombre completo como en el pasaporte, fecha de nacimiento" },
};

export const sampleValues = (lang: Lang, reviewLink: string | null): Values => ({
  prénom: "Thomas", voyage: "Kenya, Amboseli et Mombasa", référence: "GE-20261018-0002", "lien avis": reviewLink || "https://g.page/r/exemple", ...SAMPLE[lang],
});

/** Cuts a text around its {variables}: [text, variable, text, variable, text…]. */
export const splitVariables = (text: string) => text.split(/\{([^{}]*)\}/);

export const fillSample = (text: string, lang: Lang, reviewLink: string | null) => {
  const values = sampleValues(lang, reviewLink);
  return splitVariables(text).map((part, i) => (i % 2 ? (values[part] ?? `{${part}}`) : part)).join("");
};

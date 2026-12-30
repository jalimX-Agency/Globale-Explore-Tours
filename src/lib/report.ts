import type { OwedLine, ReportSplit } from "@/lib/crm-types";
import { frDay, today } from "@/lib/quote";

export const PERIODS = [
  { key: "mois", label: "Ce mois" },
  { key: "trimestre", label: "Ce trimestre" },
  { key: "annee", label: "Cette année" },
  { key: "dernier", label: "L'an dernier" },
] as const;

export type PeriodKey = (typeof PERIODS)[number]["key"];
/** What the address says. `key` is null for dates chosen by hand; `month` narrows the page to one month. */
export type Period = { key: PeriodKey | null; from: string; to: string; month: string | null };

const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "2000" && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

function preset(key: PeriodKey): { from: string; to: string } {
  const now = today();
  const year = Number(now.slice(0, 4));
  if (key === "dernier") return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  const quarter = String(Math.floor((Number(now.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0");
  return { from: { mois: `${now.slice(0, 7)}-01`, trimestre: `${year}-${quarter}-01`, annee: `${year}-01-01` }[key], to: now };
}

/** An address that makes no sense shows this year rather than an error. */
export function readPeriod(q: { periode?: string; du?: string; au?: string; mois?: string }): Period {
  const month = q.mois && /^20\d{2}-(0[1-9]|1[0-2])$/.test(q.mois) && q.mois <= today().slice(0, 7) ? q.mois : null;
  if (!dateProblem(q.du ?? "", q.au ?? "")) return { key: null, from: q.du!, to: q.au!, month };
  const key = PERIODS.find((p) => p.key === q.periode)?.key ?? "annee";
  return { key, ...preset(key), month };
}

export function dateProblem(from: string, to: string): string | null {
  if (!isDay(from) || !isDay(to)) return "Choisissez les deux dates.";
  if (to < from) return "La fin est avant le début.";
  if (from > today()) return "Cette période n'a pas encore commencé.";
  return null;
}

const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const SHORT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
export const monthShort = (m: string) => SHORT[Number(m.slice(5)) - 1];

export function periodLabel(p: Period): string {
  if (p.month) return monthName(p.month);
  return PERIODS.find((x) => x.key === p.key)?.label ?? `Du ${frDay(p.from)} au ${frDay(p.to)}`;
}

export const SPLITS: { key: ReportSplit; label: string }[] = [
  { key: "destination", label: "Destination" },
  { key: "source", label: "Source" },
  { key: "apporteur", label: "Apporteur" },
  { key: "country", label: "Pays du client" },
  { key: "partner", label: "Agence partenaire" },
];

export function owedText(l: OwedLine): string {
  if (l.late) return `En retard depuis le ${frDay(l.due_on!)}`;
  if (l.waits_for === "deposit") return "Acompte attendu";
  if (l.waits_for === "all") return "Règlement attendu";
  return l.due_on ? `Solde attendu avant le ${frDay(l.due_on)}` : "Solde attendu";
}

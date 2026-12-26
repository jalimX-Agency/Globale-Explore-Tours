// Checks a bank account while it is typed. The CRM checks again (crm/app/Services/BankAccount.php).
const LENGTHS: Record<string, number> = { FR: 27, BE: 16, DE: 22, ES: 24, LU: 20, NL: 18, IT: 27, PT: 25, IE: 22, LT: 20, GB: 22, CH: 21, MA: 28 };

export const cleanIban = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const spacedIban = (iban: string) => cleanIban(iban).replace(/(.{4})(?=.)/g, "$1 ");

const characters = (n: number) => `${n} caractère${n > 1 ? "s" : ""}`;

/** What is wrong with it, in words; null when it is right. */
export function ibanProblem(text: string): string | null {
  const iban = cleanIban(text);
  if (!iban) return "Collez l'IBAN de votre RIB.";
  if (!/^[A-Z]{2}\d{2}/.test(iban)) return "Un IBAN commence par deux lettres et deux chiffres, par exemple FR76.";
  const length = LENGTHS[iban.slice(0, 2)];
  if (length && iban.length < length) return `Il manque ${characters(length - iban.length)}.`;
  if (length && iban.length > length) return `Il y a ${characters(iban.length - length)} en trop.`;
  if (iban.length < 15 || iban.length > 34) return "Cet IBAN n'a pas la bonne longueur. Comparez avec votre RIB.";
  let rest = 0;
  for (const c of iban.slice(4) + iban.slice(0, 4)) rest = (rest * (c > "9" ? 100 : 10) + parseInt(c, 36)) % 97;
  return rest === 1 ? null : "Un caractère est faux. Comparez avec votre RIB.";
}

export const bicProblem = (text: string): string | null =>
  !cleanIban(text) || /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(cleanIban(text)) ? null : "Un BIC compte 8 ou 11 caractères, par exemple AGRIFRPP.";

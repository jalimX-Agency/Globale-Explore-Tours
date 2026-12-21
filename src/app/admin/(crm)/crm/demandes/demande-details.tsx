import { euros, frDate, type SiteRequest } from "@/lib/crm-types";

// The CRM keeps what the form sent as one text: the visitor's message, then "Label : value" lines
// (crm/app/Services/SiteIntake.php). This splits it back so each part can be shown on its own.
const LABELS = [
  "Voyage",
  "Voyageurs",
  "Durée souhaitée",
  "Budget par personne",
  "Destinations d'intérêt",
  "Connu via",
  "Saisi sur le site",
] as const;

export type Notes = { message: string; fields: Partial<Record<(typeof LABELS)[number], string>> };

export function parseNotes(notes: string | null): Notes {
  const lines = (notes ?? "").split("\n");
  const fields: Notes["fields"] = {};
  // Only a text the form wrote ends this way; anything else (typed by the team) is left whole.
  if (lines.at(-1)?.startsWith("Saisi sur le site : ")) {
    // Read from the end, so a message that itself contains such a line stays intact.
    while (lines.length) {
      const last = lines[lines.length - 1];
      const label = LABELS.find((l) => last.startsWith(`${l} : `));
      if (!label || fields[label] !== undefined) break;
      fields[label] = last.slice(label.length + 3);
      lines.pop();
    }
  }
  return { message: lines.join("\n").trim(), fields };
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

function travellers(r: SiteRequest, text?: string) {
  const match = text?.match(/^(\d+) adulte\(s\), (\d+) enfant/);
  if (!match) return r.travelers_count ? plural(r.travelers_count, "voyageur") : null;
  const [adults, children] = [Number(match[1]), Number(match[2])];
  return [plural(adults, "adulte"), children ? plural(children, "enfant") : ""].filter(Boolean).join(", ");
}

/** "7000" was typed as a bare number; anything else ("1 000 à 2 000 €") already reads well. */
function budget(text?: string) {
  const n = Number(text?.replace(/\s/g, ""));
  return text && Number.isFinite(n) ? euros(n * 100).replace(",00", "") : text;
}

/** What was typed in the form, only when it is not what the prospect's record already says. */
function typedDifferently(r: SiteRequest, typed?: string) {
  if (!typed) return null;
  const clean = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const known = [r.contact_name, r.contact_email ?? "", r.contact_phone ?? ""].map(clean);
  return typed.split(" · ").every((part) => known.includes(clean(part))) ? null : typed;
}

export function DemandeDetails({ request: r, notes }: { request: SiteRequest; notes: Notes }) {
  const { message, fields } = notes;
  const interests = fields["Destinations d'intérêt"];
  const typed = typedDifferently(r, fields["Saisi sur le site"]);

  // null: the form asked and got no answer. undefined: nothing to show.
  const items: [string, string | null | undefined][] = [
    ["Destination", r.destination],
    ["Voyage choisi", fields.Voyage],
    ["Voyageurs", travellers(r, fields.Voyageurs)],
    ["Budget par personne", budget(fields["Budget par personne"])],
    ["Durée souhaitée", fields["Durée souhaitée"]],
    ["Départ souhaité", r.desired_start ? frDate(r.desired_start) : null],
    ["Destinations d'intérêt", interests === r.destination ? undefined : interests],
    ["Saisi sur le site", typed ?? undefined],
  ];

  return (
    <>
      {message && (
        <section className="rounded-lg border border-line bg-card p-4">
          <h3 className="mb-1.5 text-xs text-muted-foreground">{Object.keys(fields).length ? "Message du client" : "Notes"}</h3>
          <p className="max-w-2xl text-base break-words whitespace-pre-wrap">{message}</p>
        </section>
      )}
      <dl className="grid gap-x-6 gap-y-4 rounded-lg border border-line bg-card p-4 sm:grid-cols-2 xl:grid-cols-3">
        {items
          .filter(([, value]) => value !== undefined)
          .map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className={value ? "text-base font-semibold break-words" : "text-base text-muted-foreground"}>{value || "Non précisé"}</dd>
            </div>
          ))}
      </dl>
    </>
  );
}

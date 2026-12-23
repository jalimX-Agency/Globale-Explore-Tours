import Image from "next/image";
import { euros } from "@/lib/crm-types";
import { frDay, lineTotal, quoteSchedule, quoteTotal, vatIncluded, type Paper } from "@/lib/quote";
import { cn } from "@/lib/utils";
import styles from "./quote-paper.module.css";

function Line({ amount, className, children }: { amount?: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn(styles.line, className)}>
      <div>{children}</div>
      <div>{amount}</div>
    </div>
  );
}

/** What the client will receive. The PDF itself is made by the CRM (crm/resources/views/quote-pdf.blade.php): same content, same order. */
export function QuotePaper({ quote: q }: { quote: Paper }) {
  const total = quoteTotal(q.lines);
  const [main, ...rest] = q.lines;
  const schedule = quoteSchedule(total, q.departure_on, q.issued_on);
  const program = (q.program ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const dates = q.departure_on && q.return_on ? `Du ${frDay(q.departure_on)} au ${frDay(q.return_on)}` : null;

  return (
    <section aria-label="Aperçu du PDF" className={styles.sheet}>
      <div className={styles.page}>
        <div className={styles.head}>
          <div>
            <Image src="/logo.png" alt="" width={120} height={116} className={styles.logo} />
            <p className={styles.name}>GLOBALE EXPLORE TOURS</p>
            <p>+33 6 67 58 64 62<br />contact@globaleexploretours.com<br />5 avenue du Sénateur Girard, 59300 Valenciennes</p>
            <p style={{ marginTop: "2cqw" }}>N° Siret : 998 961 999 00013 - APE : 79.12Z</p>
          </div>
          <div className={styles.number}>
            <p>DEVIS N°{q.reference}{q.version > 1 ? ` - V${q.version}` : ""}</p>
            <p>Date d&apos;émission : {frDay(q.issued_on)}<br />Validité du devis : {q.validity_days} jour{q.validity_days > 1 ? "s" : ""}</p>
            <div className={styles.client}><strong>{q.client_name}</strong>{q.client_details}</div>
          </div>
        </div>

        <div className={styles.bar} style={{ marginTop: "2.4cqw" }}><span>DÉSIGNATION</span><span>MONTANT</span></div>
        <div className={styles.body}>
          <Line><strong>{q.subject || "\u00a0"}</strong></Line>
          <Line amount={main ? euros(lineTotal(main)) : undefined}>
            {dates && <u>{dates}</u>}{dates && q.travelers_count ? " : " : ""}
            {q.travelers_count ? `${q.travelers_count} voyageur${q.travelers_count > 1 ? "s" : ""}` : ""}
          </Line>
          <Line className={styles.grow}>{program.length > 0 && <ul>{program.map((item, i) => <li key={i}>{item}</li>)}</ul>}</Line>
          {rest.map((l, i) => lineTotal(l) !== 0 && (
            <Line key={i} amount={euros(lineTotal(l))}><strong>{l.label}{l.quantity > 1 ? ` × ${l.quantity}` : ""}</strong></Line>
          ))}
          {vatIncluded(q.lines).map((v) => <Line key={v.rate} amount={euros(v.cents)}><strong>Dont TVA {v.rate} %</strong></Line>)}
        </div>
        <div className={cn(styles.bar, styles.total)}><span>TOTAL</span><span>{euros(total)}</span></div>

        <div className={styles.terms}>
          <p>
            Moyen de paiement : Virement bancaire
            {schedule && (schedule.balance_due_on ? (
              <>
                <br />Acompte de 33 % à la réservation : {euros(schedule.deposit_cents)}
                <br />Solde au plus tard le {frDay(schedule.balance_due_on)} : {euros(schedule.balance_cents)}
              </>
            ) : <><br />Montant total à régler dès maintenant : {euros(schedule.deposit_cents)}</>)}
            {q.has_bank_details && <><br />IBAN et BIC de l&apos;agence</>}
          </p>
          <p>Bon pour accord - Date et signature client :</p>
        </div>
        <p className={styles.legal}>
          Globale Explore Tours - SASU au capital de 14 000 €<br />RCS Valenciennes - Siren n°998 961 999<br />
          5 avenue du Sénateur Girard, 59300 Valenciennes<br />CGV consultables <u>ici</u>
        </p>
      </div>
    </section>
  );
}

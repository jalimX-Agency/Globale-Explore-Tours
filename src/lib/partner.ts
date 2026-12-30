import type { PartnerRole } from "@/lib/crm-types";

export const PARTNER_ROLES: { value: PartnerRole; label: string; hint: string; did: string }[] = [
  { value: "organise", label: "Organise nos voyages", hint: "Elle s'occupe des clients sur place.", did: "Organise le voyage" },
  { value: "envoie", label: "Nous envoie des clients", hint: "Elle vend nos voyages à ses clients.", did: "A envoyé le client" },
];

export const roleText = (roles: PartnerRole[]) => PARTNER_ROLES.filter((r) => roles.includes(r.value)).map((r) => r.label);
export const didText = (role: PartnerRole) => PARTNER_ROLES.find((r) => r.value === role)!.did;

const CODES = "AF ZA AL DZ DE AD AO AG SA AR AM AU AT AZ BS BH BD BB BE BZ BJ BT BY BO BA BW BR BN BG BF BI KH CM CA CV CF CL CN CY CO KM CG CD KR CR CI HR CU DK DJ DM EG AE EC ER ES EE SZ US ET FJ FI FR GA GM GE GH GR GD GT GN GQ GW GY HT HN HK HU IN ID IQ IR IE IS IL IT JM JP JO KZ KE KG KI KW LA LS LV LB LR LY LI LT LU MO MK MG MY MW MV ML MT MA MH MU MR MX FM MD MC MN ME MZ MM NA NR NP NI NE NG NO NZ OM UG UZ PK PW PS PA PG PY NL PE PH PL PF PT PR QA RE DO CZ RO GB RU RW KN LC SM VC WS ST SN RS SC SL SG SK SI SO SD SS LK SE CH SR SY TJ TW TZ TD TH TL TG TO TT TN TM TR UA UY VU VA VE VN YE ZM ZW".split(" ");

/** The countries in French, for a field that suggests while typing. */
export function countries(): string[] {
  const names = new Intl.DisplayNames("fr", { type: "region" });
  return CODES.map((c) => names.of(c) ?? c).sort((a, b) => a.localeCompare(b, "fr"));
}

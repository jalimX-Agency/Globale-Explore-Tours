"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check } from "lucide-react";
import type { EmailTemplate, Lang, TemplateText } from "@/lib/crm-types";
import { sampleValues, splitVariables } from "@/lib/message-sample";
import { saveTemplate, sendTestEmail } from "@/app/admin/(crm)/crm/messages-actions";
import { HelpButton } from "@/components/admin/help/help";
import { AdminBreadcrumb } from "@/components/admin/breadcrumb";
import { Segmented } from "@/components/admin/editor/list";
import { TOUCH } from "@/components/admin/editor/touch";
import { UnsavedGuard } from "@/components/admin/editor/unsaved-guard";
import { ListLink } from "@/components/admin/list-link";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Textarea } from "@/components/admin/ui/textarea";
import { cn } from "@/lib/utils";
import { Label } from "../inline-editor";
import { Problem } from "../quote/quote-parts";
import { LANGS } from "./compose-form";

type Field = keyof TemplateText;
type Values = { texts: Record<Lang, TemplateText>; link: string };

const LIST = "/admin/crm/modeles";
const HINT = "text-[13px] text-muted-foreground";
const langName = (l: Lang) => LANGS.find((x) => x.value === l)!.label.toLowerCase();

/** The text as the client will read it, what the CRM fills in standing out. */
function Filled({ text, lang, link }: { text: string; lang: Lang; link: string }) {
  const values = sampleValues(lang, link || null);
  return splitVariables(text).map((part, i) =>
    i % 2 === 0 ? part
      : values[part] ? <mark key={i} className="rounded-sm bg-[var(--color-status-warning-soft)] px-0.5 text-foreground">{values[part]}</mark>
      : <span key={i} className="font-semibold text-destructive">{`{${part}}`}</span>);
}

export function TemplateEditor({ initial, variables, reviewLink, signatures }: {
  initial: EmailTemplate; variables: string[]; reviewLink: string | null; signatures: Record<Lang, string>;
}) {
  const [saved, setSaved] = useState<Values>({ texts: initial.texts, link: reviewLink ?? "" });
  const [v, setV] = useState(saved);
  const [lang, setLang] = useState<Lang>("fr");
  const [tab, setTab] = useState<"texte" | "apercu">("texte");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const subject = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  /** Where the next piece of information goes: the field and cursor last used. */
  const cursor = useRef<{ field: Field; at: number } | null>(null);

  const text = v.texts[lang];
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const original = initial.originals[lang];
  const changed = text.subject !== original.subject || text.body !== original.body;
  const withLink = initial.key === "merci";

  const wrong = LANGS.flatMap(({ value: l }) => splitVariables(`${v.texts[l].subject} ${v.texts[l].body}`).filter((name, i) => i % 2 && !variables.includes(name)).map((name) => ({ name, l })))[0];
  const empty = LANGS.find(({ value: l }) => !v.texts[l].subject.trim() || !v.texts[l].body.trim())?.value;
  const problem = wrong
    ? { l: wrong.l, text: `« {${wrong.name}} » n'existe pas (${langName(wrong.l)}). Utilisez les boutons ci-dessous.` }
    : empty ? { l: empty, text: `Il manque l'objet ou le message (${langName(empty)}).` } : null;

  function edit(field: Field, value: string) {
    setError(null);
    setV((p) => ({ ...p, texts: { ...p.texts, [lang]: { ...p.texts[lang], [field]: value } } }));
  }

  function insert(name: string) {
    const { field, at } = cursor.current ?? { field: "body" as Field, at: text.body.length };
    const el = field === "subject" ? subject.current : body.current;
    const now = text[field];
    const pos = Math.min(at, now.length);
    const piece = `${pos > 0 && !/[\s(«“"'’]/.test(now[pos - 1]) ? " " : ""}{${name}}`;
    edit(field, now.slice(0, pos) + piece + now.slice(pos));
    cursor.current = { field, at: pos + piece.length };
    requestAnimationFrame(() => {
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(pos + piece.length, pos + piece.length);
    });
  }

  async function save(): Promise<boolean> {
    if (busy) return false;
    if (problem) {
      setLang(problem.l);
      setTab("texte");
      requestAnimationFrame(() => body.current?.focus());
      return false;
    }
    setBusy("save");
    setError(null);
    let failure: string | null = null;
    try {
      failure = (await saveTemplate(initial.key, v.texts, v.link.trim() || null)).error ?? null;
    } catch (e) {
      unstable_rethrow(e);
      failure = "Le CRM n'a pas répondu. Vos changements sont toujours là : réessayez.";
    }
    setBusy(null);
    setError(failure);
    if (failure) return false;
    setSaved(v);
    toast.success("Modèle enregistré. Il servira dès le prochain message.");
    return true;
  }

  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      void saveRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function test() {
    setBusy("test");
    try {
      const r = await sendTestEmail(text, lang, v.link.trim() || null);
      if (r.to) toast.success(`Test envoyé à ${r.to}.`);
      else toast.error(r.error);
    } catch (e) {
      unstable_rethrow(e);
      toast.error("Le test n'est pas parti. Réessayez.");
    }
    setBusy(null);
  }

  function track(field: Field, e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) {
    cursor.current = { field, at: e.currentTarget.selectionStart ?? 0 };
  }
  const button = (className: string) => (
    <Button variant="accent" className={className} disabled={!dirty || busy === "save"} title="Ctrl+S" onClick={() => save()}>
      {busy === "save" ? "Enregistrement…" : dirty ? "Enregistrer" : <><Check aria-hidden />Enregistré</>}
    </Button>
  );

  return (
    <div className={cn(TOUCH, "max-lg:flex max-lg:min-h-[calc(100dvh-6rem)] max-lg:flex-col")}>
      <div className="-mx-4 border-b border-line bg-background px-4 pb-3 sm:-mx-6 sm:px-6 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8 lg:pt-1">
        <div className="max-lg:hidden"><AdminBreadcrumb items={[{ label: "Modèles d'emails", href: LIST }, { label: initial.name }]} /></div>
        <ListLink href={LIST} className="-mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden"><ArrowLeft aria-hidden className="size-4" />Modèles d&apos;emails</ListLink>
        <div className="flex items-end justify-between gap-4 lg:mt-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-[23px] leading-tight font-medium lg:text-[26px]">{initial.name}</h1>
              <HelpButton />
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">{initial.when}{initial.automatic && ". Celui-ci part tout seul."}</p>
          </div>
          {button("max-lg:hidden")}
        </div>
        <div className="mt-3 flex lg:hidden [&>div]:w-full [&_button]:flex-1">
          <Segmented label="Affichage" value={tab} onChange={setTab} options={[{ value: "texte", label: "Texte" }, { value: "apercu", label: "Aperçu" }]} />
        </div>
      </div>

      <div className="grid flex-1 items-start gap-6 pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,44%)]">
        <div className={cn("min-w-0 space-y-4", tab === "apercu" && "max-lg:hidden")}>
          <Segmented label="Langue" value={lang} options={LANGS} onChange={(l) => { setLang(l); cursor.current = null; }} />
          <Label text="Objet">
            <Input ref={subject} value={text.subject} maxLength={200} aria-invalid={!text.subject.trim()} onChange={(e) => { track("subject", e); edit("subject", e.target.value); }} onSelect={(e) => track("subject", e)} />
          </Label>
          <Label text="Message">
            <Textarea ref={body} value={text.body} maxLength={5000} aria-invalid={!text.body.trim()} aria-describedby="template-problem" className="min-h-60" onChange={(e) => { track("body", e); edit("body", e.target.value); }} onSelect={(e) => track("body", e)} />
          </Label>
          <div id="template-problem"><Problem>{problem?.text ?? error}</Problem></div>
          <div role="group" aria-labelledby="infos">
            <p id="infos" className="text-[13px] font-medium">Ajouter une information du client</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {variables.map((name) => (
                <button key={name} type="button" onClick={() => insert(name)} className="h-8 cursor-pointer rounded-full border border-line-strong bg-card px-3 text-[13px] outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-brand-accent max-lg:h-11">{name}</button>
              ))}
            </div>
            <p className={cn(HINT, "mt-2")}>Elle se place là où est votre curseur et se remplit toute seule pour chaque client. La signature s&apos;ajoute aussi toute seule.</p>
          </div>
          {withLink && (
            <Label text="Lien de vos avis Google">
              <Input type="url" inputMode="url" value={v.link} maxLength={500} placeholder="https://g.page/r/…" onChange={(e) => { setError(null); setV({ ...v, link: e.target.value }); }} />
              <span className={HINT}>Il remplace {"{lien avis}"} dans les trois langues. Dans votre fiche Google : « Demander des avis », puis copiez le lien.</span>
            </Label>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" disabled={busy !== null || !!problem} onClick={test}>{busy === "test" ? "Envoi…" : "M'envoyer un test"}</Button>
            {changed && (
              <Button variant="ghost" onClick={() => {
                setError(null);
                setV((p) => ({ ...p, texts: { ...p.texts, [lang]: original } }));
                toast("Texte d'origine remis. Enregistrez pour le garder.", { action: { label: "Défaire", onClick: () => setV((p) => ({ ...p, texts: { ...p.texts, [lang]: text } })) } });
              }}>Revenir au texte d&apos;origine</Button>
            )}
          </div>
        </div>

        <section aria-label="Aperçu" className={cn("min-w-0 lg:sticky lg:top-32", tab === "texte" && "max-lg:hidden")}>
          <div className="overflow-clip rounded-xl border border-line bg-card">
            <div className="border-b border-line bg-sunken px-4 py-3">
              <p className={HINT}>Exemple avec Thomas Girard</p>
              <p className="mt-0.5 font-semibold break-words"><Filled text={text.subject} lang={lang} link={v.link} /></p>
            </div>
            <div className="px-5 pt-5 pb-6">
              <Image src="/logo.png" alt="Globale Explore Tours" width={44} height={44} className="mx-auto size-11 object-contain" />
              <p lang={lang} className="mt-4 text-sm leading-relaxed break-words whitespace-pre-line"><Filled text={text.body} lang={lang} link={v.link} />{`\n\n${signatures[lang]}`}</p>
            </div>
          </div>
        </section>
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 mt-6 -mb-5 border-t border-line bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">{button("w-full")}</div>
      <UnsavedGuard dirty={dirty} onSave={save} />
    </div>
  );
}
